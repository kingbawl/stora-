import {
  type AnalyticsEvent,
  type CartSessionStatus,
  CURRENCY_OPTIONS,
  type CartItem,
  type MediaItem,
  type MessagingPlatform,
  type PlanId,
  type Product,
  type StoreProfile,
  type SubscriptionState,
  type TrackedCart,
  PLAN_DEFINITIONS,
} from '../types';

export interface DmChannelMeta {
  id: MessagingPlatform;
  label: string;
  shortLabel: string;
  placeholder: string;
  helper: string;
  actionLabel: string;
  orderButtonLabel: string;
  brandColor: string;
}

export const DM_CHANNEL_OPTIONS: DmChannelMeta[] = [
  {
    id: 'whatsapp',
    label: 'WhatsApp Link',
    shortLabel: 'WhatsApp',
    placeholder: 'https://wa.me/15550192834',
    helper: 'Paste your WhatsApp link (e.g. https://wa.me/15550192834) or phone number with country code.',
    actionLabel: 'Message on WhatsApp',
    orderButtonLabel: 'Send Order on WhatsApp',
    brandColor: '#25D366',
  },
  {
    id: 'instagram',
    label: 'Instagram DM Link',
    shortLabel: 'Instagram DM',
    placeholder: 'https://ig.me/m/yourstore',
    helper: 'Paste your Instagram DM link (e.g. https://ig.me/m/yourstore or https://instagram.com/yourstore).',
    actionLabel: 'Message on Instagram',
    orderButtonLabel: 'Send Order via Instagram DM',
    brandColor: '#E1306C',
  },
  {
    id: 'messenger',
    label: 'Facebook DM Link',
    shortLabel: 'Facebook DM',
    placeholder: 'https://m.me/yourstorepage',
    helper: 'Paste your Facebook DM link (e.g. https://m.me/yourstorepage or https://facebook.com/yourstorepage).',
    actionLabel: 'Message on Facebook',
    orderButtonLabel: 'Send Order via Facebook DM',
    brandColor: '#0084FF',
  },
];

export function getDmChannelMeta(platform: MessagingPlatform): DmChannelMeta {
  return DM_CHANNEL_OPTIONS.find((opt) => opt.id === platform) ?? DM_CHANNEL_OPTIONS[0];
}

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function extractWhatsAppPhoneFromValue(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase();
      if (host === 'wa.me' || host === 'www.wa.me') {
        const pathDigits = parsed.pathname.replace(/[^0-9]/g, '');
        if (pathDigits) return pathDigits;
      }
      if (host.includes('whatsapp.com')) {
        const phoneParam = parsed.searchParams.get('phone');
        if (phoneParam) return sanitizePhoneForWhatsApp(phoneParam);
      }
      return '';
    } catch {
      return '';
    }
  }
  return sanitizePhoneForWhatsApp(trimmed);
}

export function normalizeDmLink(platform: MessagingPlatform, raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';

  // Allow WhatsApp phone numbers (e.g. +15550192834) to normalize cleanly to https://wa.me/15550192834
  if (platform === 'whatsapp' && !/^https?:\/\//i.test(trimmed) && !/[a-z]/i.test(trimmed)) {
    const digits = sanitizePhoneForWhatsApp(trimmed);
    return digits.length >= 6 ? `https://wa.me/${digits}` : trimmed;
  }

  // Add https:// if user pasted a domain-based link without protocol (e.g. wa.me/..., ig.me/m/..., m.me/...)
  if (
    !/^https?:\/\//i.test(trimmed) &&
    /^(www\.)?(wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com|ig\.me|instagram\.com|m\.me|fb\.me|facebook\.com)\//i.test(
      trimmed
    )
  ) {
    return `https://${trimmed}`;
  }

  return trimmed;
}

export function validateDmLink(platform: MessagingPlatform, raw: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    const meta = getDmChannelMeta(platform);
    return `Please enter your ${meta.label}.`;
  }

  const normalized = normalizeDmLink(platform, trimmed);
  if (!isSafeHttpUrl(normalized)) {
    if (platform === 'whatsapp') {
      return 'Enter a valid WhatsApp link (e.g. https://wa.me/15550192834) or phone number with country code.';
    }
    if (platform === 'instagram') {
      return 'Enter a valid Instagram DM link (e.g. https://ig.me/m/yourstore).';
    }
    return 'Enter a valid Facebook DM link (e.g. https://m.me/yourstorepage).';
  }

  try {
    const host = new URL(normalized).hostname.toLowerCase();
    if (platform === 'whatsapp') {
      const valid =
        host === 'wa.me' ||
        host === 'www.wa.me' ||
        host.endsWith('whatsapp.com') ||
        host === 'whatsapp.me';
      if (!valid) {
        return 'Please enter a WhatsApp link starting with https://wa.me/ or https://api.whatsapp.com/.';
      }
    } else if (platform === 'instagram') {
      const valid =
        host === 'ig.me' ||
        host === 'www.ig.me' ||
        host === 'instagram.com' ||
        host.endsWith('.instagram.com');
      if (!valid) {
        return 'Please enter an Instagram DM link (e.g. https://ig.me/m/yourstore or https://instagram.com/yourstore).';
      }
    } else if (platform === 'messenger') {
      const valid =
        host === 'm.me' ||
        host === 'www.m.me' ||
        host === 'fb.me' ||
        host === 'facebook.com' ||
        host.endsWith('.facebook.com') ||
        host === 'messenger.com' ||
        host.endsWith('.messenger.com');
      if (!valid) {
        return 'Please enter a Facebook DM link (e.g. https://m.me/yourstorepage or https://facebook.com/yourstorepage).';
      }
    }
  } catch {
    return 'Please enter a valid DM link URL.';
  }

  return null;
}

export function getActiveDmChannel(
  store: Pick<StoreProfile, 'defaultPlatform' | 'whatsapp' | 'instagram' | 'messenger'>
): {platform: MessagingPlatform; link: string} | null {
  const candidates: Array<{platform: MessagingPlatform; value: string}> = [
    {platform: 'whatsapp', value: (store.whatsapp || '').trim()},
    {platform: 'instagram', value: (store.instagram || '').trim()},
    {platform: 'messenger', value: (store.messenger || '').trim()},
  ];

  const preferred = candidates.find((c) => c.platform === store.defaultPlatform && c.value);
  if (preferred) {
    return {platform: preferred.platform, link: preferred.value};
  }
  const fallback = candidates.find((c) => Boolean(c.value));
  return fallback ? {platform: fallback.platform, link: fallback.value} : null;
}

export function buildSingleChannelStorePatch(
  platform: MessagingPlatform,
  rawLink: string
): Pick<StoreProfile, 'defaultPlatform' | 'whatsapp' | 'instagram' | 'messenger'> {
  const normalized = normalizeDmLink(platform, rawLink);
  return {
    defaultPlatform: platform,
    whatsapp: platform === 'whatsapp' ? normalized : '',
    instagram: platform === 'instagram' ? normalized : '',
    messenger: platform === 'messenger' ? normalized : '',
  };
}

export function getCurrencySymbol(currencyCode: string = 'USD'): string {
  const found = CURRENCY_OPTIONS.find((c) => c.code === currencyCode);
  return found ? found.symbol : '$';
}

export function formatCurrency(
  amount: number | null | undefined,
  currencyCode: string = 'USD'
): string {
  const val = Number(amount || 0);
  const symbol = getCurrencySymbol(currencyCode);
  const hasDecimals = Math.abs(val % 1) > 0.001;
  const formatted = val.toLocaleString('en-US', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  });
  return `${symbol}${formatted}`;
}

export function sanitizeUsername(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, 32);
}

export function sanitizePhoneForWhatsApp(phone: string): string {
  return (phone || '').replace(/[^0-9]/g, '');
}

const RESERVED_ROUTE_SLUGS = new Set([
  'api',
  'src',
  'assets',
  'store',
  's',
  'pricing',
  'auth',
  'login',
  'signup',
  'onboarding',
  'dashboard',
  'settings',
  'billing',
  'orders',
  'carts',
  'favicon.ico',
  'manifest.webmanifest',
  'sw.js',
  'robots.txt',
  'sitemap.xml',
]);

export function normalizeCustomDomain(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .split(/[/?#]/)[0]
    .replace(/:\d+$/, '')
    .replace(/\.+$/, '');
}

export function validateCustomDomain(raw: string): string | null {
  const cleaned = normalizeCustomDomain(raw);
  if (!cleaned) return null;
  if (
    cleaned === 'localhost' ||
    cleaned.endsWith('.local') ||
    cleaned.endsWith('.internal') ||
    cleaned.endsWith('.test') ||
    cleaned.endsWith('.invalid')
  ) {
    return 'Please enter a public domain name (for example, mybrand.store or shop.mybrand.com).';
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

export function isRootDomain(hostname: string): boolean {
  const cleaned = normalizeCustomDomain(hostname);
  return cleaned.split('.').length === 2;
}

export function getConfiguredStoreDomainSuffix(): string {
  return '';
}

export function buildStoreShareUrl(
  username: string,
  origin: string = 'https://stora.app',
  options?: {
    customDomain?: string;
    customDomainStatus?: string;
    storeDomainSuffix?: string;
  }
): string {
  const cleanDomain = normalizeCustomDomain(options?.customDomain || '');
  if (
    cleanDomain &&
    options?.customDomainStatus === 'verified' &&
    validateCustomDomain(cleanDomain) === null
  ) {
    return `https://${cleanDomain}`;
  }
  const cleanUser = sanitizeUsername(username);
  const cleanSuffix = normalizeCustomDomain(
    options?.storeDomainSuffix ?? getConfiguredStoreDomainSuffix()
  );
  if (cleanUser && cleanSuffix && validateCustomDomain(`${cleanUser}.${cleanSuffix}`) === null) {
    return `https://${cleanUser}.${cleanSuffix}`;
  }
  const cleanOrigin = origin.replace(/\/$/, '');
  if (!cleanUser) return cleanOrigin;
  return `${cleanOrigin}/${encodeURIComponent(cleanUser)}`;
}

export function extractStoreSlugFromLocation(
  pathname: string,
  search: string
): {storeSlug: string | null; productId: string | null} {
  const params = new URLSearchParams(search || '');
  const productId = params.get('product');
  const rawPath = (pathname || '').replace(/\/+$/, '');

  const legacyStoreMatch = rawPath.match(/^\/(?:store|s)\/([^/?#]+)$/i);
  if (legacyStoreMatch && legacyStoreMatch[1]) {
    try {
      return {storeSlug: decodeURIComponent(legacyStoreMatch[1]), productId};
    } catch {
      return {storeSlug: legacyStoreMatch[1], productId};
    }
  }

  const shortMatch = rawPath.match(/^\/([^/?#]+)$/);
  if (shortMatch && shortMatch[1]) {
    let decoded = shortMatch[1];
    try {
      decoded = decodeURIComponent(shortMatch[1]);
    } catch {
      // Keep raw segment if decoding fails
    }
    const lower = decoded.toLowerCase();
    if (!RESERVED_ROUTE_SLUGS.has(lower) && !lower.includes('.')) {
      const cleaned = sanitizeUsername(lower);
      if (cleaned.length >= 2) {
        return {storeSlug: cleaned, productId};
      }
    }
  }

  return {storeSlug: params.get('store'), productId};
}

export function buildWhatsAppProductUrl(params: {
  phone: string;
  product: Product;
  storeUsername: string;
  currency?: string;
  origin?: string;
  quantity?: number;
}): string {
  const rawTarget = (params.phone || '').trim();
  const qty = Math.max(1, Math.floor(params.quantity || 1));
  const currency = params.currency || 'USD';
  const unitPrice = params.product.salePrice ?? params.product.price;
  const total = unitPrice * qty;
  const storeUrl = buildStoreShareUrl(params.storeUsername, params.origin);
  const separator = storeUrl.includes('?') ? '&' : '?';
  const productUrl = `${storeUrl}${separator}product=${encodeURIComponent(params.product.id)}`;

  const priceLine =
    params.product.salePrice !== null && params.product.salePrice !== undefined
      ? `${formatCurrency(unitPrice, currency)} (Sale, reg. ${formatCurrency(params.product.price, currency)})`
      : formatCurrency(unitPrice, currency);

  const lines = [
    "Hello! I'm interested in ordering:",
    '',
    `Product: ${params.product.name}`,
    `Quantity: ${qty}`,
    `Unit price: ${priceLine}`,
    ...(qty > 1 ? [`Total: ${formatCurrency(total, currency)}`] : []),
    `Link: ${productUrl}`,
    '',
    'Is this available?',
  ];

  const normalized = normalizeDmLink('whatsapp', rawTarget);
  const encodedText = encodeURIComponent(lines.join('\n'));
  if (isSafeHttpUrl(normalized)) {
    try {
      const parsed = new URL(normalized);
      parsed.searchParams.delete('text');
      const base = parsed.toString();
      const sep = base.includes('?') ? '&' : '?';
      return `${base}${sep}text=${encodedText}`;
    } catch {
      // Fallback below
    }
  }
  const cleanPhone = extractWhatsAppPhoneFromValue(rawTarget);
  const base = cleanPhone ? `https://wa.me/${cleanPhone}` : 'https://wa.me/';
  return `${base}?text=${encodedText}`;
}

export function buildWhatsAppCartOrderMessage(params: {
  storeName: string;
  storeUsername: string;
  orderNumber: string;
  items: CartItem[];
  currency: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  note?: string;
  origin?: string;
}): string {
  const {subtotal} = calculateCartTotals(params.items);
  const storeUrl = buildStoreShareUrl(params.storeUsername, params.origin);
  const lines: string[] = [
    `New Order — ${params.storeName} (${params.orderNumber})`,
    '',
    'Items:',
    ...params.items.map(
      (item, idx) =>
        `${idx + 1}. ${item.name} × ${item.quantity} — ${formatCurrency(item.unitPrice * item.quantity, params.currency)}`
    ),
    '',
    `Subtotal: ${formatCurrency(subtotal, params.currency)}`,
  ];

  if (params.customerName?.trim()) {
    lines.push('', `Name: ${params.customerName.trim()}`);
  }
  if (params.customerPhone?.trim()) {
    lines.push(`Phone: ${params.customerPhone.trim()}`);
  }
  if (params.customerAddress?.trim()) {
    lines.push(`Delivery: ${params.customerAddress.trim()}`);
  }
  if (params.note?.trim()) {
    lines.push(`Note: ${params.note.trim()}`);
  }

  lines.push('', `Catalog: ${storeUrl}`);
  return lines.join('\n');
}

export function buildWhatsAppCartOrderUrl(params: {
  phone: string;
  storeName: string;
  storeUsername: string;
  orderNumber: string;
  items: CartItem[];
  currency: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  note?: string;
  origin?: string;
}): string {
  const message = buildWhatsAppCartOrderMessage(params);
  const encodedText = encodeURIComponent(message);
  const normalized = normalizeDmLink('whatsapp', params.phone);
  if (isSafeHttpUrl(normalized)) {
    try {
      const parsed = new URL(normalized);
      parsed.searchParams.delete('text');
      const base = parsed.toString();
      const sep = base.includes('?') ? '&' : '?';
      return `${base}${sep}text=${encodedText}`;
    } catch {
      // Fallback below
    }
  }
  const cleanPhone = extractWhatsAppPhoneFromValue(params.phone);
  const base = cleanPhone ? `https://wa.me/${cleanPhone}` : 'https://wa.me/';
  return `${base}?text=${encodedText}`;
}

export function calculateCartTotals(items: CartItem[]): {
  totalQuantity: number;
  subtotal: number;
} {
  let totalQuantity = 0;
  let subtotal = 0;
  for (const item of items) {
    const qty = Math.max(0, Math.floor(item.quantity));
    totalQuantity += qty;
    subtotal += item.unitPrice * qty;
  }
  return {
    totalQuantity,
    subtotal: Number(subtotal.toFixed(2)),
  };
}

export function computeChatClickRate(
  chatClicks: number,
  storeVisits: number
): string {
  if (!storeVisits || storeVisits <= 0) return '0.0';
  return ((chatClicks / storeVisits) * 100).toFixed(1);
}

export interface AnalyticsSummary {
  storeVisits: number;
  productViews: number;
  cartAdds: number;
  chatClicks: number;
  ordersSent: number;
  whatsappClicks: number;
  instagramClicks: number;
  messengerClicks: number;
}

export function summarizeAnalytics(events: AnalyticsEvent[]): AnalyticsSummary {
  const summary: AnalyticsSummary = {
    storeVisits: 0,
    productViews: 0,
    cartAdds: 0,
    chatClicks: 0,
    ordersSent: 0,
    whatsappClicks: 0,
    instagramClicks: 0,
    messengerClicks: 0,
  };
  for (const evt of events) {
    if (evt.type === 'store_visit') summary.storeVisits += 1;
    else if (evt.type === 'product_view') summary.productViews += 1;
    else if (evt.type === 'cart_add') summary.cartAdds += 1;
    else if (evt.type === 'order_sent') {
      summary.ordersSent += 1;
      if (evt.platform === 'whatsapp') summary.whatsappClicks += 1;
      else if (evt.platform === 'instagram') summary.instagramClicks += 1;
      else if (evt.platform === 'messenger') summary.messengerClicks += 1;
    } else if (evt.type === 'chat_click') {
      summary.chatClicks += 1;
      if (evt.platform === 'whatsapp') summary.whatsappClicks += 1;
      else if (evt.platform === 'instagram') summary.instagramClicks += 1;
      else if (evt.platform === 'messenger') summary.messengerClicks += 1;
    }
  }
  return summary;
}

export interface DailyActivityPoint {
  day: string;
  dateKey: string;
  visits: number;
  views: number;
  clicks: number;
}

export function aggregateDailyAnalytics(
  events: AnalyticsEvent[],
  days: number = 7,
  referenceDate: Date = new Date()
): DailyActivityPoint[] {
  const buckets = new Map<string, DailyActivityPoint>();
  const orderedKeys: string[] = [];

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(referenceDate);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', {weekday: 'short'});
    buckets.set(key, {day: label, dateKey: key, visits: 0, views: 0, clicks: 0});
    orderedKeys.push(key);
  }

  for (const evt of events) {
    const key = evt.timestamp.slice(0, 10);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    if (evt.type === 'store_visit') bucket.visits += 1;
    else if (evt.type === 'product_view') bucket.views += 1;
    else if (evt.type === 'chat_click' || evt.type === 'order_sent') {
      bucket.clicks += 1;
    }
  }

  return orderedKeys.map((k) => buckets.get(k)!);
}

export function getPlatformBreakdown(
  summary: AnalyticsSummary
): Array<{name: string; value: number; color: string}> {
  const list: Array<{name: string; value: number; color: string}> = [
    {name: 'WhatsApp', value: summary.whatsappClicks, color: '#25D366'},
    {name: 'Instagram DM', value: summary.instagramClicks, color: '#E1306C'},
    {name: 'Facebook DM', value: summary.messengerClicks, color: '#0084FF'},
  ];
  return list.filter((entry) => entry.value > 0);
}

export function generateOrderNumber(existingCount: number): string {
  const num = existingCount + 101;
  return `ORD-${num}`;
}

export function createSubscriptionForPlan(
  planId: PlanId,
  now: Date = new Date()
): SubscriptionState {
  const def = PLAN_DEFINITIONS.find((p) => p.id === planId) ?? PLAN_DEFINITIONS[0];
  const startedAt = now.toISOString();

  if (planId === 'FREE_TRIAL') {
    const ends = new Date(now);
    ends.setDate(ends.getDate() + 3);
    return {
      planId: 'FREE_TRIAL',
      planName: def.name,
      price: 0,
      status: 'trial',
      startedAt,
      trialEndsAt: ends.toISOString(),
      nextBillingDate: null,
      paymentProviderConnected: false,
    };
  }

  const nextBill = new Date(now);
  if (planId === 'MONTHLY') {
    nextBill.setMonth(nextBill.getMonth() + 1);
  } else {
    nextBill.setFullYear(nextBill.getFullYear() + 1);
  }

  return {
    planId,
    planName: def.name,
    price: def.price,
    status: 'pending_payment',
    startedAt,
    trialEndsAt: null,
    nextBillingDate: nextBill.toISOString(),
    paymentProviderConnected: false,
    ...(def.paddlePriceId ? {paddlePriceId: def.paddlePriceId} : {}),
  };
}

export function getRemainingTrialDays(trialEndsAt: string | null): number {
  if (!trialEndsAt) return 0;
  const diffMs = new Date(trialEndsAt).getTime() - Date.now();
  if (diffMs <= 0) return 0;
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

export function validateAuthCredentials(params: {
  mode: 'login' | 'signup';
  fullName?: string;
  email: string;
  password: string;
}): string | null {
  const email = params.email.trim();
  if (params.mode === 'signup' && (!params.fullName || params.fullName.trim().length < 2)) {
    return 'Please enter your full name.';
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return 'Please enter a valid email address.';
  }
  if (!params.password || params.password.length < 6) {
    return 'Password must be at least 6 characters.';
  }
  return null;
}

export function validateProductInput(params: {
  name: string;
  price: string;
  salePrice: string;
}): string | null {
  if (!params.name.trim()) {
    return 'Product name is required.';
  }
  const priceNum = Number(params.price);
  if (!params.price.trim() || Number.isNaN(priceNum) || priceNum <= 0) {
    return 'Please enter a valid price greater than 0.';
  }
  if (params.salePrice.trim()) {
    const saleNum = Number(params.salePrice);
    if (Number.isNaN(saleNum) || saleNum < 0) {
      return 'Sale price must be a valid positive number.';
    }
    if (saleNum >= priceNum) {
      return 'Sale price must be lower than the regular price.';
    }
  }
  return null;
}

export function getPlatformUrl(params: {
  platform: MessagingPlatform;
  handle: string;
  fallbackText?: string;
}): string {
  const clean = (params.handle || '').trim();
  if (!clean) return '';

  // Explicitly block dangerous schemes like javascript: or data:
  if (/^[a-z][a-z0-9+.-]*:/i.test(clean) && !/^https?:/i.test(clean)) {
    return '';
  }

  const normalized = normalizeDmLink(params.platform, clean);
  if (isSafeHttpUrl(normalized)) {
    if (params.platform === 'whatsapp' && params.fallbackText) {
      try {
        const parsed = new URL(normalized);
        parsed.searchParams.set('text', params.fallbackText);
        return parsed.toString();
      } catch {
        return normalized;
      }
    }
    return normalized;
  }

  if (params.platform === 'whatsapp') {
    const digits = sanitizePhoneForWhatsApp(clean);
    if (!digits) return '';
    const base = `https://wa.me/${digits}`;
    return params.fallbackText
      ? `${base}?text=${encodeURIComponent(params.fallbackText)}`
      : base;
  }
  if (params.platform === 'instagram') {
    return `https://ig.me/m/${encodeURIComponent(clean.replace(/^@/, ''))}`;
  }
  return `https://m.me/${encodeURIComponent(clean.replace(/^@/, ''))}`;
}

export function cosineSimilarity(a: number[], b: number[]): number {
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

export function detectBuyerDevice(userAgent: string = ''): string {
  const ua = userAgent || '';
  let os = 'Browser';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'Mac';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = '';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';

  return browser ? `${os} · ${browser}` : os;
}

export function inferBuyerSource(referrer: string = ''): string {
  const raw = (referrer || '').trim();
  if (!raw) return 'Direct Link';
  try {
    const host = new URL(raw).hostname.toLowerCase();
    if (host.includes('whatsapp') || host.includes('wa.me')) return 'WhatsApp';
    if (host.includes('instagram') || host.includes('ig.me')) return 'Instagram';
    if (host.includes('facebook') || host.includes('m.me') || host.includes('fb.')) {
      return 'Messenger / Facebook';
    }
    if (host.includes('t.me') || host.includes('telegram')) return 'Telegram';
    if (host.includes('google.')) return 'Google Search';
    return host.replace(/^www\./, '');
  } catch {
    return 'Direct Link';
  }
}

export function upsertTrackedCart(
  existing: TrackedCart[],
  patch: {
    id: string;
    storeUsername: string;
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
    updatedAt?: string;
  }
): {carts: TrackedCart[]; cart: TrackedCart} {
  const now = patch.updatedAt ?? new Date().toISOString();
  const prev = existing.find((c) => c.id === patch.id);
  const {totalQuantity, subtotal} = calculateCartTotals(patch.items);

  const nextName =
    patch.customerName !== undefined ? patch.customerName.trim() : (prev?.customerName ?? '');
  const buyerLabel =
    nextName ||
    patch.buyerLabel ||
    prev?.buyerLabel ||
    `Visitor #${existing.length + 101}`;

  const computedStatus: CartSessionStatus =
    patch.status ??
    (patch.items.length === 0 ? 'cleared' : (prev?.status === 'sent' ? 'active' : (prev?.status ?? 'active')));

  const prevLog = prev?.activityLog ?? [];
  const shouldAppendLog =
    Boolean(patch.lastAction) && prevLog[0]?.action !== patch.lastAction;
  const activityLog = shouldAppendLog
    ? [{action: patch.lastAction, at: now}, ...prevLog].slice(0, 12)
    : prevLog;

  const cart: TrackedCart = {
    id: patch.id,
    storeUsername: patch.storeUsername,
    orderNumber: patch.orderNumber ?? prev?.orderNumber,
    buyerLabel,
    items: patch.items,
    subtotal,
    totalQuantity,
    currency: patch.currency,
    customerName: nextName,
    customerPhone:
      patch.customerPhone !== undefined ? patch.customerPhone.trim() : (prev?.customerPhone ?? ''),
    customerAddress:
      patch.customerAddress !== undefined
        ? patch.customerAddress.trim()
        : (prev?.customerAddress ?? ''),
    buyerLocation:
      patch.buyerLocation !== undefined ? patch.buyerLocation.trim() : (prev?.buyerLocation ?? ''),
    buyerDevice: patch.buyerDevice || prev?.buyerDevice || '',
    buyerSource: patch.buyerSource || prev?.buyerSource || '',
    note: patch.note !== undefined ? patch.note.trim() : (prev?.note ?? ''),
    platform: patch.platform ?? prev?.platform,
    status: computedStatus,
    lastAction: patch.lastAction,
    activityLog,
    unread: patch.unread ?? true,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };

  const rest = existing.filter((c) => c.id !== patch.id);
  const carts = [cart, ...rest].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
  return {carts, cart};
}

export function countTrackedCarts(carts: TrackedCart[]): {
  activeCount: number;
  unreadCount: number;
  sentCount: number;
  totalCount: number;
} {
  let activeCount = 0;
  let unreadCount = 0;
  let sentCount = 0;
  for (const cart of carts) {
    if (cart.status === 'active' && cart.totalQuantity > 0) activeCount += 1;
    if (cart.status === 'sent') sentCount += 1;
    if (cart.unread) unreadCount += 1;
  }
  return {activeCount, unreadCount, sentCount, totalCount: carts.length};
}

export function formatRelativeTime(
  isoDate: string,
  now: Date = new Date()
): string {
  const diffSec = Math.max(
    0,
    Math.floor((now.getTime() - new Date(isoDate).getTime()) / 1000)
  );
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(isoDate).toLocaleDateString();
}

export function isSafeMediaUrl(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(trimmed)) {
    return true;
  }
  if (/^data:video\/(mp4|webm|ogg|quicktime);base64,/i.test(trimmed)) {
    return true;
  }
  return isSafeHttpUrl(trimmed);
}

export function inferMediaTypeFromUrl(url: string): 'image' | 'video' {
  const trimmed = (url || '').trim().toLowerCase();
  if (trimmed.startsWith('data:video/')) return 'video';
  const cleanPath = trimmed.split(/[?#]/)[0];
  if (/\.(mp4|webm|ogg|mov|m4v)$/.test(cleanPath)) return 'video';
  return 'image';
}

export function getProductMediaList(
  product: Pick<Product, 'id' | 'image' | 'media'>
): MediaItem[] {
  const list = Array.isArray(product.media)
    ? product.media.filter((m) => m && typeof m.url === 'string' && isSafeMediaUrl(m.url))
    : [];
  if (list.length > 0) return list;
  if (product.image && isSafeMediaUrl(product.image)) {
    return [
      {
        id: `${product.id || 'cover'}_img`,
        type: inferMediaTypeFromUrl(product.image),
        url: product.image,
      },
    ];
  }
  return [];
}

export function getProductCoverImageUrl(
  product: Pick<Product, 'id' | 'image' | 'media'>
): {url: string; isVideo: boolean; mediaCount: number} {
  const list = getProductMediaList(product);
  const firstImage = list.find((m) => m.type === 'image');
  if (firstImage) {
    return {
      url: firstImage.url,
      isVideo: list[0]?.type === 'video',
      mediaCount: list.length,
    };
  }
  if (list[0]) {
    return {
      url: list[0].url,
      isVideo: list[0].type === 'video',
      mediaCount: list.length,
    };
  }
  return {url: '', isVideo: false, mediaCount: 0};
}

export interface ApproxGeoResult {
  city: string;
  country: string;
  lat: number;
  lng: number;
  approxGeo: true;
}

const TIMEZONE_GEO_MAP: Record<string, {city: string; country: string; lat: number; lng: number}> = {
  'America/New_York': {city: 'New York', country: 'US', lat: 40.71, lng: -74.0},
  'America/Chicago': {city: 'Chicago', country: 'US', lat: 41.88, lng: -87.63},
  'America/Denver': {city: 'Denver', country: 'US', lat: 39.74, lng: -104.99},
  'America/Los_Angeles': {city: 'Los Angeles', country: 'US', lat: 34.05, lng: -118.24},
  'America/Toronto': {city: 'Toronto', country: 'CA', lat: 43.65, lng: -79.38},
  'America/Vancouver': {city: 'Vancouver', country: 'CA', lat: 49.28, lng: -123.12},
  'America/Mexico_City': {city: 'Mexico City', country: 'MX', lat: 19.43, lng: -99.13},
  'America/Sao_Paulo': {city: 'São Paulo', country: 'BR', lat: -23.55, lng: -46.63},
  'America/Buenos_Aires': {city: 'Buenos Aires', country: 'AR', lat: -34.6, lng: -58.38},
  'America/Bogota': {city: 'Bogotá', country: 'CO', lat: 4.71, lng: -74.07},
  'Europe/London': {city: 'London', country: 'GB', lat: 51.51, lng: -0.13},
  'Europe/Paris': {city: 'Paris', country: 'FR', lat: 48.86, lng: 2.35},
  'Europe/Berlin': {city: 'Berlin', country: 'DE', lat: 52.52, lng: 13.4},
  'Europe/Madrid': {city: 'Madrid', country: 'ES', lat: 40.42, lng: -3.7},
  'Europe/Rome': {city: 'Rome', country: 'IT', lat: 41.9, lng: 12.5},
  'Europe/Amsterdam': {city: 'Amsterdam', country: 'NL', lat: 52.37, lng: 4.9},
  'Europe/Stockholm': {city: 'Stockholm', country: 'SE', lat: 59.33, lng: 18.07},
  'Europe/Istanbul': {city: 'Istanbul', country: 'TR', lat: 41.01, lng: 28.98},
  'Africa/Lagos': {city: 'Lagos', country: 'NG', lat: 6.52, lng: 3.38},
  'Africa/Cairo': {city: 'Cairo', country: 'EG', lat: 30.04, lng: 31.24},
  'Africa/Nairobi': {city: 'Nairobi', country: 'KE', lat: -1.29, lng: 36.82},
  'Africa/Johannesburg': {city: 'Johannesburg', country: 'ZA', lat: -26.2, lng: 28.05},
  'Asia/Dubai': {city: 'Dubai', country: 'AE', lat: 25.2, lng: 55.27},
  'Asia/Riyadh': {city: 'Riyadh', country: 'SA', lat: 24.71, lng: 46.68},
  'Asia/Kolkata': {city: 'Mumbai', country: 'IN', lat: 19.08, lng: 72.88},
  'Asia/Calcutta': {city: 'Kolkata', country: 'IN', lat: 22.57, lng: 88.36},
  'Asia/Karachi': {city: 'Karachi', country: 'PK', lat: 24.86, lng: 67.0},
  'Asia/Dhaka': {city: 'Dhaka', country: 'BD', lat: 23.81, lng: 90.41},
  'Asia/Bangkok': {city: 'Bangkok', country: 'TH', lat: 13.76, lng: 100.5},
  'Asia/Jakarta': {city: 'Jakarta', country: 'ID', lat: -6.21, lng: 106.85},
  'Asia/Kuala_Lumpur': {city: 'Kuala Lumpur', country: 'MY', lat: 3.14, lng: 101.69},
  'Asia/Singapore': {city: 'Singapore', country: 'SG', lat: 1.35, lng: 103.82},
  'Asia/Manila': {city: 'Manila', country: 'PH', lat: 14.6, lng: 120.98},
  'Asia/Hong_Kong': {city: 'Hong Kong', country: 'HK', lat: 22.32, lng: 114.17},
  'Asia/Shanghai': {city: 'Shanghai', country: 'CN', lat: 31.23, lng: 121.47},
  'Asia/Tokyo': {city: 'Tokyo', country: 'JP', lat: 35.68, lng: 139.65},
  'Asia/Seoul': {city: 'Seoul', country: 'KR', lat: 37.57, lng: 126.98},
  'Australia/Sydney': {city: 'Sydney', country: 'AU', lat: -33.87, lng: 151.21},
  'Australia/Melbourne': {city: 'Melbourne', country: 'AU', lat: -37.81, lng: 144.96},
  'Pacific/Auckland': {city: 'Auckland', country: 'NZ', lat: -36.85, lng: 174.76},
};

export function inferApproxGeoFromTimezone(tz?: string): ApproxGeoResult | null {
  const zone = (tz || '').trim();
  if (!zone) return null;
  const exact = TIMEZONE_GEO_MAP[zone];
  if (exact) {
    return {...exact, approxGeo: true};
  }
  const region = zone.split('/')[0];
  if (region === 'America') return {city: 'Americas', country: '', lat: 25, lng: -82, approxGeo: true};
  if (region === 'Europe') return {city: 'Europe', country: '', lat: 50, lng: 10, approxGeo: true};
  if (region === 'Asia') return {city: 'Asia', country: '', lat: 22, lng: 100, approxGeo: true};
  if (region === 'Africa') return {city: 'Africa', country: '', lat: 4, lng: 20, approxGeo: true};
  if (region === 'Australia' || region === 'Pacific') {
    return {city: 'Oceania', country: '', lat: -25, lng: 140, approxGeo: true};
  }
  return null;
}

export interface LiveGlobePin {
  id: string;
  kind: 'chat_click' | 'visitor';
  lat: number;
  lng: number;
  label: string;
  productName?: string;
  platform?: MessagingPlatform;
  timestamp: string;
  approxGeo?: boolean;
}

export interface LiveLocationRow {
  label: string;
  count: number;
  chatClicks: number;
  lat?: number;
  lng?: number;
  lastAt: string;
}

export interface LiveAnalyticsOverview {
  visitorsNow: number;
  totalVisits: number;
  productViews: number;
  chatClicks: number;
  inquiryRate: string;
  visitDeltaPct: number | null;
  viewDeltaPct: number | null;
  clickDeltaPct: number | null;
  pins: LiveGlobePin[];
  topLocations: LiveLocationRow[];
  recentActivity: AnalyticsEvent[];
}

function computeDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export function formatEventLocation(evt: Pick<AnalyticsEvent, 'city' | 'country' | 'approxGeo'>): string {
  const parts = [evt.city?.trim(), evt.country?.trim()].filter(Boolean);
  if (!parts.length) return 'Unknown location';
  return parts.join(', ');
}

export function computeLiveAnalytics(
  events: AnalyticsEvent[],
  now: Date = new Date()
): LiveAnalyticsOverview {
  const nowMs = now.getTime();
  const fiveMinAgo = nowMs - 5 * 60 * 1000;
  const oneDayAgo = nowMs - 24 * 60 * 60 * 1000;
  const twoDaysAgo = nowMs - 48 * 60 * 60 * 1000;

  let totalVisits = 0;
  let productViews = 0;
  let chatClicks = 0;
  let visitorsNow = 0;

  let visits24 = 0;
  let visitsPrev24 = 0;
  let views24 = 0;
  let viewsPrev24 = 0;
  let clicks24 = 0;
  let clicksPrev24 = 0;

  const pins: LiveGlobePin[] = [];
  const locationMap = new Map<string, LiveLocationRow>();

  const sortedDesc = [...events].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  for (const evt of sortedDesc) {
    const t = new Date(evt.timestamp).getTime();
    const isRecent = t >= fiveMinAgo;
    const isLast24 = t >= oneDayAgo;
    const isPrev24 = t >= twoDaysAgo && t < oneDayAgo;

    if (evt.type === 'store_visit') {
      totalVisits += 1;
      if (isRecent) visitorsNow += 1;
      if (isLast24) visits24 += 1;
      else if (isPrev24) visitsPrev24 += 1;
    } else if (evt.type === 'product_view') {
      productViews += 1;
      if (isLast24) views24 += 1;
      else if (isPrev24) viewsPrev24 += 1;
    } else if (evt.type === 'chat_click' || evt.type === 'order_sent') {
      chatClicks += 1;
      if (isLast24) clicks24 += 1;
      else if (isPrev24) clicksPrev24 += 1;
    }

    const locLabel = formatEventLocation(evt);
    if (evt.city || evt.country) {
      const existing = locationMap.get(locLabel);
      const isClick = evt.type === 'chat_click' || evt.type === 'order_sent';
      if (existing) {
        existing.count += 1;
        if (isClick) existing.chatClicks += 1;
      } else {
        locationMap.set(locLabel, {
          label: locLabel,
          count: 1,
          chatClicks: isClick ? 1 : 0,
          lat: evt.lat,
          lng: evt.lng,
          lastAt: evt.timestamp,
        });
      }
    }

    if (
      typeof evt.lat === 'number' &&
      typeof evt.lng === 'number' &&
      Number.isFinite(evt.lat) &&
      Number.isFinite(evt.lng) &&
      pins.length < 40
    ) {
      pins.push({
        id: evt.id,
        kind: evt.type === 'chat_click' || evt.type === 'order_sent' ? 'chat_click' : 'visitor',
        lat: evt.lat,
        lng: evt.lng,
        label: locLabel,
        productName: evt.productName,
        platform: evt.platform,
        timestamp: evt.timestamp,
        approxGeo: evt.approxGeo,
      });
    }
  }

  const topLocations = Array.from(locationMap.values())
    .sort((a, b) => b.chatClicks - a.chatClicks || b.count - a.count)
    .slice(0, 6);

  return {
    visitorsNow,
    totalVisits,
    productViews,
    chatClicks,
    inquiryRate: computeChatClickRate(chatClicks, totalVisits),
    visitDeltaPct: computeDeltaPct(visits24, visitsPrev24),
    viewDeltaPct: computeDeltaPct(views24, viewsPrev24),
    clickDeltaPct: computeDeltaPct(clicks24, clicksPrev24),
    pins,
    topLocations,
    recentActivity: sortedDesc.slice(0, 12),
  };
}


