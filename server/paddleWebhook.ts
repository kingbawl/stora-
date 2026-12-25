import {
  Environment,
  EventName,
  Paddle,
  type EventEntity,
  type SubscriptionActivatedEvent,
  type SubscriptionCanceledEvent,
  type SubscriptionCreatedEvent,
  type SubscriptionPastDueEvent,
  type SubscriptionUpdatedEvent,
  type TransactionCompletedEvent,
  type TransactionPaymentFailedEvent,
} from '@paddle/paddle-node-sdk';
import type {Request, Response} from 'express';

export type StoraPlanId = 'FREE_TRIAL' | 'MONTHLY' | 'YEARLY';
export type StoraSubscriptionStatus =
  | 'trial'
  | 'active'
  | 'pending_payment'
  | 'past_due'
  | 'canceled';

export interface PaddlePriceMap {
  MONTHLY: string;
  YEARLY: string;
}

export interface SubscriptionMutationInput {
  ownerId: string;
  email?: string | null;
  planId: StoraPlanId;
  planName: string;
  price: number;
  currency: string;
  status: StoraSubscriptionStatus;
  hasPaidAccess: boolean;
  nextBillingDate: string | null;
  nextBilledAt: string | null;
  paddlePriceId?: string;
  paddleSubscriptionId?: string;
  paddleTransactionId?: string;
  paddleCustomerId?: string;
  lastEventId: string;
  lastPaymentFailedAt?: string | null;
  canceledAt?: string | null;
}

export interface BillingEventRecordInput {
  eventId: string;
  eventType: string;
  ownerId: string | null;
  planId: StoraPlanId | null;
  status: 'processed' | 'ignored' | 'failed';
  paddleCustomerId: string | null;
  paddlePriceId: string | null;
  paddleSubscriptionId: string | null;
  paddleTransactionId: string | null;
  amount: number | null;
  currency: string | null;
  occurredAt: string | null;
  errorMessage?: string | null;
  payload: Record<string, unknown>;
}

export interface PaddleWebhookDeps {
  getConfig: () => {
    environment: 'sandbox' | 'production';
    apiKey: string;
    webhookSecret: string;
    prices: PaddlePriceMap;
  };
  resolvePlanFromPriceId: (
    priceId: string,
    prices: PaddlePriceMap
  ) => {planId: 'MONTHLY' | 'YEARLY'; planName: string; price: number} | null;
  findOwnerByPaddleIds: (ids: {
    subscriptionId?: string | null;
    customerId?: string | null;
  }) => Promise<{ownerId: string; existing?: {
    planId: StoraPlanId;
    planName: string;
    price: number;
    currency?: string;
    paddlePriceId?: string;
    nextBillingDate: string | null;
  }} | null>;
  getSubscriptionByOwner: (ownerId: string) => Promise<{
    planId: StoraPlanId;
    planName: string;
    price: number;
    currency?: string;
    paddlePriceId?: string;
    nextBillingDate: string | null;
  } | null>;
  hasProcessedEvent: (eventId: string) => Promise<boolean>;
  upsertSubscription: (input: SubscriptionMutationInput) => Promise<void>;
  recordBillingEvent: (input: BillingEventRecordInput) => Promise<void>;
  recordAuthBillingEvent: (input: {
    ownerId: string;
    eventType: 'plan_upgrade' | 'payment_failed' | 'subscription_canceled';
    planId: StoraPlanId;
    metadata: Record<string, unknown>;
  }) => Promise<void>;
}

const inFlightEventIds = new Set<string>();

function createPaddleClient(environment: 'sandbox' | 'production', apiKey: string): Paddle {
  return new Paddle(apiKey || 'webhook_verification_only', {
    environment: environment === 'sandbox' ? Environment.sandbox : Environment.production,
  });
}

function extractCustomOwnerId(customData: unknown): string {
  if (!customData || typeof customData !== 'object') return '';
  const data = customData as Record<string, unknown>;
  const candidate = data.ownerId ?? data.owner_id ?? data.userId ?? data.user_id ?? '';
  return typeof candidate === 'string' || typeof candidate === 'number'
    ? String(candidate).trim().slice(0, 120)
    : '';
}

function extractCustomEmail(customData: unknown): string | null {
  if (!customData || typeof customData !== 'object') return null;
  const data = customData as Record<string, unknown>;
  const candidate = data.email ?? data.userEmail ?? '';
  const trimmed = typeof candidate === 'string' ? candidate.trim().slice(0, 180) : '';
  return trimmed || null;
}

function extractPriceId(
  items: Array<{price?: {id?: string | null} | null; priceId?: string | null}> | undefined
): string {
  const first = items?.[0];
  if (!first) return '';
  return String(first.price?.id || first.priceId || '').trim();
}

function parseGrandTotalAmount(rawTotal: unknown): number | null {
  if (rawTotal === undefined || rawTotal === null || rawTotal === '') return null;
  const num = Number(rawTotal);
  if (!Number.isFinite(num)) return null;
  // Paddle totals are returned in minor units (e.g. "2000" for $20.00)
  return Math.round(num) / 100;
}

function mapPaddleSubscriptionStatus(rawStatus: string | undefined): StoraSubscriptionStatus {
  switch ((rawStatus || '').toLowerCase()) {
    case 'active':
      return 'active';
    case 'trialing':
      return 'trial';
    case 'past_due':
    case 'paused':
      return 'past_due';
    case 'canceled':
    case 'cancelled':
      return 'canceled';
    default:
      return 'pending_payment';
  }
}

export async function processVerifiedPaddleEvent(
  event: EventEntity,
  rawPayload: Record<string, unknown>,
  deps: PaddleWebhookDeps
): Promise<{
  duplicate?: boolean;
  handled: boolean;
  status: 'processed' | 'ignored';
  eventType: string;
  ownerId: string | null;
}> {
  const cfg = deps.getConfig();
  const eventId = String(event.eventId || '').trim();
  const eventType = String(event.eventType || '').trim();
  const occurredAt = event.occurredAt ? String(event.occurredAt) : null;

  if (!eventId) {
    throw new Error('Paddle event is missing event_id.');
  }

  if (inFlightEventIds.has(eventId) || (await deps.hasProcessedEvent(eventId))) {
    return {
      duplicate: true,
      handled: false,
      status: 'processed',
      eventType,
      ownerId: null,
    };
  }

  inFlightEventIds.add(eventId);
  try {
    let ownerId = '';
    let email: string | null = null;
    let priceId = '';
    let paddleSubscriptionId: string | null = null;
    let paddleTransactionId: string | null = null;
    let paddleCustomerId: string | null = null;
    let nextBillingDate: string | null = null;
    let nextBilledAt: string | null = null;
    let targetStatus: StoraSubscriptionStatus | null = null;
    let amount: number | null = null;
    let currency: string | null = null;
    let lastPaymentFailedAt: string | null | undefined;
    let canceledAt: string | null | undefined;
    let authEventType: 'plan_upgrade' | 'payment_failed' | 'subscription_canceled' | null =
      null;

    switch (event.eventType) {
      case EventName.SubscriptionCreated: {
        const sub = (event as SubscriptionCreatedEvent).data;
        ownerId = extractCustomOwnerId(sub.customData);
        email = extractCustomEmail(sub.customData);
        priceId = extractPriceId(sub.items);
        paddleSubscriptionId = sub.id || null;
        paddleCustomerId = sub.customerId || null;
        currency = sub.currencyCode || null;
        nextBilledAt = sub.nextBilledAt || sub.currentBillingPeriod?.endsAt || null;
        nextBillingDate = sub.currentBillingPeriod?.endsAt || sub.nextBilledAt || null;
        // Only treat as active if Paddle explicitly reports status = 'active'
        const mapped = mapPaddleSubscriptionStatus(sub.status);
        targetStatus = mapped === 'active' ? 'active' : mapped === 'trial' ? 'trial' : 'pending_payment';
        if (targetStatus === 'active') authEventType = 'plan_upgrade';
        break;
      }

      case EventName.SubscriptionActivated: {
        const sub = (event as SubscriptionActivatedEvent).data;
        ownerId = extractCustomOwnerId(sub.customData);
        email = extractCustomEmail(sub.customData);
        priceId = extractPriceId(sub.items);
        paddleSubscriptionId = sub.id || null;
        paddleCustomerId = sub.customerId || null;
        currency = sub.currencyCode || null;
        nextBilledAt = sub.nextBilledAt || sub.currentBillingPeriod?.endsAt || null;
        nextBillingDate = sub.currentBillingPeriod?.endsAt || sub.nextBilledAt || null;
        targetStatus = sub.status === 'active' ? 'active' : mapPaddleSubscriptionStatus(sub.status);
        if (targetStatus === 'active') authEventType = 'plan_upgrade';
        break;
      }

      case EventName.SubscriptionUpdated: {
        const sub = (event as SubscriptionUpdatedEvent).data;
        ownerId = extractCustomOwnerId(sub.customData);
        email = extractCustomEmail(sub.customData);
        priceId = extractPriceId(sub.items);
        paddleSubscriptionId = sub.id || null;
        paddleCustomerId = sub.customerId || null;
        currency = sub.currencyCode || null;
        nextBilledAt = sub.nextBilledAt || sub.currentBillingPeriod?.endsAt || null;
        nextBillingDate = sub.currentBillingPeriod?.endsAt || sub.nextBilledAt || null;
        targetStatus = mapPaddleSubscriptionStatus(sub.status);
        if (targetStatus === 'canceled') {
          canceledAt = sub.canceledAt || occurredAt || new Date().toISOString();
          authEventType = 'subscription_canceled';
        } else if (targetStatus === 'past_due') {
          lastPaymentFailedAt = occurredAt || new Date().toISOString();
          authEventType = 'payment_failed';
        }
        break;
      }

      case EventName.SubscriptionPastDue: {
        const sub = (event as SubscriptionPastDueEvent).data;
        ownerId = extractCustomOwnerId(sub.customData);
        email = extractCustomEmail(sub.customData);
        priceId = extractPriceId(sub.items);
        paddleSubscriptionId = sub.id || null;
        paddleCustomerId = sub.customerId || null;
        currency = sub.currencyCode || null;
        nextBilledAt = sub.nextBilledAt || sub.currentBillingPeriod?.endsAt || null;
        nextBillingDate = sub.currentBillingPeriod?.endsAt || sub.nextBilledAt || null;
        targetStatus = 'past_due';
        lastPaymentFailedAt = occurredAt || new Date().toISOString();
        authEventType = 'payment_failed';
        break;
      }

      case EventName.SubscriptionCanceled: {
        const sub = (event as SubscriptionCanceledEvent).data;
        ownerId = extractCustomOwnerId(sub.customData);
        email = extractCustomEmail(sub.customData);
        priceId = extractPriceId(sub.items);
        paddleSubscriptionId = sub.id || null;
        paddleCustomerId = sub.customerId || null;
        currency = sub.currencyCode || null;
        nextBilledAt = null;
        nextBillingDate = sub.currentBillingPeriod?.endsAt || null;
        targetStatus = 'canceled';
        canceledAt = sub.canceledAt || occurredAt || new Date().toISOString();
        authEventType = 'subscription_canceled';
        break;
      }

      case EventName.TransactionCompleted: {
        const tx = (event as TransactionCompletedEvent).data;
        ownerId = extractCustomOwnerId(tx.customData);
        email = extractCustomEmail(tx.customData);
        priceId = extractPriceId(tx.items);
        paddleTransactionId = tx.id || null;
        paddleSubscriptionId = tx.subscriptionId || null;
        paddleCustomerId = tx.customerId || null;
        currency = tx.currencyCode || null;
        nextBillingDate = tx.billingPeriod?.endsAt || null;
        nextBilledAt = tx.billingPeriod?.endsAt || null;
        amount = parseGrandTotalAmount(tx.details?.totals?.grandTotal);
        // Only grant active paid access when Paddle confirms transaction is completed or paid
        const txStatus = String(tx.status || '').toLowerCase();
        if (txStatus === 'completed' || txStatus === 'paid') {
          targetStatus = 'active';
          authEventType = 'plan_upgrade';
        } else {
          targetStatus = 'pending_payment';
        }
        break;
      }

      case EventName.TransactionPaymentFailed: {
        const tx = (event as TransactionPaymentFailedEvent).data;
        ownerId = extractCustomOwnerId(tx.customData);
        email = extractCustomEmail(tx.customData);
        priceId = extractPriceId(tx.items);
        paddleTransactionId = tx.id || null;
        paddleSubscriptionId = tx.subscriptionId || null;
        paddleCustomerId = tx.customerId || null;
        currency = tx.currencyCode || null;
        nextBillingDate = tx.billingPeriod?.endsAt || null;
        nextBilledAt = null;
        amount = parseGrandTotalAmount(tx.details?.totals?.grandTotal);
        targetStatus = 'past_due';
        lastPaymentFailedAt = occurredAt || new Date().toISOString();
        authEventType = 'payment_failed';
        break;
      }

      default: {
        await deps.recordBillingEvent({
          eventId,
          eventType,
          ownerId: null,
          planId: null,
          status: 'ignored',
          paddleCustomerId: null,
          paddlePriceId: null,
          paddleSubscriptionId: null,
          paddleTransactionId: null,
          amount: null,
          currency: null,
          occurredAt,
          payload: rawPayload,
        });
        return {
          handled: false,
          status: 'ignored',
          eventType,
          ownerId: null,
        };
      }
    }

    // Fallback owner lookup by Paddle subscription ID or customer ID if customData omitted ownerId
    let existingSub: Awaited<ReturnType<PaddleWebhookDeps['getSubscriptionByOwner']>> = null;
    if (!ownerId) {
      const found = await deps.findOwnerByPaddleIds({
        subscriptionId: paddleSubscriptionId,
        customerId: paddleCustomerId,
      });
      if (found) {
        ownerId = found.ownerId;
        existingSub = found.existing ?? null;
      }
    } else {
      existingSub = await deps.getSubscriptionByOwner(ownerId);
    }

    const matchedPlan = priceId ? deps.resolvePlanFromPriceId(priceId, cfg.prices) : null;
    const resolvedPlanId: StoraPlanId | null =
      matchedPlan?.planId ?? existingSub?.planId ?? null;
    const resolvedPlanName = matchedPlan?.planName ?? existingSub?.planName ?? 'PRO';
    const resolvedPrice = matchedPlan?.price ?? existingSub?.price ?? 0;

    if (ownerId && targetStatus && resolvedPlanId) {
      const resolvedCurrency = (currency || existingSub?.currency || 'USD').toUpperCase();
      const hasPaidAccess =
        targetStatus === 'active' &&
        (resolvedPlanId === 'MONTHLY' || resolvedPlanId === 'YEARLY');

      await deps.upsertSubscription({
        ownerId,
        email,
        planId: resolvedPlanId,
        planName: resolvedPlanName,
        price: resolvedPrice,
        currency: resolvedCurrency,
        status: targetStatus,
        hasPaidAccess,
        nextBillingDate: nextBillingDate ?? existingSub?.nextBillingDate ?? null,
        nextBilledAt: nextBilledAt ?? nextBillingDate ?? existingSub?.nextBillingDate ?? null,
        paddlePriceId: priceId || existingSub?.paddlePriceId,
        paddleSubscriptionId: paddleSubscriptionId || undefined,
        paddleTransactionId: paddleTransactionId || undefined,
        paddleCustomerId: paddleCustomerId || undefined,
        lastEventId: eventId,
        ...(lastPaymentFailedAt !== undefined ? {lastPaymentFailedAt} : {}),
        ...(canceledAt !== undefined ? {canceledAt} : {}),
      });

      if (authEventType) {
        await deps.recordAuthBillingEvent({
          ownerId,
          eventType: authEventType,
          planId: resolvedPlanId,
          metadata: {
            paddleEventId: eventId,
            paddleEventType: eventType,
            paddlePriceId: priceId || null,
            paddleSubscriptionId,
            paddleTransactionId,
            currency: resolvedCurrency,
            hasPaidAccess,
            status: targetStatus,
          },
        });
      }

      await deps.recordBillingEvent({
        eventId,
        eventType,
        ownerId,
        planId: resolvedPlanId,
        status: 'processed',
        paddleCustomerId,
        paddlePriceId: priceId || null,
        paddleSubscriptionId,
        paddleTransactionId,
        amount,
        currency,
        occurredAt,
        payload: rawPayload,
      });

      return {
        handled: true,
        status: 'processed',
        eventType,
        ownerId,
      };
    }

    // Verified event received, but no matching Stora owner/plan found yet — record safely so Paddle does not retry forever
    await deps.recordBillingEvent({
      eventId,
      eventType,
      ownerId: ownerId || null,
      planId: resolvedPlanId,
      status: 'ignored',
      paddleCustomerId,
      paddlePriceId: priceId || null,
      paddleSubscriptionId,
      paddleTransactionId,
      amount,
      currency,
      occurredAt,
      errorMessage: !ownerId
        ? 'No matching Stora ownerId found in customData or existing subscriptions.'
        : 'Price ID did not match a configured Stora plan.',
      payload: rawPayload,
    });

    return {
      handled: false,
      status: 'ignored',
      eventType,
      ownerId: ownerId || null,
    };
  } finally {
    inFlightEventIds.delete(eventId);
  }
}

export function createPaddleWebhookHandler(deps: PaddleWebhookDeps) {
  return async function handlePaddleWebhook(req: Request, res: Response): Promise<void> {
    const cfg = deps.getConfig();
    if (!cfg.webhookSecret) {
      res.status(503).json({
        ok: false,
        error: 'PADDLE_WEBHOOK_SECRET is not configured on the server.',
      });
      return;
    }

    const signatureHeader = req.headers['paddle-signature'];
    const signature = Array.isArray(signatureHeader)
      ? signatureHeader[0] || ''
      : String(signatureHeader || '');
    if (!signature.trim()) {
      res.status(401).json({
        ok: false,
        error: 'Missing Paddle-Signature header.',
      });
      return;
    }

    const rawBody = Buffer.isBuffer(req.body)
      ? req.body.toString('utf8')
      : typeof (req as Request & {rawBody?: string}).rawBody === 'string'
        ? (req as Request & {rawBody?: string}).rawBody || ''
        : '';

    if (!rawBody) {
      res.status(400).json({
        ok: false,
        error: 'Missing raw request body for signature verification.',
      });
      return;
    }

    let event: EventEntity;
    let rawPayload: Record<string, unknown> = {};
    try {
      const paddle = createPaddleClient(cfg.environment, cfg.apiKey);
      event = await paddle.webhooks.unmarshal(rawBody, cfg.webhookSecret, signature);
      try {
        rawPayload = JSON.parse(rawBody) as Record<string, unknown>;
      } catch {
        rawPayload = {event_id: event.eventId, event_type: event.eventType};
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('signature')) {
        res.status(401).json({
          ok: false,
          error: 'Invalid Paddle webhook signature.',
        });
        return;
      }
      res.status(400).json({
        ok: false,
        error: 'Malformed Paddle webhook payload.',
      });
      return;
    }

    try {
      const result = await processVerifiedPaddleEvent(event, rawPayload, deps);
      res.status(200).json({
        ok: true,
        duplicate: Boolean(result.duplicate),
        handled: result.handled,
        status: result.status,
        eventType: result.eventType,
      });
    } catch (err) {
      console.error(
        '[Paddle Webhook] Processing error:',
        err instanceof Error ? err.message : 'Unknown error'
      );
      res.status(500).json({
        ok: false,
        error: 'Failed to process Paddle webhook event.',
      });
    }
  };
}
