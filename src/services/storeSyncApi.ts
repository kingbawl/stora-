import type {
  AnalyticsEvent,
  CartItem,
  CartSessionStatus,
  Category,
  MessagingPlatform,
  Product,
  PublicStoreSnapshot,
  StoreProfile,
  TrackedCart,
} from '../types';
import {sanitizeUsername} from '../utils/storeLogic';

export async function publishStoreSnapshotToServer(params: {
  ownerId: string;
  store: StoreProfile;
  categories: Category[];
  products: Product[];
}): Promise<boolean> {
  const slug = sanitizeUsername(params.store.username);
  if (!slug) return false;
  try {
    const res = await fetch(`/api/stores/${encodeURIComponent(slug)}`, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(params),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface ServerDomainConfig {
  publicOrigin: string;
  customDomainTarget: string;
  customDomainIp: string;
  storeDomainSuffix: string;
}

export interface DomainVerifyResult {
  ok: boolean;
  domain: string;
  status: 'verified' | 'pending';
  checkedAt: string;
  message: string;
  expectedTarget: string;
  foundRecords: string[];
}

export async function fetchServerConfig(): Promise<ServerDomainConfig | null> {
  try {
    const res = await fetch('/api/config');
    if (!res.ok) return null;
    return (await res.json()) as ServerDomainConfig;
  } catch {
    return null;
  }
}

export async function resolveStoreByHost(
  host?: string
): Promise<{storeUsername: string; snapshot: PublicStoreSnapshot} | null> {
  try {
    const query = host ? `?host=${encodeURIComponent(host)}` : '';
    const res = await fetch(`/api/domains/resolve${query}`);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      storeUsername?: string;
      snapshot?: PublicStoreSnapshot;
    };
    if (!data.storeUsername || !data.snapshot) return null;
    return {storeUsername: data.storeUsername, snapshot: data.snapshot};
  } catch {
    return null;
  }
}

export async function verifyCustomDomainOnServer(
  username: string,
  domain: string
): Promise<{result: DomainVerifyResult | null; error: string | null}> {
  const slug = sanitizeUsername(username);
  if (!slug) return {result: null, error: 'Invalid store username.'};
  try {
    const res = await fetch(
      `/api/stores/${encodeURIComponent(slug)}/domain/verify`,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({domain}),
      }
    );
    const data = (await res.json()) as Partial<DomainVerifyResult> & {error?: string};
    if (!res.ok) {
      return {result: null, error: data.error || 'Could not verify domain.'};
    }
    return {result: data as DomainVerifyResult, error: null};
  } catch {
    return {result: null, error: 'Network error while verifying DNS records.'};
  }
}

export async function fetchPublicStoreSnapshot(
  username: string
): Promise<PublicStoreSnapshot | null> {
  const slug = sanitizeUsername(username);
  if (!slug) return null;
  try {
    const res = await fetch(`/api/stores/${encodeURIComponent(slug)}`);
    if (!res.ok) return null;
    const data = (await res.json()) as {snapshot?: PublicStoreSnapshot};
    return data.snapshot ?? null;
  } catch {
    return null;
  }
}

export async function syncTrackedCartToServer(
  username: string,
  payload: {
    id: string;
    currency: string;
    items: CartItem[];
    lastAction: string;
    status?: CartSessionStatus;
    unread?: boolean;
    orderNumber?: string;
    customerName?: string;
    customerPhone?: string;
    customerAddress?: string;
    buyerLocation?: string;
    buyerDevice?: string;
    buyerSource?: string;
    note?: string;
    platform?: MessagingPlatform;
    buyerLabel?: string;
  }
): Promise<TrackedCart | null> {
  const slug = sanitizeUsername(username);
  if (!slug) return null;
  try {
    const res = await fetch(`/api/stores/${encodeURIComponent(slug)}/carts`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {cart?: TrackedCart};
    return data.cart ?? null;
  } catch {
    return null;
  }
}

export async function fetchTrackedCartsFromServer(
  username: string
): Promise<TrackedCart[] | null> {
  const slug = sanitizeUsername(username);
  if (!slug) return null;
  try {
    const res = await fetch(`/api/stores/${encodeURIComponent(slug)}/carts`);
    if (!res.ok) return null;
    const data = (await res.json()) as {carts?: TrackedCart[]};
    return Array.isArray(data.carts) ? data.carts : [];
  } catch {
    return null;
  }
}

export async function updateServerCartStatus(
  username: string,
  cartId: string,
  patch: {status?: CartSessionStatus; unread?: boolean}
): Promise<boolean> {
  const slug = sanitizeUsername(username);
  if (!slug) return false;
  try {
    const res = await fetch(
      `/api/stores/${encodeURIComponent(slug)}/carts/${encodeURIComponent(cartId)}`,
      {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(patch),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function markAllServerCartsRead(username: string): Promise<boolean> {
  const slug = sanitizeSlugSafe(username);
  if (!slug) return false;
  try {
    const res = await fetch(`/api/stores/${encodeURIComponent(slug)}/carts/mark-read`, {
      method: 'POST',
    });
    return res.ok;
  } catch {
    return false;
  }
}

function sanitizeSlugSafe(username: string): string {
  return sanitizeUsername(username);
}

export async function pushPublicAnalyticsEvent(
  username: string,
  event: Omit<AnalyticsEvent, 'id' | 'timestamp'> & {id?: string}
): Promise<void> {
  const slug = sanitizeUsername(username);
  if (!slug) return;
  try {
    await fetch(`/api/stores/${encodeURIComponent(slug)}/analytics`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(event),
    });
  } catch {
    // Non-blocking fallback
  }
}

export async function fetchServerAnalyticsEvents(
  username: string
): Promise<AnalyticsEvent[] | null> {
  const slug = sanitizeUsername(username);
  if (!slug) return null;
  try {
    const res = await fetch(`/api/stores/${encodeURIComponent(slug)}/analytics`);
    if (!res.ok) return null;
    const data = (await res.json()) as {events?: AnalyticsEvent[]};
    return Array.isArray(data.events) ? data.events : [];
  } catch {
    return null;
  }
}
