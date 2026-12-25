import fs from 'node:fs';
import path from 'node:path';
import * as webpush from 'web-push';
import type {PushSubscription} from 'web-push';

export interface VapidKeyPair {
  publicKey: string;
  privateKey: string;
  subject: string;
  source: 'env' | 'auto';
}

export interface WebPushTarget {
  endpoint: string;
  platform: 'web' | 'android' | 'ios';
  subscription?: Record<string, unknown>;
}

export interface WebPushPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}

const VAPID_STORE_PATH = path.resolve(process.cwd(), '.data', 'stora-vapid.json');
let cachedKeys: VapidKeyPair | null = null;

function isValidVapidSubject(raw: string): boolean {
  return /^(mailto:.+|https?:\/\/.+)$/i.test(raw.trim());
}

/**
 * Returns free standards-based VAPID keys for browser Web Push notifications.
 * Uses environment variables when provided, otherwise auto-generates and saves
 * a unique keypair locally under .data/stora-vapid.json (server-only, never committed).
 */
export function getOrInitVapidKeys(): VapidKeyPair {
  const envPublic = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const envSubjectRaw = (process.env.VAPID_SUBJECT || '').trim();
  const subject = isValidVapidSubject(envSubjectRaw)
    ? envSubjectRaw
    : 'https://stora.local';

  if (envPublic && envPrivate) {
    cachedKeys = {
      publicKey: envPublic,
      privateKey: envPrivate,
      subject,
      source: 'env',
    };
    webpush.setVapidDetails(subject, envPublic, envPrivate);
    return cachedKeys;
  }

  if (cachedKeys && cachedKeys.source === 'auto') {
    return cachedKeys;
  }

  try {
    if (fs.existsSync(VAPID_STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(VAPID_STORE_PATH, 'utf8')) as {
        publicKey?: string;
        privateKey?: string;
      };
      if (parsed.publicKey && parsed.privateKey) {
        cachedKeys = {
          publicKey: parsed.publicKey,
          privateKey: parsed.privateKey,
          subject,
          source: 'auto',
        };
        webpush.setVapidDetails(subject, parsed.publicKey, parsed.privateKey);
        return cachedKeys;
      }
    }
  } catch {
    // Regenerate safely if local key file is unreadable
  }

  const generated = webpush.generateVAPIDKeys();
  try {
    fs.mkdirSync(path.dirname(VAPID_STORE_PATH), {recursive: true});
    fs.writeFileSync(
      VAPID_STORE_PATH,
      JSON.stringify(
        {
          publicKey: generated.publicKey,
          privateKey: generated.privateKey,
          createdAt: new Date().toISOString(),
        },
        null,
        2
      ),
      {mode: 0o600}
    );
  } catch {
    // Keep in-memory keys if filesystem is read-only
  }

  cachedKeys = {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject,
    source: 'auto',
  };
  webpush.setVapidDetails(subject, generated.publicKey, generated.privateKey);
  return cachedKeys;
}

export function getPublicVapidKey(): string {
  try {
    return getOrInitVapidKeys().publicKey;
  } catch {
    return '';
  }
}

export async function dispatchWebPushNotifications(
  targets: WebPushTarget[],
  payload: WebPushPayload,
  onExpired?: (endpoint: string) => void
): Promise<{sent: number; pruned: number}> {
  const webTargets = targets.filter(
    (t) =>
      t.platform === 'web' &&
      t.subscription &&
      typeof t.subscription.endpoint === 'string' &&
      t.subscription.keys &&
      typeof t.subscription.keys === 'object'
  );
  if (webTargets.length === 0) {
    return {sent: 0, pruned: 0};
  }

  try {
    getOrInitVapidKeys();
  } catch {
    return {sent: 0, pruned: 0};
  }

  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag || 'stora-alert',
    url: payload.url || '/',
  });

  let sent = 0;
  let pruned = 0;
  await Promise.all(
    webTargets.map(async (target) => {
      try {
        await webpush.sendNotification(
          target.subscription as unknown as PushSubscription,
          body,
          {TTL: 3600}
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode = (err as {statusCode?: number} | null)?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          pruned += 1;
          onExpired?.(target.endpoint);
        }
      }
    })
  );

  return {sent, pruned};
}
