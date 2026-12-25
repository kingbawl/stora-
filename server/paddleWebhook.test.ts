import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type {Request, Response} from 'express';
import {
  createPaddleWebhookHandler,
  type BillingEventRecordInput,
  type PaddleWebhookDeps,
  type SubscriptionMutationInput,
} from './paddleWebhook.ts';

const TEST_SECRET = 'pdl_ntfset_test_secret_1234567890';
const PRICES = {
  MONTHLY: 'pri_01manc3wz3x91kj6j77jpkvdjv',
  YEARLY: 'pri_01manc65r8rj88zexvkmzf0tsk',
};

function signPaddlePayload(rawBody: string, secret = TEST_SECRET): string {
  const ts = Math.floor(Date.now() / 1000).toString();
  const h1 = crypto.createHmac('sha256', secret).update(`${ts}:${rawBody}`).digest('hex');
  return `ts=${ts};h1=${h1}`;
}

function createHarness(secret = TEST_SECRET) {
  const subscriptions = new Map<string, SubscriptionMutationInput>();
  const billingEvents = new Map<string, BillingEventRecordInput>();
  const authEvents: Array<{ownerId: string; eventType: string; planId: string}> = [];

  const deps: PaddleWebhookDeps = {
    getConfig: () => ({
      environment: 'sandbox',
      apiKey: '',
      webhookSecret: secret,
      prices: PRICES,
    }),
    resolvePlanFromPriceId: (priceId, prices) => {
      if (priceId === prices.MONTHLY) {
        return {planId: 'MONTHLY', planName: 'PRO', price: 20};
      }
      if (priceId === prices.YEARLY) {
        return {planId: 'YEARLY', planName: 'PRO PLUS', price: 240};
      }
      return null;
    },
    findOwnerByPaddleIds: async ({subscriptionId, customerId}) => {
      for (const sub of subscriptions.values()) {
        if (
          (subscriptionId && sub.paddleSubscriptionId === subscriptionId) ||
          (customerId && sub.paddleCustomerId === customerId)
        ) {
          return {
            ownerId: sub.ownerId,
            existing: {
              planId: sub.planId,
              planName: sub.planName,
              price: sub.price,
              paddlePriceId: sub.paddlePriceId,
              nextBillingDate: sub.nextBillingDate,
            },
          };
        }
      }
      return null;
    },
    getSubscriptionByOwner: async (ownerId) => {
      const sub = subscriptions.get(ownerId);
      if (!sub) return null;
      return {
        planId: sub.planId,
        planName: sub.planName,
        price: sub.price,
        paddlePriceId: sub.paddlePriceId,
        nextBillingDate: sub.nextBillingDate,
      };
    },
    hasProcessedEvent: async (eventId) => billingEvents.has(eventId),
    upsertSubscription: async (input) => {
      subscriptions.set(input.ownerId, input);
    },
    recordBillingEvent: async (input) => {
      billingEvents.set(input.eventId, input);
    },
    recordAuthBillingEvent: async (input) => {
      authEvents.push({
        ownerId: input.ownerId,
        eventType: input.eventType,
        planId: input.planId,
      });
    },
  };

  const handler = createPaddleWebhookHandler(deps);

  async function invoke(rawBody: string, signature?: string) {
    let statusCode = 200;
    let jsonBody: Record<string, unknown> = {};
    const req = {
      headers: signature ? {'paddle-signature': signature} : {},
      body: Buffer.from(rawBody, 'utf8'),
    } as unknown as Request;
    const res = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(payload: Record<string, unknown>) {
        jsonBody = payload;
        return this;
      },
    } as unknown as Response;

    await handler(req, res);
    return {statusCode, jsonBody};
  }

  return {invoke, subscriptions, billingEvents, authEvents};
}

test('rejects webhook when secret is missing or signature is invalid', async () => {
  const noSecret = createHarness('');
  const r1 = await noSecret.invoke('{}', 'ts=1;h1=abc');
  assert.equal(r1.statusCode, 503);

  const harness = createHarness();
  const r2 = await harness.invoke('{"event_id":"evt_1","event_type":"subscription.created"}');
  assert.equal(r2.statusCode, 401);

  const r3 = await harness.invoke(
    '{"event_id":"evt_1","event_type":"subscription.created"}',
    signPaddlePayload('{"tampered":true}')
  );
  assert.equal(r3.statusCode, 401);
});

test('handles all 6 Paddle lifecycle events and protects against duplicates', async () => {
  const {invoke, subscriptions, billingEvents, authEvents} = createHarness();

  const makeSubEvent = (
    eventId: string,
    eventType: string,
    status: string,
    priceId: string,
    extraData: Record<string, unknown> = {}
  ) =>
    JSON.stringify({
      event_id: eventId,
      event_type: eventType,
      occurred_at: '2026-12-25T10:00:00Z',
      data: {
        id: 'sub_01test123',
        status,
        customer_id: 'ctm_01test456',
        currency_code: 'USD',
        current_billing_period: {
          starts_at: '2026-12-25T10:00:00Z',
          ends_at: '2027-01-25T10:00:00Z',
        },
        billing_cycle: {
          interval: priceId === PRICES.YEARLY ? 'year' : 'month',
          frequency: 1,
        },
        items: [
          {
            status: 'active',
            quantity: 1,
            price: {
              id: priceId,
              product_id: 'pro_01test',
              description: 'Stora Plan',
              tax_mode: 'account_setting',
              billing_cycle: {
                interval: priceId === PRICES.YEARLY ? 'year' : 'month',
                frequency: 1,
              },
              unit_price: {
                amount: priceId === PRICES.YEARLY ? '24000' : '2000',
                currency_code: 'USD',
              },
              status: 'active',
              quantity: {minimum: 1, maximum: 1},
            },
          },
        ],
        custom_data: {ownerId: 'seller_abc'},
        ...extraData,
      },
    });

  // 1. subscription.created (trialing -> NO paid access granted yet)
  const e1 = makeSubEvent('evt_01', 'subscription.created', 'trialing', PRICES.MONTHLY);
  const res1 = await invoke(e1, signPaddlePayload(e1));
  assert.equal(res1.statusCode, 200);
  assert.equal(res1.jsonBody.handled, true);
  assert.equal(subscriptions.get('seller_abc')?.status, 'trial');
  assert.equal(subscriptions.get('seller_abc')?.hasPaidAccess, false);

  // 2. subscription.activated (active -> paid access GRANTED)
  const e2 = makeSubEvent('evt_02', 'subscription.activated', 'active', PRICES.MONTHLY);
  const res2 = await invoke(e2, signPaddlePayload(e2));
  assert.equal(res2.statusCode, 200);
  assert.equal(subscriptions.get('seller_abc')?.status, 'active');
  assert.equal(subscriptions.get('seller_abc')?.planId, 'MONTHLY');
  assert.equal(subscriptions.get('seller_abc')?.currency, 'USD');
  assert.equal(subscriptions.get('seller_abc')?.hasPaidAccess, true);

  // Duplicate delivery of evt_02 must be skipped safely
  const res2Dup = await invoke(e2, signPaddlePayload(e2));
  assert.equal(res2Dup.statusCode, 200);
  assert.equal(res2Dup.jsonBody.duplicate, true);
  assert.equal(authEvents.length, 1);

  // 3. subscription.updated (upgrade to Pro Plus yearly in EUR)
  const e3 = makeSubEvent('evt_03', 'subscription.updated', 'active', PRICES.YEARLY, {
    currency_code: 'EUR',
  });
  const res3 = await invoke(e3, signPaddlePayload(e3));
  assert.equal(res3.statusCode, 200);
  assert.equal(subscriptions.get('seller_abc')?.planId, 'YEARLY');
  assert.equal(subscriptions.get('seller_abc')?.planName, 'PRO PLUS');
  assert.equal(subscriptions.get('seller_abc')?.currency, 'EUR');
  assert.equal(subscriptions.get('seller_abc')?.hasPaidAccess, true);

  // 4. subscription.past_due (revokes paid access)
  const e3b = makeSubEvent('evt_03b', 'subscription.past_due', 'past_due', PRICES.YEARLY, {
    currency_code: 'EUR',
  });
  const res3b = await invoke(e3b, signPaddlePayload(e3b));
  assert.equal(res3b.statusCode, 200);
  assert.equal(subscriptions.get('seller_abc')?.status, 'past_due');
  assert.equal(subscriptions.get('seller_abc')?.hasPaidAccess, false);

  // 5. transaction.payment_failed (no custom_data — resolves owner via subscription_id!)
  const e4 = JSON.stringify({
    event_id: 'evt_04',
    event_type: 'transaction.payment_failed',
    occurred_at: '2026-12-26T10:00:00Z',
    data: {
      id: 'txn_01fail',
      status: 'past_due',
      customer_id: 'ctm_01test456',
      subscription_id: 'sub_01test123',
      currency_code: 'EUR',
      details: {tax_rates_used: [], line_items: [], totals: {grand_total: '24000'}},
      payments: [],
      items: [{price_id: PRICES.YEARLY, quantity: 1, price: {id: PRICES.YEARLY, unit_price: {amount: '24000', currency_code: 'EUR'}, product_id: 'pro_01test', description: 'Pro Plus', tax_mode: 'account_setting', status: 'active', quantity: {minimum: 1, maximum: 1}}}],
    },
  });
  const res4 = await invoke(e4, signPaddlePayload(e4));
  assert.equal(res4.statusCode, 200);
  assert.equal(subscriptions.get('seller_abc')?.status, 'past_due');
  assert.equal(subscriptions.get('seller_abc')?.hasPaidAccess, false);
  assert.equal(billingEvents.get('evt_04')?.amount, 240);

  // 6. transaction.completed (recovers to active with paid access)
  const e5 = JSON.stringify({
    event_id: 'evt_05',
    event_type: 'transaction.completed',
    occurred_at: '2026-12-26T11:00:00Z',
    data: {
      id: 'txn_01ok',
      status: 'completed',
      customer_id: 'ctm_01test456',
      subscription_id: 'sub_01test123',
      currency_code: 'EUR',
      billing_period: {starts_at: '2026-12-26T11:00:00Z', ends_at: '2027-12-26T11:00:00Z'},
      details: {tax_rates_used: [], line_items: [], totals: {grand_total: '24000'}},
      payments: [],
      items: [{price_id: PRICES.YEARLY, quantity: 1, price: {id: PRICES.YEARLY, unit_price: {amount: '24000', currency_code: 'EUR'}, product_id: 'pro_01test', description: 'Pro Plus', tax_mode: 'account_setting', status: 'active', quantity: {minimum: 1, maximum: 1}}}],
      custom_data: {ownerId: 'seller_abc'},
    },
  });
  const res5 = await invoke(e5, signPaddlePayload(e5));
  assert.equal(res5.statusCode, 200);
  assert.equal(subscriptions.get('seller_abc')?.status, 'active');
  assert.equal(subscriptions.get('seller_abc')?.hasPaidAccess, true);
  assert.equal(subscriptions.get('seller_abc')?.currency, 'EUR');
  assert.equal(subscriptions.get('seller_abc')?.paddleTransactionId, 'txn_01ok');

  // 7. subscription.canceled (revokes paid access and records cancellation date)
  const e6 = makeSubEvent('evt_06', 'subscription.canceled', 'canceled', PRICES.YEARLY, {
    canceled_at: '2026-12-27T09:00:00Z',
  });
  const res6 = await invoke(e6, signPaddlePayload(e6));
  assert.equal(res6.statusCode, 200);
  assert.equal(subscriptions.get('seller_abc')?.status, 'canceled');
  assert.equal(subscriptions.get('seller_abc')?.hasPaidAccess, false);
  assert.equal(subscriptions.get('seller_abc')?.canceledAt, '2026-12-27T09:00:00Z');
  assert.equal(billingEvents.size, 7);
});
