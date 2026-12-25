import {initializePaddle, type Paddle, type PaddleEventData} from '@paddle/paddle-js';
import type {PlanId, SubscriptionState} from '../types';

export interface PaddlePublicConfig {
  configured: boolean;
  environment: 'sandbox' | 'production';
  clientToken: string;
  prices: {
    MONTHLY: string;
    YEARLY: string;
  };
}

let cachedConfig: PaddlePublicConfig | null = null;
let paddleInstance: Paddle | null = null;
let paddleInitToken = '';
let pendingCheckoutCallbacks: {
  onCompleted?: (transactionId: string) => void;
  onClosed?: () => void;
} = {};

export async function fetchPaddleConfig(force = false): Promise<PaddlePublicConfig> {
  if (cachedConfig && !force) return cachedConfig;
  const fallback: PaddlePublicConfig = {
    configured: false,
    environment: 'production',
    clientToken: '',
    prices: {
      MONTHLY: 'pri_01manc3wz3x91kj6j77jpkvdjv',
      YEARLY: 'pri_01manc65r8rj88zexvkmzf0tsk',
    },
  };
  try {
    const res = await fetch('/api/paddle/config');
    if (!res.ok) return fallback;
    const data = (await res.json()) as Partial<PaddlePublicConfig>;
    cachedConfig = {
      configured: Boolean(data.configured && data.clientToken),
      environment: data.environment === 'sandbox' ? 'sandbox' : 'production',
      clientToken: data.clientToken || '',
      prices: {
        MONTHLY: data.prices?.MONTHLY || fallback.prices.MONTHLY,
        YEARLY: data.prices?.YEARLY || fallback.prices.YEARLY,
      },
    };
    return cachedConfig;
  } catch {
    return fallback;
  }
}

async function ensurePaddleInstance(config: PaddlePublicConfig): Promise<Paddle | null> {
  if (!config.configured || !config.clientToken) return null;
  if (paddleInstance && paddleInitToken === config.clientToken) {
    return paddleInstance;
  }
  const instance = await initializePaddle({
    environment: config.environment,
    token: config.clientToken,
    eventCallback: (event: PaddleEventData) => {
      if (event.name === 'checkout.completed') {
        const txId = (event.data as {transaction_id?: string} | undefined)?.transaction_id || '';
        pendingCheckoutCallbacks.onCompleted?.(txId);
      } else if (event.name === 'checkout.closed') {
        pendingCheckoutCallbacks.onClosed?.();
      }
    },
  });
  if (instance) {
    paddleInstance = instance;
    paddleInitToken = config.clientToken;
  }
  return instance ?? null;
}

export async function openPaddlePlanCheckout(params: {
  planId: Exclude<PlanId, 'FREE_TRIAL'>;
  ownerId: string;
  customerEmail?: string;
  storeUsername?: string;
  theme?: 'light' | 'dark';
  onCompleted: (transactionId: string) => void;
  onClosed?: () => void;
}): Promise<{ok: boolean; needsSetup?: boolean; error?: string}> {
  const config = await fetchPaddleConfig(true);
  const priceId = config.prices[params.planId];
  if (!priceId) {
    return {ok: false, error: 'Selected plan Price ID is missing.'};
  }
  if (!config.configured || !config.clientToken) {
    return {
      ok: false,
      needsSetup: true,
      error:
        'Paddle checkout activates once PADDLE_CLIENT_TOKEN (and PADDLE_API_KEY / PADDLE_WEBHOOK_SECRET) are saved in Settings → Secrets.',
    };
  }

  try {
    const paddle = await ensurePaddleInstance(config);
    if (!paddle) {
      return {ok: false, error: 'Could not initialize Paddle checkout. Please try again.'};
    }

    pendingCheckoutCallbacks = {
      onCompleted: params.onCompleted,
      onClosed: params.onClosed,
    };

    paddle.Checkout.open({
      items: [{priceId, quantity: 1}],
      ...(params.customerEmail ? {customer: {email: params.customerEmail}} : {}),
      customData: {
        ownerId: params.ownerId,
        planId: params.planId,
        storeUsername: params.storeUsername || '',
      },
      settings: {
        displayMode: 'overlay',
        theme: params.theme === 'dark' ? 'dark' : 'light',
        allowLogout: false,
      },
    });
    return {ok: true};
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to open Paddle checkout.',
    };
  }
}

export async function verifyPaddleTransactionOnServer(params: {
  transactionId: string;
  ownerId: string;
  planId: Exclude<PlanId, 'FREE_TRIAL'>;
  storeUsername?: string;
}): Promise<{ok: boolean; subscription?: SubscriptionState; error?: string}> {
  try {
    const res = await fetch('/api/paddle/verify-transaction', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(params),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      subscription?: SubscriptionState;
      error?: string;
    };
    if (!res.ok || !data.ok || !data.subscription) {
      return {
        ok: false,
        error: data.error || 'Could not confirm your Paddle payment yet.',
      };
    }
    return {ok: true, subscription: data.subscription};
  } catch {
    return {ok: false, error: 'Network error while verifying payment.'};
  }
}

export async function fetchServerSubscription(
  ownerId: string
): Promise<SubscriptionState | null> {
  if (!ownerId) return null;
  try {
    const res = await fetch(`/api/subscriptions/${encodeURIComponent(ownerId)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as {subscription?: SubscriptionState | null};
    return data.subscription ?? null;
  } catch {
    return null;
  }
}
