import 'dotenv/config';
import express, {type Request, type Response} from 'express';
import fs from 'fs';
import path from 'path';
import {resolve4, resolveCname} from 'node:dns/promises';
import {fileURLToPath} from 'url';
import {GoogleGenAI} from '@google/genai';
import {createClient, type SupabaseClient} from '@supabase/supabase-js';
import {
  createPaddleWebhookHandler,
  type SubscriptionMutationInput,
} from './server/paddleWebhook.ts';
import {
  dispatchWebPushNotifications,
  getPublicVapidKey,
} from './server/webPush.ts';

// Server-only Supabase configuration (NEVER exposed to the browser)
let cachedServerSupabase: SupabaseClient | null = null;
let cachedSupabaseSignature = '';

function normalizeSupabaseBaseUrl(rawUrl?: string, projectId?: string): string {
  const trimmed = (rawUrl || '').trim();
  if (trimmed) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        // Accept both https://<ref>.supabase.co and https://<ref>.supabase.co/rest/v1/
        return parsed.origin;
      }
    } catch {
      return '';
    }
  }
  const cleanProject = (projectId || '').trim().replace(/[^a-z0-9-]/gi, '');
  if (cleanProject) {
    return `https://${cleanProject}.supabase.co`;
  }
  return '';
}

function getServerSupabaseConfig(): {url: string; key: string; anonKey: string} {
  const url = normalizeSupabaseBaseUrl(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_PROJECT_ID
  );
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return {url, key: serviceKey || anonKey, anonKey};
}

function getServerSupabaseClient(): SupabaseClient | null {
  const {url, key} = getServerSupabaseConfig();
  if (!url || !key) return null;
  const sig = `${url}|${key.slice(0, 16)}`;
  if (cachedServerSupabase && cachedSupabaseSignature === sig) {
    return cachedServerSupabase;
  }
  cachedServerSupabase = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  cachedSupabaseSignature = sig;
  return cachedServerSupabase;
}

const PADDLE_DEFAULT_PRICES = {
  MONTHLY: 'pri_01manc3wz3x91kj6j77jpkvdjv',
  YEARLY: 'pri_01manc65r8rj88zexvkmzf0tsk',
} as const;

function getPaddleServerConfig() {
  const envRaw = (process.env.PADDLE_ENV || '').trim().toLowerCase();
  const environment: 'sandbox' | 'production' =
    envRaw === 'sandbox' ? 'sandbox' : 'production';
  const clientToken = (process.env.PADDLE_CLIENT_TOKEN || '').trim();
  const apiKey = (process.env.PADDLE_API_KEY || '').trim();
  const webhookSecret = (process.env.PADDLE_WEBHOOK_SECRET || '').trim();
  const prices = {
    MONTHLY:
      (process.env.PADDLE_PRICE_PRO_MONTHLY || '').trim() || PADDLE_DEFAULT_PRICES.MONTHLY,
    YEARLY:
      (process.env.PADDLE_PRICE_PRO_PLUS_YEARLY || '').trim() ||
      PADDLE_DEFAULT_PRICES.YEARLY,
  };
  const apiBase =
    environment === 'sandbox' ? 'https://sandbox-api.paddle.com' : 'https://api.paddle.com';
  return {
    environment,
    clientToken,
    apiKey,
    webhookSecret,
    prices,
    apiBase,
    configured: Boolean(clientToken),
  };
}

function resolvePlanFromPriceId(
  priceId: string,
  prices: {MONTHLY: string; YEARLY: string}
): {planId: 'MONTHLY' | 'YEARLY'; planName: string; price: number} | null {
  if (priceId === prices.MONTHLY) {
    return {planId: 'MONTHLY', planName: 'PRO', price: 20};
  }
  if (priceId === prices.YEARLY) {
    return {planId: 'YEARLY', planName: 'PRO PLUS', price: 240};
  }
  return null;
}

function escapeHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Shared server-side Gemini client
const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
  });
};

// Pure cosine similarity helper for semantic product ranking
function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

// Lightweight in-memory embedding cache keyed by product text hash
const embeddingCache = new Map<string, number[]>();

// Lightweight public storefront & live buyer cart sync store (Supabase-ready bridge)
interface StoredCartItem {
  productId: string;
  name: string;
  unitPrice: number;
  originalPrice: number;
  image: string;
  category: string;
  quantity: number;
}

interface StoredTrackedCart {
  id: string;
  storeUsername: string;
  orderNumber?: string;
  buyerLabel: string;
  items: StoredCartItem[];
  subtotal: number;
  totalQuantity: number;
  currency: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  buyerLocation?: string;
  buyerDevice?: string;
  buyerSource?: string;
  note: string;
  platform?: 'whatsapp' | 'instagram' | 'messenger';
  status: 'active' | 'sent' | 'completed' | 'cleared' | 'cancelled';
  lastAction: string;
  activityLog?: Array<{action: string; at: string}>;
  unread: boolean;
  createdAt: string;
  updatedAt: string;
}

interface StoredPublicSnapshot {
  ownerId: string;
  store: Record<string, unknown>;
  categories: Array<Record<string, unknown>>;
  products: Array<Record<string, unknown>>;
  updatedAt: string;
}

interface StoredPublicAnalyticsEvent {
  id: string;
  type: 'store_visit' | 'product_view' | 'cart_add' | 'chat_click' | 'order_sent';
  productId?: string;
  productName?: string;
  platform?: 'whatsapp' | 'instagram' | 'messenger';
  city?: string;
  country?: string;
  lat?: number;
  lng?: number;
  device?: string;
  source?: string;
  approxGeo?: boolean;
  timestamp: string;
}

interface StoredPushSubscription {
  endpoint: string;
  platform: 'web' | 'android' | 'ios';
  subscription?: Record<string, unknown>;
  deviceToken?: string;
  updatedAt: string;
}

interface StoredSubscriptionRecord {
  planId: 'FREE_TRIAL' | 'MONTHLY' | 'YEARLY';
  planName: string;
  price: number;
  currency?: string;
  status: 'trial' | 'active' | 'pending_payment' | 'past_due' | 'canceled';
  hasPaidAccess?: boolean;
  startedAt: string;
  trialEndsAt: string | null;
  nextBillingDate: string | null;
  nextBilledAt?: string | null;
  paymentProviderConnected: boolean;
  paddlePriceId?: string;
  paddleSubscriptionId?: string;
  paddleTransactionId?: string;
  paddleCustomerId?: string;
  lastEventId?: string;
  lastPaymentFailedAt?: string | null;
  canceledAt?: string | null;
  updatedAt: string;
}

interface SyncDatabase {
  stores: Record<string, StoredPublicSnapshot>;
  carts: Record<string, StoredTrackedCart[]>;
  events: Record<string, StoredPublicAnalyticsEvent[]>;
  pushSubscriptions: Record<string, StoredPushSubscription[]>;
  subscriptions: Record<string, StoredSubscriptionRecord>;
  processedWebhookIds: string[];
}

const SYNC_DATA_DIR = path.resolve(__dirname, '.data');
const SYNC_DATA_FILE = path.join(SYNC_DATA_DIR, 'store-sync.json');

function sanitizeSlug(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, 32);
}

function normalizeDomain(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .split(/[/?#]/)[0]
    .replace(/:\d+$/, '')
    .replace(/\.+$/, '');
}

function validateDomain(raw: string): string | null {
  const cleaned = normalizeDomain(raw);
  if (!cleaned) return null;
  if (
    cleaned === 'localhost' ||
    cleaned.endsWith('.local') ||
    cleaned.endsWith('.internal') ||
    cleaned.endsWith('.test') ||
    cleaned.endsWith('.invalid') ||
    cleaned.endsWith('.arpa')
  ) {
    return 'Please enter a valid public domain name.';
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(cleaned)) {
    return 'Please enter a domain name, not an IP address.';
  }
  const hostnameRegex =
    /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
  if (!hostnameRegex.test(cleaned)) {
    return 'Enter a valid domain like mybrand.store or shop.mybrand.com.';
  }
  return null;
}

function getExpectedDomainTarget(req?: Request): {cnameTarget: string; ipTarget: string} {
  const envCname = normalizeDomain(process.env.CUSTOM_DOMAIN_CNAME || '');
  const envIp = String(process.env.CUSTOM_DOMAIN_IP || '').trim();
  const rawAppUrl = (process.env.APP_URL || '').trim();
  let appHost = '';
  if (/^https?:\/\//i.test(rawAppUrl) && !rawAppUrl.includes('MY_APP_URL')) {
    try {
      appHost = normalizeDomain(new URL(rawAppUrl).hostname);
    } catch {
      appHost = '';
    }
  }
  const reqHostRaw = req
    ? String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0]
    : '';
  const reqHost = normalizeDomain(reqHostRaw);
  return {
    cnameTarget: envCname || appHost || reqHost,
    ipTarget: envIp,
  };
}

function getAutoPublicOrigin(req: Request): string {
  const rawAppUrl = (process.env.APP_URL || '').trim();
  if (/^https?:\/\//i.test(rawAppUrl) && !rawAppUrl.includes('MY_APP_URL')) {
    return rawAppUrl.replace(/\/$/, '');
  }
  const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (!forwardedHost) return '';
  const protoHeader = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const isLocal = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(forwardedHost);
  const proto = protoHeader === 'https' || protoHeader === 'http'
    ? protoHeader
    : isLocal
      ? 'http'
      : 'https';
  return `${proto}://${forwardedHost}`.replace(/\/$/, '');
}

function scoreProductsLocally(
  query: string,
  products: Array<{id: string; name: string; description?: string; category?: string}>
): Array<{id: string; score: number}> {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  const qLower = query.toLowerCase();
  return products
    .map((p) => {
      const name = String(p.name || '').toLowerCase();
      const cat = String(p.category || '').toLowerCase();
      const desc = String(p.description || '').toLowerCase();
      let score = 0;
      if (name.includes(qLower)) score += 1.0;
      else if (cat.includes(qLower)) score += 0.6;
      else if (desc.includes(qLower)) score += 0.45;
      for (const tok of tokens) {
        if (name.includes(tok)) score += 0.35;
        if (cat.includes(tok)) score += 0.2;
        if (desc.includes(tok)) score += 0.12;
      }
      return {id: p.id, score: Number(Math.min(1, score).toFixed(4))};
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);
}

function loadSyncDb(): SyncDatabase {
  try {
    if (fs.existsSync(SYNC_DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SYNC_DATA_FILE, 'utf-8')) as Partial<SyncDatabase>;
      return {
        stores: parsed.stores && typeof parsed.stores === 'object' ? parsed.stores : {},
        carts: parsed.carts && typeof parsed.carts === 'object' ? parsed.carts : {},
        events: parsed.events && typeof parsed.events === 'object' ? parsed.events : {},
        pushSubscriptions:
          parsed.pushSubscriptions && typeof parsed.pushSubscriptions === 'object'
            ? parsed.pushSubscriptions
            : {},
        subscriptions:
          parsed.subscriptions && typeof parsed.subscriptions === 'object'
            ? parsed.subscriptions
            : {},
        processedWebhookIds: Array.isArray(parsed.processedWebhookIds)
          ? parsed.processedWebhookIds.slice(-500)
          : [],
      };
    }
  } catch {
    // Fall back to empty in-memory state if unreadable
  }
  return {
    stores: {},
    carts: {},
    events: {},
    pushSubscriptions: {},
    subscriptions: {},
    processedWebhookIds: [],
  };
}

const syncDb: SyncDatabase = loadSyncDb();

function persistSyncDb(): void {
  try {
    if (!fs.existsSync(SYNC_DATA_DIR)) {
      fs.mkdirSync(SYNC_DATA_DIR, {recursive: true});
    }
    fs.writeFileSync(SYNC_DATA_FILE, JSON.stringify(syncDb), 'utf-8');
  } catch {
    // Ignore disk write issues in read-only runtimes
  }
}

// Active SSE subscribers per store slug
const sseSubscribers = new Map<string, Set<Response>>();

function broadcastStoreEvent(slug: string, payload: Record<string, unknown>): void {
  const subs = sseSubscribers.get(slug);
  if (!subs || subs.size === 0) return;
  const serialized = `data: ${JSON.stringify(payload)}\n\n`;
  for (const res of subs) {
    try {
      res.write(serialized);
    } catch {
      subs.delete(res);
    }
  }
}

function sanitizeCartItems(rawItems: unknown): StoredCartItem[] {
  if (!Array.isArray(rawItems)) return [];
  return rawItems.slice(0, 50).map((item) => {
    const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const qty = Math.max(0, Math.min(99, Math.floor(Number(rec.quantity) || 0)));
    const unitPrice = Math.max(0, Number(rec.unitPrice) || 0);
    const originalPrice = Math.max(0, Number(rec.originalPrice) || unitPrice);
    return {
      productId: String(rec.productId || '').slice(0, 80),
      name: String(rec.name || 'Item').slice(0, 140),
      unitPrice,
      originalPrice,
      image: typeof rec.image === 'string' ? rec.image.slice(0, 200000) : '',
      category: String(rec.category || 'General').slice(0, 80),
      quantity: qty,
    };
  }).filter((item) => item.productId && item.quantity > 0);
}

function isSafeMediaUrlServer(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(trimmed)) return true;
  if (/^data:video\/(mp4|webm|ogg|quicktime);base64,/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeMediaListServer(raw: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(raw)) return [];
  const out: Array<Record<string, unknown>> = [];
  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (!isSafeMediaUrlServer(rec.url)) continue;
    out.push({
      id: String(rec.id || `med_${out.length}`).slice(0, 80),
      type: rec.type === 'video' ? 'video' : 'image',
      url: String(rec.url).trim(),
      ...(typeof rec.caption === 'string' && rec.caption.trim()
        ? {caption: rec.caption.trim().slice(0, 140)}
        : {}),
    });
  }
  return out;
}

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
// Parse raw request body for Paddle webhook signature verification BEFORE express.json()
const paddleRawBodyParser = express.raw({type: '*/*', limit: '2mb'});
app.use('/api/webhooks/paddle', paddleRawBodyParser);
app.use('/api/paddle/webhook', paddleRawBodyParser);

app.use(
  express.json({
    limit: '20mb',
    verify: (req, _res, buf) => {
      (req as Request & {rawBody?: string}).rawBody = buf.toString('utf8');
    },
  })
);

app.get('/api/health', (_req: Request, res: Response) => {
  const paddleCfg = getPaddleServerConfig();
  res.json({
    ok: true,
    integrations: {
      supabase: Boolean(getServerSupabaseClient()),
      paddleCheckout: paddleCfg.configured,
      paddleVerification: Boolean(paddleCfg.apiKey),
      paddleWebhooks: Boolean(paddleCfg.webhookSecret),
      aiSearch: Boolean(process.env.GEMINI_API_KEY),
      webPush: Boolean(getPublicVapidKey()),
    },
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/push/public-key', (_req: Request, res: Response) => {
  const publicKey = getPublicVapidKey();
  res.json({
    enabled: Boolean(publicKey),
    publicKey,
  });
});

app.get('/api/config', (req: Request, res: Response) => {
  const targets = getExpectedDomainTarget(req);
  const paddleCfg = getPaddleServerConfig();
  const suffix =
    process.env.STORE_DOMAIN_SUFFIX || process.env.VITE_STORE_DOMAIN_SUFFIX || '';
  res.json({
    publicOrigin: getAutoPublicOrigin(req),
    customDomainTarget: targets.cnameTarget,
    customDomainIp: targets.ipTarget,
    storeDomainSuffix: normalizeDomain(suffix),
    vapidPublicKey: getPublicVapidKey(),
    integrations: {
      supabase: Boolean(getServerSupabaseClient()),
      paddleCheckout: paddleCfg.configured,
      paddleWebhooks: Boolean(paddleCfg.webhookSecret),
      aiSearch: Boolean(process.env.GEMINI_API_KEY),
      webPush: Boolean(getPublicVapidKey()),
    },
  });
});

// Resolve a custom domain hostname directly to its live seller store
app.get('/api/domains/resolve', (req: Request, res: Response) => {
  const requestedHostRaw =
    typeof req.query.host === 'string' && req.query.host.trim()
      ? req.query.host
      : String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0];
  const host = normalizeDomain(requestedHostRaw);
  if (!host || host === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    res.status(404).json({error: 'No custom domain mapped for this host.'});
    return;
  }
  const matchEntry = Object.entries(syncDb.stores).find(([, snap]) => {
    const dom = normalizeDomain(String(snap.store.customDomain || ''));
    return Boolean(dom) && dom === host;
  });
  if (!matchEntry) {
    res.status(404).json({error: 'No store is connected to this domain.'});
    return;
  }
  const [slug, snapshot] = matchEntry;
  res.json({storeUsername: slug, snapshot});
});

// Publish / sync public storefront snapshot (never stores emails or passwords)
app.put('/api/stores/:username', (req: Request, res: Response) => {
  const slug = sanitizeSlug(req.params.username);
  if (!slug) {
    res.status(400).json({error: 'Invalid store username.'});
    return;
  }
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const storeObj = body.store && typeof body.store === 'object' ? (body.store as Record<string, unknown>) : null;
  if (!storeObj) {
    res.status(400).json({error: 'Store profile is required.'});
    return;
  }

  const rawDomain = typeof storeObj.customDomain === 'string' ? storeObj.customDomain : '';
  const cleanedDomain = normalizeDomain(rawDomain);
  const domainError = validateDomain(cleanedDomain);
  if (domainError) {
    res.status(400).json({error: domainError});
    return;
  }

  if (cleanedDomain) {
    const duplicate = Object.entries(syncDb.stores).find(([otherSlug, otherSnap]) => {
      if (otherSlug === slug) return false;
      return normalizeDomain(String(otherSnap.store.customDomain || '')) === cleanedDomain;
    });
    if (duplicate) {
      res.status(409).json({error: 'This domain is already connected to another store.'});
      return;
    }
  }

  const prevSnapshot = syncDb.stores[slug];
  const prevDomain = normalizeDomain(String(prevSnapshot?.store.customDomain || ''));
  const sameDomain = Boolean(cleanedDomain) && cleanedDomain === prevDomain;

  const customDomainStatus = !cleanedDomain
    ? 'none'
    : sameDomain
      ? (prevSnapshot?.store.customDomainStatus || storeObj.customDomainStatus || 'pending')
      : 'pending';

  const snapshot: StoredPublicSnapshot = {
    ownerId: String(body.ownerId || '').slice(0, 80),
    store: {
      id: String(storeObj.id || '').slice(0, 80),
      ownerId: String(storeObj.ownerId || body.ownerId || '').slice(0, 80),
      name: String(storeObj.name || '').slice(0, 120),
      username: slug,
      description: String(storeObj.description || '').slice(0, 600),
      logoText: String(storeObj.logoText || '').slice(0, 4),
      logoUrl: typeof storeObj.logoUrl === 'string' ? storeObj.logoUrl : '',
      bannerColor: String(storeObj.bannerColor || '#1d1d1f').slice(0, 20),
      accentColor: String(storeObj.accentColor || '#0071e3').slice(0, 20),
      currency: String(storeObj.currency || 'USD').slice(0, 10),
      layout: storeObj.layout === 'list' ? 'list' : 'grid',
      isPublished: Boolean(storeObj.isPublished),
      defaultPlatform:
        storeObj.defaultPlatform === 'instagram' || storeObj.defaultPlatform === 'messenger'
          ? storeObj.defaultPlatform
          : 'whatsapp',
      ...(() => {
        const cleanLink = (val: unknown): string => {
          const s = String(val || '').trim().slice(0, 300);
          if (!s) return '';
          if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^https?:/i.test(s)) return '';
          return s;
        };
        const chosen: 'whatsapp' | 'instagram' | 'messenger' =
          storeObj.defaultPlatform === 'instagram' || storeObj.defaultPlatform === 'messenger'
            ? storeObj.defaultPlatform
            : 'whatsapp';
        const wa = cleanLink(storeObj.whatsapp);
        const ig = cleanLink(storeObj.instagram);
        const fb = cleanLink(storeObj.messenger);
        // Enforce single active DM channel on save
        if (chosen === 'instagram' && ig) {
          return {whatsapp: '', instagram: ig, messenger: ''};
        }
        if (chosen === 'messenger' && fb) {
          return {whatsapp: '', instagram: '', messenger: fb};
        }
        if (chosen === 'whatsapp' && wa) {
          return {whatsapp: wa, instagram: '', messenger: ''};
        }
        if (wa) return {whatsapp: wa, instagram: '', messenger: ''};
        if (ig) return {whatsapp: '', instagram: ig, messenger: ''};
        if (fb) return {whatsapp: '', instagram: '', messenger: fb};
        return {whatsapp: '', instagram: '', messenger: ''};
      })(),
      businessHours: String(storeObj.businessHours || '').slice(0, 120),
      location: String(storeObj.location || '').slice(0, 160),
      customDomain: cleanedDomain,
      customDomainStatus,
      customDomainCheckedAt: sameDomain
        ? String(prevSnapshot?.store.customDomainCheckedAt || storeObj.customDomainCheckedAt || '')
        : '',
      customDomainError: sameDomain
        ? String(prevSnapshot?.store.customDomainError || storeObj.customDomainError || '')
        : '',
      createdAt: String(storeObj.createdAt || new Date().toISOString()),
      updatedAt: new Date().toISOString(),
    },
    categories: Array.isArray(body.categories) ? (body.categories.slice(0, 100) as Array<Record<string, unknown>>) : [],
    products: Array.isArray(body.products)
      ? (body.products.slice(0, 250) as Array<Record<string, unknown>>).map((prod) => ({
          ...prod,
          image: isSafeMediaUrlServer(prod.image) ? String(prod.image).trim() : '',
          media: sanitizeMediaListServer(prod.media),
          reviewMedia: sanitizeMediaListServer(prod.reviewMedia),
        }))
      : [],
    updatedAt: new Date().toISOString(),
  };

  syncDb.stores[slug] = snapshot;
  persistSyncDb();
  res.json({
    ok: true,
    username: slug,
    customDomain: cleanedDomain,
    customDomainStatus,
    updatedAt: snapshot.updatedAt,
  });
});

// Verify real DNS records (CNAME / A) for a seller's custom domain
app.post('/api/stores/:username/domain/verify', async (req: Request, res: Response) => {
  const slug = sanitizeSlug(req.params.username);
  if (!slug) {
    res.status(400).json({error: 'Invalid store username.'});
    return;
  }
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const snapshot = syncDb.stores[slug];
  const candidateRaw =
    typeof body.domain === 'string' && body.domain.trim()
      ? body.domain
      : String(snapshot?.store.customDomain || '');
  const domain = normalizeDomain(candidateRaw);
  const validationErr = validateDomain(domain);
  if (!domain || validationErr) {
    res.status(400).json({error: validationErr || 'Please enter a domain name first.'});
    return;
  }

  const duplicate = Object.entries(syncDb.stores).find(([otherSlug, otherSnap]) => {
    if (otherSlug === slug) return false;
    return normalizeDomain(String(otherSnap.store.customDomain || '')) === domain;
  });
  if (duplicate) {
    res.status(409).json({error: 'This domain is already connected to another store.'});
    return;
  }

  const {cnameTarget, ipTarget} = getExpectedDomainTarget(req);
  const checkedAt = new Date().toISOString();
  let cnames: string[] = [];
  let ipv4s: string[] = [];

  try {
    const cnameRes = await resolveCname(domain);
    cnames = cnameRes.map((c) => normalizeDomain(c)).filter(Boolean);
  } catch {
    // Domain may use A record instead of CNAME
  }

  try {
    ipv4s = await resolve4(domain);
  } catch {
    // No A record yet
  }

  let matched = false;
  if (cnameTarget && cnames.some((c) => c === cnameTarget || c.endsWith(`.${cnameTarget}`))) {
    matched = true;
  }
  if (!matched && ipTarget && ipv4s.includes(ipTarget)) {
    matched = true;
  }
  // If host is configured via CUSTOM_DOMAIN_CNAME or APP_URL, compare resolved IPv4 addresses too
  if (!matched && cnameTarget && ipv4s.length > 0 && !cnameTarget.includes('localhost')) {
    try {
      const targetIps = await resolve4(cnameTarget);
      if (targetIps.some((ip) => ipv4s.includes(ip))) {
        matched = true;
      }
    } catch {
      // Target host has no direct IPv4 lookup
    }
  }

  const status: 'verified' | 'pending' = matched ? 'verified' : 'pending';
  const foundSummary = [...cnames, ...ipv4s].slice(0, 4).join(', ');
  const message = matched
    ? `${domain} is connected and pointing to your storefront.`
    : foundSummary
      ? `DNS found (${foundSummary}), but it does not point to ${cnameTarget || ipTarget || 'your store host'} yet.`
      : `No DNS record found for ${domain} yet. Add the record below and allow a few minutes for DNS propagation.`;

  if (snapshot) {
    snapshot.store.customDomain = domain;
    snapshot.store.customDomainStatus = status;
    snapshot.store.customDomainCheckedAt = checkedAt;
    snapshot.store.customDomainError = matched ? '' : message;
    snapshot.updatedAt = checkedAt;
    syncDb.stores[slug] = snapshot;
    persistSyncDb();
  }

  res.json({
    ok: true,
    domain,
    status,
    checkedAt,
    message,
    expectedTarget: cnameTarget || ipTarget,
    foundRecords: [...cnames, ...ipv4s],
  });
});

// Fetch public live storefront snapshot so shared /:username and /store/:username links work on any device
app.get('/api/stores/:username', (req: Request, res: Response) => {
  const slug = sanitizeSlug(req.params.username);
  if (!slug || !syncDb.stores[slug]) {
    res.status(404).json({error: 'Store not found.'});
    return;
  }
  res.json({snapshot: syncDb.stores[slug]});
});

// Record a public storefront analytics event (visit, product_view, chat_click, order_sent)
app.post('/api/stores/:username/analytics', (req: Request, res: Response) => {
  const slug = sanitizeSlug(req.params.username);
  if (!slug) {
    res.status(400).json({error: 'Invalid store username.'});
    return;
  }
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const allowedTypes = new Set(['store_visit', 'product_view', 'cart_add', 'chat_click', 'order_sent']);
  const type = String(body.type || '') as StoredPublicAnalyticsEvent['type'];
  if (!allowedTypes.has(type)) {
    res.status(400).json({error: 'Invalid analytics event type.'});
    return;
  }
  const platform =
    body.platform === 'whatsapp' || body.platform === 'instagram' || body.platform === 'messenger'
      ? body.platform
      : undefined;

  // Prefer real proxy geo headers when hosted behind a CDN/edge; fall back to coarse client region
  const proxyCity = String(req.headers['cf-ipcity'] || req.headers['x-appengine-city'] || req.headers['x-vercel-ip-city'] || '').trim().slice(0, 60);
  const proxyCountryRaw = String(req.headers['cf-ipcountry'] || req.headers['x-appengine-country'] || req.headers['x-vercel-ip-country'] || '').trim().slice(0, 20);
  const proxyCountry = proxyCountryRaw && proxyCountryRaw !== 'XX' && proxyCountryRaw !== 'ZZ' ? proxyCountryRaw : '';
  const proxyLat = Number(req.headers['x-vercel-ip-latitude'] || req.headers['cf-iplatitude'] || '');
  const proxyLng = Number(req.headers['x-vercel-ip-longitude'] || req.headers['cf-iplongitude'] || '');

  const clientCity = typeof body.city === 'string' ? body.city.trim().slice(0, 60) : '';
  const clientCountry = typeof body.country === 'string' ? body.country.trim().slice(0, 20) : '';
  const clientLat = typeof body.lat === 'number' && Number.isFinite(body.lat) ? Math.max(-90, Math.min(90, body.lat)) : undefined;
  const clientLng = typeof body.lng === 'number' && Number.isFinite(body.lng) ? Math.max(-180, Math.min(180, body.lng)) : undefined;

  const hasProxyGeo = Boolean(proxyCity || proxyCountry);
  const city = hasProxyGeo ? proxyCity : clientCity;
  const country = hasProxyGeo ? proxyCountry : clientCountry;
  const lat = Number.isFinite(proxyLat) && Number.isFinite(proxyLng) && (proxyLat !== 0 || proxyLng !== 0)
    ? proxyLat
    : clientLat;
  const lng = Number.isFinite(proxyLat) && Number.isFinite(proxyLng) && (proxyLat !== 0 || proxyLng !== 0)
    ? proxyLng
    : clientLng;

  const productName = typeof body.productName === 'string' ? body.productName.trim().slice(0, 140) : undefined;
  const rawClientId = typeof body.id === 'string' ? body.id.trim() : '';
  const eventId = /^evt_[a-zA-Z0-9_-]{4,60}$/.test(rawClientId)
    ? rawClientId
    : `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const existing = syncDb.events[slug] ?? [];
  const dup = existing.find((e) => e.id === eventId);
  if (dup) {
    res.json({ok: true, event: dup});
    return;
  }

  const event: StoredPublicAnalyticsEvent = {
    id: eventId,
    type,
    productId: typeof body.productId === 'string' ? body.productId.slice(0, 80) : undefined,
    productName: productName || undefined,
    platform,
    city: city || undefined,
    country: country || undefined,
    lat,
    lng,
    device: typeof body.device === 'string' ? body.device.trim().slice(0, 80) : undefined,
    source: typeof body.source === 'string' ? body.source.trim().slice(0, 80) : undefined,
    approxGeo: hasProxyGeo ? false : Boolean(body.approxGeo),
    timestamp: new Date().toISOString(),
  };
  syncDb.events[slug] = [...existing.slice(-499), event];
  persistSyncDb();
  broadcastStoreEvent(slug, {type: 'analytics_updated', event});

  if (type === 'chat_click') {
    const loc = [event.city, event.country].filter(Boolean).join(', ');
    const alertTitle = 'New Chat to Buy click — Stora';
    const alertBody = `A customer clicked Chat to Buy for ${event.productName || 'a product'}${loc ? ` from ${loc}` : ''}.`;
    broadcastStoreEvent(slug, {
      type: 'chat_click_alert',
      title: alertTitle,
      body: alertBody,
      event,
    });

    // Free standards-based Web Push for background browser alerts (auto-prunes expired endpoints)
    const subs = syncDb.pushSubscriptions[slug] ?? [];
    if (subs.length > 0) {
      void dispatchWebPushNotifications(
        subs,
        {
          title: alertTitle,
          body: alertBody,
          tag: `stora-chat-${event.id}`,
          url: `/${encodeURIComponent(slug)}`,
        },
        (expiredEndpoint) => {
          syncDb.pushSubscriptions[slug] = (syncDb.pushSubscriptions[slug] ?? []).filter(
            (item) => item.endpoint !== expiredEndpoint
          );
          persistSyncDb();
        }
      );
    }
  }

  const sb = getServerSupabaseClient();
  if (sb) {
    void Promise.resolve(
      sb.from('analytics_events').insert({
        store_username: slug,
        event_type: event.type,
        product_id: event.productId || null,
        product_name: event.productName || null,
        platform: event.platform || null,
        city: event.city || null,
        country: event.country || null,
        lat: event.lat ?? null,
        lng: event.lng ?? null,
        device: event.device || null,
        source: event.source || null,
        approx_geo: Boolean(event.approxGeo),
        created_at: event.timestamp,
      })
    ).catch(() => {
      // Non-blocking until schema.sql is applied in Supabase
    });
  }

  res.json({ok: true, event});
});

app.get('/api/stores/:username/analytics', (req: Request, res: Response) => {
  const slug = sanitizeSlug(req.params.username);
  if (!slug) {
    res.status(400).json({error: 'Invalid store username.'});
    return;
  }
  res.json({events: syncDb.events[slug] ?? []});
});

// Save Web Push / Capacitor FCM push subscription for seller Chat to Buy alerts
app.post('/api/stores/:username/push-subscriptions', (req: Request, res: Response) => {
  const slug = sanitizeSlug(req.params.username);
  if (!slug) {
    res.status(400).json({error: 'Invalid store username.'});
    return;
  }
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const platform: 'web' | 'android' | 'ios' =
    body.platform === 'android' || body.platform === 'ios' ? body.platform : 'web';
  const subscription =
    body.subscription && typeof body.subscription === 'object'
      ? (body.subscription as Record<string, unknown>)
      : undefined;
  const deviceToken =
    typeof body.deviceToken === 'string' && body.deviceToken.trim()
      ? body.deviceToken.trim().slice(0, 400)
      : undefined;
  const endpoint =
    (typeof subscription?.endpoint === 'string' ? subscription.endpoint.trim() : '') ||
    (deviceToken ? `fcm://${deviceToken}` : '');
  if (!endpoint) {
    res.status(400).json({error: 'Push subscription endpoint or device token is required.'});
    return;
  }

  const list = syncDb.pushSubscriptions[slug] ?? [];
  const nextSub: StoredPushSubscription = {
    endpoint: endpoint.slice(0, 600),
    platform,
    subscription,
    deviceToken,
    updatedAt: new Date().toISOString(),
  };
  syncDb.pushSubscriptions[slug] = [
    nextSub,
    ...list.filter((item) => item.endpoint !== nextSub.endpoint),
  ].slice(0, 50);
  persistSyncDb();

  const sb = getServerSupabaseClient();
  if (sb) {
    void Promise.resolve(
      sb.from('push_subscriptions').upsert(
        {
          store_username: slug,
          platform: nextSub.platform,
          endpoint: nextSub.endpoint,
          subscription_json: nextSub.subscription ?? null,
          device_token: nextSub.deviceToken ?? null,
          updated_at: nextSub.updatedAt,
        },
        {onConflict: 'endpoint'}
      )
    ).catch(() => {
      // Non-blocking until schema.sql is applied in Supabase
    });
  }

  res.json({ok: true, count: syncDb.pushSubscriptions[slug].length});
});

// Server-only Supabase status & auth audit tracking (credentials never leave the server)
app.get('/api/supabase/status', (_req: Request, res: Response) => {
  const {url, key} = getServerSupabaseConfig();
  res.json({configured: Boolean(url && key)});
});

app.post('/api/auth/track', (req: Request, res: Response) => {
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const allowedActions = new Set([
    'signup',
    'login',
    'logout',
    'password_change',
    'profile_update',
    'plan_upgrade',
  ]);
  const action = String(body.action || '');
  const userId = String(body.userId || '').trim().slice(0, 120);
  if (!allowedActions.has(action) || !userId) {
    res.status(400).json({ok: false, error: 'Valid action and userId are required.'});
    return;
  }
  const email = typeof body.email === 'string' ? body.email.trim().slice(0, 180) : null;
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 140) : null;
  const planId = typeof body.planId === 'string' ? body.planId.trim().slice(0, 40) : null;
  const ipAddress =
    String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '')
      .split(',')[0]
      .trim()
      .slice(0, 80) || null;
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 300) || null;

  const sb = getServerSupabaseClient();
  if (sb) {
    void Promise.resolve(
      sb.from('auth_events').insert({
        user_id: userId,
        email,
        full_name: fullName,
        event_type: action,
        provider: 'email',
        plan_id: planId,
        ip_address: ipAddress,
        user_agent: userAgent,
        metadata: {source: 'app_server'},
      })
    ).catch(() => {
      // Non-blocking until supabase/auth_tracking.sql is applied
    });
  }
  res.json({ok: true});
});

app.post('/api/supabase/auth/signout', (_req: Request, res: Response) => {
  res.json({ok: true});
});

// =============================================================================
// Paddle Billing Payments (Pro Monthly & Pro Plus Yearly)
// =============================================================================

app.get('/api/paddle/config', (_req: Request, res: Response) => {
  const cfg = getPaddleServerConfig();
  res.json({
    configured: cfg.configured,
    environment: cfg.environment,
    clientToken: cfg.clientToken,
    prices: cfg.prices,
  });
});

app.get('/api/subscriptions/:ownerId', async (req: Request, res: Response) => {
  const ownerId = String(req.params.ownerId || '').trim().slice(0, 120);
  if (!ownerId) {
    res.status(400).json({error: 'ownerId is required.'});
    return;
  }
  const local = syncDb.subscriptions[ownerId] ?? null;
  if (local) {
    res.json({subscription: local});
    return;
  }
  const sb = getServerSupabaseClient();
  if (sb) {
    try {
      const {data} = await sb
        .from('subscriptions')
        .select('*')
        .eq('owner_id', ownerId)
        .maybeSingle();
      if (data) {
        const sub: StoredSubscriptionRecord = {
          planId:
            data.plan_id === 'MONTHLY' || data.plan_id === 'YEARLY'
              ? data.plan_id
              : 'FREE_TRIAL',
          planName: String(data.plan_name || 'STARTER TRIAL'),
          price: Number(data.price || 0),
          currency: data.currency ? String(data.currency).toUpperCase() : 'USD',
          status:
            data.status === 'active' ||
            data.status === 'past_due' ||
            data.status === 'canceled' ||
            data.status === 'pending_payment'
              ? data.status
              : 'trial',
          hasPaidAccess: Boolean(
            data.has_paid_access ??
              (data.status === 'active' &&
                (data.plan_id === 'MONTHLY' || data.plan_id === 'YEARLY'))
          ),
          startedAt: String(data.created_at || new Date().toISOString()),
          trialEndsAt: data.trial_ends_at ? String(data.trial_ends_at) : null,
          nextBillingDate: data.current_period_end ? String(data.current_period_end) : null,
          nextBilledAt: data.next_billed_at ? String(data.next_billed_at) : null,
          paymentProviderConnected: Boolean(getPaddleServerConfig().configured),
          paddlePriceId: data.paddle_price_id || undefined,
          paddleSubscriptionId: data.paddle_subscription_id || undefined,
          paddleTransactionId: data.paddle_transaction_id || undefined,
          paddleCustomerId: data.paddle_customer_id || undefined,
          lastEventId: data.last_event_id || undefined,
          lastPaymentFailedAt: data.last_payment_failed_at
            ? String(data.last_payment_failed_at)
            : null,
          canceledAt: data.canceled_at ? String(data.canceled_at) : null,
          updatedAt: String(data.updated_at || new Date().toISOString()),
        };
        syncDb.subscriptions[ownerId] = sub;
        persistSyncDb();
        res.json({subscription: sub});
        return;
      }
    } catch {
      // Non-blocking fallback
    }
  }
  res.json({subscription: null});
});

async function persistVerifiedSubscription(params: {
  ownerId: string;
  email?: string | null;
  planId: 'FREE_TRIAL' | 'MONTHLY' | 'YEARLY';
  planName: string;
  price: number;
  currency?: string;
  status: 'trial' | 'active' | 'pending_payment' | 'past_due' | 'canceled';
  hasPaidAccess?: boolean;
  nextBillingDate: string | null;
  nextBilledAt?: string | null;
  paddlePriceId?: string;
  paddleSubscriptionId?: string;
  paddleTransactionId?: string;
  paddleCustomerId?: string;
  lastEventId?: string;
  lastPaymentFailedAt?: string | null;
  canceledAt?: string | null;
  skipAuthEvent?: boolean;
}): Promise<StoredSubscriptionRecord> {
  const now = new Date().toISOString();
  const prev = syncDb.subscriptions[params.ownerId];
  const resolvedCurrency = (params.currency || prev?.currency || 'USD').toUpperCase();
  const computedPaidAccess =
    params.hasPaidAccess ??
    (params.status === 'active' &&
      (params.planId === 'MONTHLY' || params.planId === 'YEARLY'));
  const record: StoredSubscriptionRecord = {
    planId: params.planId,
    planName: params.planName,
    price: params.price,
    currency: resolvedCurrency,
    status: params.status,
    hasPaidAccess: computedPaidAccess,
    startedAt: prev?.startedAt || now,
    trialEndsAt: params.status === 'trial' ? prev?.trialEndsAt ?? null : null,
    nextBillingDate: params.nextBillingDate ?? prev?.nextBillingDate ?? null,
    nextBilledAt:
      params.nextBilledAt !== undefined ? params.nextBilledAt : prev?.nextBilledAt ?? null,
    paymentProviderConnected: true,
    paddlePriceId: params.paddlePriceId ?? prev?.paddlePriceId,
    paddleSubscriptionId: params.paddleSubscriptionId ?? prev?.paddleSubscriptionId,
    paddleTransactionId: params.paddleTransactionId ?? prev?.paddleTransactionId,
    paddleCustomerId: params.paddleCustomerId ?? prev?.paddleCustomerId,
    lastEventId: params.lastEventId ?? prev?.lastEventId,
    lastPaymentFailedAt:
      params.lastPaymentFailedAt !== undefined
        ? params.lastPaymentFailedAt
        : prev?.lastPaymentFailedAt,
    canceledAt: params.canceledAt !== undefined ? params.canceledAt : prev?.canceledAt,
    updatedAt: now,
  };
  syncDb.subscriptions[params.ownerId] = record;
  persistSyncDb();

  const sb = getServerSupabaseClient();
  if (sb) {
    const {error: subErr} = await sb.from('subscriptions').upsert(
      {
        owner_id: params.ownerId,
        email: params.email || null,
        plan_id: record.planId,
        plan_name: record.planName,
        price: record.price,
        currency: record.currency || 'USD',
        status: record.status,
        has_paid_access: Boolean(record.hasPaidAccess),
        trial_ends_at: record.trialEndsAt,
        current_period_end: record.nextBillingDate,
        next_billed_at: record.nextBilledAt ?? null,
        paddle_price_id: record.paddlePriceId || null,
        paddle_subscription_id: record.paddleSubscriptionId || null,
        paddle_transaction_id: record.paddleTransactionId || null,
        paddle_customer_id: record.paddleCustomerId || null,
        last_event_id: record.lastEventId || null,
        last_payment_failed_at: record.lastPaymentFailedAt ?? null,
        canceled_at: record.canceledAt ?? null,
        updated_at: now,
      },
      {onConflict: 'owner_id'}
    );
    if (subErr) {
      console.error('[Supabase] subscription upsert failed:', subErr.message);
    }

    if (!params.skipAuthEvent) {
      void Promise.resolve(
        sb.from('auth_events').insert({
          user_id: params.ownerId,
          email: params.email || null,
          event_type: 'plan_upgrade',
          provider: 'paddle',
          plan_id: record.planId,
          metadata: {
            paddlePriceId: record.paddlePriceId,
            paddleTransactionId: record.paddleTransactionId,
            status: record.status,
          },
        })
      ).catch(() => {});
    }
  }
  return record;
}

app.post('/api/paddle/verify-transaction', async (req: Request, res: Response) => {
  const cfg = getPaddleServerConfig();
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const transactionId = String(body.transactionId || '').trim().slice(0, 120);
  const ownerId = String(body.ownerId || '').trim().slice(0, 120);

  if (!transactionId || !/^txn_[a-z0-9]+$/i.test(transactionId)) {
    res.status(400).json({ok: false, error: 'Invalid Paddle transaction ID.'});
    return;
  }
  if (!ownerId) {
    res.status(400).json({ok: false, error: 'ownerId is required.'});
    return;
  }
  if (!cfg.apiKey) {
    res.status(503).json({
      ok: false,
      error:
        'PADDLE_API_KEY is missing in Settings → Secrets. Your payment will be confirmed automatically once configured.',
    });
    return;
  }

  try {
    const txRes = await fetch(`${cfg.apiBase}/transactions/${encodeURIComponent(transactionId)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        Accept: 'application/json',
      },
    });
    if (!txRes.ok) {
      res.status(402).json({ok: false, error: 'Paddle could not verify this transaction yet.'});
      return;
    }
    const payload = (await txRes.json()) as {
      data?: {
        id?: string;
        status?: string;
        customer_id?: string;
        subscription_id?: string;
        currency_code?: string;
        items?: Array<{price?: {id?: string}; price_id?: string}>;
        billing_period?: {ends_at?: string};
      };
    };
    const tx = payload.data;
    if (!tx || (tx.status !== 'completed' && tx.status !== 'paid')) {
      res.status(402).json({ok: false, error: 'Payment has not completed yet.'});
      return;
    }
    const firstItem = tx.items?.[0];
    const priceId = firstItem?.price?.id || firstItem?.price_id || '';
    const matchedPlan = resolvePlanFromPriceId(priceId, cfg.prices);
    if (!matchedPlan) {
      res.status(400).json({ok: false, error: 'Transaction price ID does not match a Stora plan.'});
      return;
    }

    const fallbackNext = new Date();
    if (matchedPlan.planId === 'MONTHLY') fallbackNext.setMonth(fallbackNext.getMonth() + 1);
    else fallbackNext.setFullYear(fallbackNext.getFullYear() + 1);

    const periodEnd = tx.billing_period?.ends_at || fallbackNext.toISOString();
    const record = await persistVerifiedSubscription({
      ownerId,
      planId: matchedPlan.planId,
      planName: matchedPlan.planName,
      price: matchedPlan.price,
      currency: tx.currency_code || 'USD',
      status: 'active',
      hasPaidAccess: true,
      nextBillingDate: periodEnd,
      nextBilledAt: periodEnd,
      paddlePriceId: priceId,
      paddleSubscriptionId: tx.subscription_id || undefined,
      paddleTransactionId: tx.id || transactionId,
      paddleCustomerId: tx.customer_id || undefined,
    });
    res.json({ok: true, subscription: record});
  } catch {
    res.status(502).json({ok: false, error: 'Unable to contact Paddle verification API.'});
  }
});

const paddleWebhookHandler = createPaddleWebhookHandler({
  getConfig: () => {
    const cfg = getPaddleServerConfig();
    return {
      environment: cfg.environment,
      apiKey: cfg.apiKey,
      webhookSecret: cfg.webhookSecret,
      prices: cfg.prices,
    };
  },
  resolvePlanFromPriceId,
  findOwnerByPaddleIds: async ({subscriptionId, customerId}) => {
    for (const [ownerId, sub] of Object.entries(syncDb.subscriptions)) {
      if (
        (subscriptionId && sub.paddleSubscriptionId === subscriptionId) ||
        (customerId && sub.paddleCustomerId === customerId)
      ) {
        return {
          ownerId,
          existing: {
            planId: sub.planId,
            planName: sub.planName,
            price: sub.price,
            currency: sub.currency,
            paddlePriceId: sub.paddlePriceId,
            nextBillingDate: sub.nextBillingDate,
          },
        };
      }
    }

    const sb = getServerSupabaseClient();
    if (!sb) return null;
    try {
      const filters: string[] = [];
      if (subscriptionId && /^[a-z0-9_]+$/i.test(subscriptionId)) {
        filters.push(`paddle_subscription_id.eq.${subscriptionId}`);
      }
      if (customerId && /^[a-z0-9_]+$/i.test(customerId)) {
        filters.push(`paddle_customer_id.eq.${customerId}`);
      }
      if (filters.length === 0) return null;
      const {data} = await sb
        .from('subscriptions')
        .select('owner_id, plan_id, plan_name, price, currency, paddle_price_id, current_period_end')
        .or(filters.join(','))
        .limit(1)
        .maybeSingle();
      if (!data?.owner_id) return null;
      return {
        ownerId: String(data.owner_id),
        existing: {
          planId:
            data.plan_id === 'MONTHLY' || data.plan_id === 'YEARLY'
              ? data.plan_id
              : 'FREE_TRIAL',
          planName: String(data.plan_name || 'PRO'),
          price: Number(data.price || 0),
          currency: data.currency ? String(data.currency).toUpperCase() : 'USD',
          paddlePriceId: data.paddle_price_id ? String(data.paddle_price_id) : undefined,
          nextBillingDate: data.current_period_end ? String(data.current_period_end) : null,
        },
      };
    } catch {
      return null;
    }
  },
  getSubscriptionByOwner: async (ownerId) => {
    const local = syncDb.subscriptions[ownerId];
    if (local) {
      return {
        planId: local.planId,
        planName: local.planName,
        price: local.price,
        currency: local.currency,
        paddlePriceId: local.paddlePriceId,
        nextBillingDate: local.nextBillingDate,
      };
    }
    const sb = getServerSupabaseClient();
    if (!sb) return null;
    try {
      const {data} = await sb
        .from('subscriptions')
        .select('plan_id, plan_name, price, currency, paddle_price_id, current_period_end')
        .eq('owner_id', ownerId)
        .maybeSingle();
      if (!data) return null;
      return {
        planId:
          data.plan_id === 'MONTHLY' || data.plan_id === 'YEARLY'
            ? data.plan_id
            : 'FREE_TRIAL',
        planName: String(data.plan_name || 'PRO'),
        price: Number(data.price || 0),
        currency: data.currency ? String(data.currency).toUpperCase() : 'USD',
        paddlePriceId: data.paddle_price_id ? String(data.paddle_price_id) : undefined,
        nextBillingDate: data.current_period_end ? String(data.current_period_end) : null,
      };
    } catch {
      return null;
    }
  },
  hasProcessedEvent: async (eventId) => {
    if (syncDb.processedWebhookIds.includes(eventId)) return true;
    const sb = getServerSupabaseClient();
    if (!sb) return false;
    try {
      const {data} = await sb
        .from('billing_events')
        .select('event_id')
        .eq('event_id', eventId)
        .maybeSingle();
      return Boolean(data?.event_id);
    } catch {
      return false;
    }
  },
  upsertSubscription: async (input: SubscriptionMutationInput) => {
    await persistVerifiedSubscription({
      ...input,
      skipAuthEvent: true,
    });
  },
  recordBillingEvent: async (input) => {
    if (!syncDb.processedWebhookIds.includes(input.eventId)) {
      syncDb.processedWebhookIds = [...syncDb.processedWebhookIds.slice(-999), input.eventId];
      persistSyncDb();
    }
    const sb = getServerSupabaseClient();
    if (!sb) return;
    const {error} = await sb.from('billing_events').upsert(
      {
        event_id: input.eventId,
        event_type: input.eventType,
        owner_id: input.ownerId,
        plan_id: input.planId,
        status: input.status,
        paddle_customer_id: input.paddleCustomerId,
        paddle_price_id: input.paddlePriceId,
        paddle_subscription_id: input.paddleSubscriptionId,
        paddle_transaction_id: input.paddleTransactionId,
        amount: input.amount,
        currency: input.currency,
        occurred_at: input.occurredAt,
        error_message: input.errorMessage ?? null,
        payload: input.payload,
      },
      {onConflict: 'event_id'}
    );
    if (error) {
      console.error('[Supabase] billing_events upsert failed:', error.message);
    }
  },
  recordAuthBillingEvent: async ({ownerId, eventType, planId, metadata}) => {
    const sb = getServerSupabaseClient();
    if (!sb) return;
    void Promise.resolve(
      sb.from('auth_events').insert({
        user_id: ownerId,
        event_type: eventType,
        provider: 'paddle',
        plan_id: planId,
        metadata,
      })
    ).catch(() => {});
  },
});

app.post('/api/webhooks/paddle', paddleWebhookHandler);
app.post('/api/paddle/webhook', paddleWebhookHandler);

app.delete('/api/stores/:username/push-subscriptions', (req: Request, res: Response) => {
  const slug = sanitizeSlug(req.params.username);
  if (!slug) {
    res.status(400).json({error: 'Invalid store username.'});
    return;
  }
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
  const list = syncDb.pushSubscriptions[slug] ?? [];
  syncDb.pushSubscriptions[slug] = endpoint
    ? list.filter((item) => item.endpoint !== endpoint)
    : [];
  persistSyncDb();
  res.json({ok: true});
});

// List tracked buyer carts for seller
app.get('/api/stores/:username/carts', (req: Request, res: Response) => {
  const slug = sanitizeSlug(req.params.username);
  if (!slug) {
    res.status(400).json({error: 'Invalid store username.'});
    return;
  }
  const carts = [...(syncDb.carts[slug] ?? [])].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
  res.json({carts});
});

// Buyer cart update (add/qty/remove/clear/send order) -> persists & notifies seller in real time via SSE
app.post('/api/stores/:username/carts', (req: Request, res: Response) => {
  const slug = sanitizeSlug(req.params.username);
  if (!slug) {
    res.status(400).json({error: 'Invalid store username.'});
    return;
  }
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const cartId = String(body.id || '').trim().slice(0, 80);
  if (!cartId) {
    res.status(400).json({error: 'Cart ID is required.'});
    return;
  }

  const list = syncDb.carts[slug] ?? [];
  const prev = list.find((c) => c.id === cartId);
  const items = sanitizeCartItems(body.items);
  const totalQuantity = items.reduce((sum, i) => sum + i.quantity, 0);
  const subtotal = Number(items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0).toFixed(2));
  const now = new Date().toISOString();

  const allowedStatuses = new Set(['active', 'sent', 'completed', 'cleared', 'cancelled']);
  const requestedStatus = typeof body.status === 'string' && allowedStatuses.has(body.status)
    ? (body.status as StoredTrackedCart['status'])
    : undefined;
  const status: StoredTrackedCart['status'] =
    requestedStatus ??
    (items.length === 0 ? 'cleared' : (prev?.status === 'sent' ? 'active' : (prev?.status ?? 'active')));

  const customerName =
    typeof body.customerName === 'string' ? body.customerName.trim().slice(0, 120) : (prev?.customerName ?? '');
  const customerPhone =
    typeof body.customerPhone === 'string' ? body.customerPhone.trim().slice(0, 40) : (prev?.customerPhone ?? '');
  const customerAddress =
    typeof body.customerAddress === 'string'
      ? body.customerAddress.trim().slice(0, 260)
      : (prev?.customerAddress ?? '');

  // Safe proxy geo headers (only used if the customer has not provided a city/location)
  const proxyCity = String(req.headers['cf-ipcity'] || req.headers['x-appengine-city'] || '').trim().slice(0, 60);
  const proxyRegion = String(req.headers['x-appengine-region'] || req.headers['cf-region'] || '').trim().slice(0, 60);
  const proxyCountry = String(req.headers['cf-ipcountry'] || req.headers['x-appengine-country'] || '').trim().slice(0, 40);
  const proxyLocation = [proxyCity, proxyRegion, proxyCountry && proxyCountry !== 'XX' && proxyCountry !== 'ZZ' ? proxyCountry : '']
    .filter(Boolean)
    .join(', ');
  const bodyLocation =
    typeof body.buyerLocation === 'string' ? body.buyerLocation.trim().slice(0, 120) : '';
  const buyerLocation = bodyLocation || prev?.buyerLocation || proxyLocation || '';

  const buyerDevice =
    typeof body.buyerDevice === 'string' && body.buyerDevice.trim()
      ? body.buyerDevice.trim().slice(0, 80)
      : (prev?.buyerDevice ?? '');
  const buyerSource =
    typeof body.buyerSource === 'string' && body.buyerSource.trim()
      ? body.buyerSource.trim().slice(0, 80)
      : (prev?.buyerSource ?? '');

  const buyerLabel =
    customerName ||
    (typeof body.buyerLabel === 'string' && body.buyerLabel.trim()
      ? body.buyerLabel.trim().slice(0, 80)
      : (prev?.buyerLabel || `Visitor #${list.length + 101}`));

  const platform =
    body.platform === 'whatsapp' || body.platform === 'instagram' || body.platform === 'messenger'
      ? body.platform
      : prev?.platform;

  const lastAction = String(body.lastAction || 'Updated cart').slice(0, 180);
  const prevLog = Array.isArray(prev?.activityLog) ? prev!.activityLog : [];
  const activityLog =
    prevLog[0]?.action === lastAction
      ? prevLog
      : [{action: lastAction, at: now}, ...prevLog].slice(0, 12);

  const cart: StoredTrackedCart = {
    id: cartId,
    storeUsername: slug,
    orderNumber:
      typeof body.orderNumber === 'string' && body.orderNumber.trim()
        ? body.orderNumber.trim().slice(0, 32)
        : prev?.orderNumber,
    buyerLabel,
    items,
    subtotal,
    totalQuantity,
    currency: String(body.currency || prev?.currency || 'USD').slice(0, 10),
    customerName,
    customerPhone,
    customerAddress,
    buyerLocation,
    buyerDevice,
    buyerSource,
    note: typeof body.note === 'string' ? body.note.trim().slice(0, 400) : (prev?.note ?? ''),
    platform,
    status,
    lastAction,
    activityLog,
    unread: body.unread === false ? false : true,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };

  syncDb.carts[slug] = [cart, ...list.filter((c) => c.id !== cartId)].slice(0, 200);
  persistSyncDb();
  broadcastStoreEvent(slug, {type: 'cart_updated', cart});

  if (cart.status === 'sent' || (cart.items.length > 0 && cart.unread)) {
    const alertTitle =
      cart.status === 'sent' ? 'New Cart Order Sent — Stora' : 'Customer Updated Cart — Stora';
    const alertBody =
      cart.status === 'sent'
        ? `${cart.buyerLabel} sent a cart order (${cart.totalQuantity} ${cart.totalQuantity === 1 ? 'item' : 'items'}).`
        : `${cart.buyerLabel}: ${cart.lastAction}`;
    broadcastStoreEvent(slug, {
      type: 'cart_alert',
      title: alertTitle,
      body: alertBody,
      cart,
    });

    // Free standards-based Web Push for background cart alerts (auto-prunes expired endpoints)
    const subs = syncDb.pushSubscriptions[slug] ?? [];
    if (subs.length > 0) {
      void dispatchWebPushNotifications(
        subs,
        {
          title: alertTitle,
          body: alertBody,
          tag: `stora-cart-${cart.id}`,
          url: '/',
        },
        (expiredEndpoint) => {
          syncDb.pushSubscriptions[slug] = (syncDb.pushSubscriptions[slug] ?? []).filter(
            (item) => item.endpoint !== expiredEndpoint
          );
          persistSyncDb();
        }
      );
    }
  }

  res.json({ok: true, cart});
});

// Seller updates status or marks individual cart read
app.patch('/api/stores/:username/carts/:cartId', (req: Request, res: Response) => {
  const slug = sanitizeSlug(req.params.username);
  const cartId = String(req.params.cartId || '').trim();
  const list = syncDb.carts[slug] ?? [];
  const target = list.find((c) => c.id === cartId);
  if (!target) {
    res.status(404).json({error: 'Cart not found.'});
    return;
  }
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const allowedStatuses = new Set(['active', 'sent', 'completed', 'cleared', 'cancelled']);
  const updated: StoredTrackedCart = {
    ...target,
    status:
      typeof body.status === 'string' && allowedStatuses.has(body.status)
        ? (body.status as StoredTrackedCart['status'])
        : target.status,
    unread: typeof body.unread === 'boolean' ? body.unread : target.unread,
  };
  syncDb.carts[slug] = list.map((c) => (c.id === cartId ? updated : c));
  persistSyncDb();
  res.json({ok: true, cart: updated});
});

app.post('/api/stores/:username/carts/mark-read', (req: Request, res: Response) => {
  const slug = sanitizeSlug(req.params.username);
  const list = syncDb.carts[slug] ?? [];
  syncDb.carts[slug] = list.map((c) => (c.unread ? {...c, unread: false} : c));
  persistSyncDb();
  res.json({ok: true});
});

// Real-time Server-Sent Events stream for instant seller cart alerts
app.get('/api/stores/:username/events', (req: Request, res: Response) => {
  const slug = sanitizeSlug(req.params.username);
  if (!slug) {
    res.status(400).end();
    return;
  }
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({type: 'connected', store: slug})}\n\n`);

  let subs = sseSubscribers.get(slug);
  if (!subs) {
    subs = new Set();
    sseSubscribers.set(slug, subs);
  }
  subs.add(res);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    subs?.delete(res);
  });
});

interface SemanticProductInput {
  id: string;
  name: string;
  description?: string;
  category?: string;
  price?: number;
}

// Semantic & multimodal search powered by gemini-embedding-2
app.post('/api/search/semantic', async (req: Request, res: Response) => {
  const {query, products} = req.body as {
    query?: string;
    products?: SemanticProductInput[];
  };

  const trimmedQuery = typeof query === 'string' ? query.trim() : '';
  if (!trimmedQuery) {
    res.status(400).json({error: 'Search query is required.'});
    return;
  }
  if (!Array.isArray(products) || products.length === 0) {
    res.json({results: [], model: 'gemini-embedding-2'});
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    // Free built-in local keyword relevance ranking when optional GEMINI_API_KEY is unset
    res.json({
      results: scoreProductsLocally(trimmedQuery, products.slice(0, 60)),
      model: 'local-keyword',
    });
    return;
  }

  try {
    const safeProducts = products.slice(0, 60);
    const productTexts = safeProducts.map((p) => {
      const text = [p.name, p.category, p.description]
        .filter(Boolean)
        .join(' — ')
        .slice(0, 600);
      return {id: p.id, text};
    });

    const missingIndices: number[] = [];
    const missingTexts: string[] = [];

    productTexts.forEach((item, idx) => {
      const key = `${item.id}:${item.text}`;
      if (!embeddingCache.has(key)) {
        missingIndices.push(idx);
        missingTexts.push(item.text);
      }
    });

    // Fetch query embedding + only uncached product embeddings
    const contentsToEmbed = [trimmedQuery, ...missingTexts];
    const embedResponse = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: contentsToEmbed,
    });

    const embeddings = embedResponse.embeddings ?? [];
    const queryVector = embeddings[0]?.values ?? [];
    if (!queryVector.length) {
      res.status(502).json({error: 'Failed to compute search embedding.'});
      return;
    }

    missingIndices.forEach((productIdx, offset) => {
      const vec = embeddings[offset + 1]?.values;
      if (vec && vec.length) {
        const item = productTexts[productIdx];
        const cacheKey = `${item.id}:${item.text}`;
        if (embeddingCache.size > 500) {
          const firstKey = embeddingCache.keys().next().value;
          if (firstKey) embeddingCache.delete(firstKey);
        }
        embeddingCache.set(cacheKey, vec);
      }
    });

    const results = productTexts
      .map((item) => {
        const cacheKey = `${item.id}:${item.text}`;
        const vec = embeddingCache.get(cacheKey);
        const score = vec ? cosineSimilarity(queryVector, vec) : 0;
        return {id: item.id, score: Number(score.toFixed(4))};
      })
      .sort((a, b) => b.score - a.score);

    res.json({
      results,
      model: 'gemini-embedding-2',
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Semantic search request failed.';
    res.status(500).json({error: message});
  }
});

// Market price & trend lookup powered by Google Search grounding (gemini-helium)
app.post('/api/insights/search', async (req: Request, res: Response) => {
  const {productName, category, currency} = req.body as {
    productName?: string;
    category?: string;
    currency?: string;
  };

  const name = typeof productName === 'string' ? productName.trim() : '';
  if (!name) {
    res.status(400).json({error: 'Please enter a product name to research.'});
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'Market search is not configured yet.',
    });
    return;
  }

  try {
    const currencyCode =
      typeof currency === 'string' && currency.trim() ? currency.trim() : 'USD';
    const prompt = [
      `Give a concise market snapshot for a small social media seller pricing "${name}"`,
      category ? `in the "${category.trim()}" category.` : '.',
      `Include typical online retail price range in ${currencyCode}, 2-3 short selling tips for DM/WhatsApp buyers, and one brief note on current demand.`,
      'Keep the total response under 130 words using short plain bullet points.',
    ].join(' ');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      tools: [{type: 'google_search'}],
      store: false,
    });

    const summary = interaction.output_text?.trim() ?? '';
    const sources: Array<{url: string; title?: string}> = [];
    const seenUrls = new Set<string>();

    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (
                ann.type === 'url_citation' &&
                ann.url &&
                !seenUrls.has(ann.url)
              ) {
                seenUrls.add(ann.url);
                sources.push({url: ann.url, title: ann.title});
              }
            }
          }
        }
      }
    }

    res.json({summary, sources, model: 'gemini-helium'});
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Market search request failed.';
    res.status(500).json({error: message});
  }
});

async function startServer() {
  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const indexPath = path.join(distPath, 'index.html');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath, {index: false}));
      app.use((req: Request, res: Response) => {
        if (!fs.existsSync(indexPath)) {
          res.status(404).end();
          return;
        }
        // Inject dynamic store title & OpenGraph tags for shared store links and custom domains
        const hostRaw = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0];
        const reqHost = normalizeDomain(hostRaw);
        let matchedSnap: StoredPublicSnapshot | undefined;

        const cleanPath = (req.path || '').replace(/\/+$/, '');
        const matchSlug = cleanPath.match(/^\/(?:(?:store|s)\/)?([a-z0-9_-]{2,32})$/i);
        if (matchSlug?.[1]) {
          const slug = sanitizeSlug(matchSlug[1]);
          if (slug && syncDb.stores[slug]) matchedSnap = syncDb.stores[slug];
        }
        if (!matchedSnap && reqHost && reqHost !== 'localhost' && !/^\d{1,3}(\.\d{1,3}){3}$/.test(reqHost)) {
          const found = Object.values(syncDb.stores).find(
            (snap) => normalizeDomain(String(snap.store.customDomain || '')) === reqHost
          );
          if (found) matchedSnap = found;
        }

        if (matchedSnap) {
          try {
            let html = fs.readFileSync(indexPath, 'utf-8');
            const sName = escapeHtmlAttr(String(matchedSnap.store.name || matchedSnap.store.username || 'Store'));
            const sDesc = escapeHtmlAttr(
              String(matchedSnap.store.description || `Browse products from ${sName} and order directly via DM.`)
            );
            html = html
              .replace(/<title>[\s\S]*?<\/title>/i, `<title>${sName} — Online Store</title>`)
              .replace(
                /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
                `<meta name="description" content="${sDesc}" />`
              )
              .replace(
                /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
                `<meta property="og:title" content="${sName}" />`
              )
              .replace(
                /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
                `<meta property="og:description" content="${sDesc}" />`
              );
            res.type('html').send(html);
            return;
          } catch {
            // Fall back to static index.html
          }
        }
        res.sendFile(indexPath);
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Stora server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Stora server:', err);
  process.exit(1);
});
