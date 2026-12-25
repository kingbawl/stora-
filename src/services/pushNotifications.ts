import {sanitizeUsername} from '../utils/storeLogic';
import type {AnalyticsEvent} from '../types';

export interface ChatClickAlertPayload {
  storeUsername: string;
  event: AnalyticsEvent;
  title: string;
  body: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isPushSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isPushSupported()) return 'unsupported';
  return Notification.permission;
}

let cachedVapidPublicKey: string | null = null;

export async function fetchVapidPublicKey(): Promise<string> {
  if (cachedVapidPublicKey) return cachedVapidPublicKey;
  try {
    const res = await fetch('/api/push/public-key');
    if (res.ok) {
      const data = (await res.json()) as {publicKey?: string};
      if (data.publicKey && data.publicKey.trim()) {
        cachedVapidPublicKey = data.publicKey.trim();
        return cachedVapidPublicKey;
      }
    }
  } catch {
    // Fall back to /api/config below
  }
  try {
    const res = await fetch('/api/config');
    if (res.ok) {
      const data = (await res.json()) as {vapidPublicKey?: string};
      if (data.vapidPublicKey && data.vapidPublicKey.trim()) {
        cachedVapidPublicKey = data.vapidPublicKey.trim();
        return cachedVapidPublicKey;
      }
    }
  } catch {
    // Optional fallback
  }
  return '';
}

export interface PushEnableResult {
  status: 'granted' | 'denied' | 'unsupported';
  webPushRegistered: boolean;
  nativeRegistered: boolean;
  message: string;
}

interface CapacitorPushPlugin {
  requestPermissions: () => Promise<{receive: string}>;
  register: () => Promise<void>;
  addListener: (
    eventName: string,
    listenerFunc: (data: {value?: string}) => void
  ) => Promise<{remove: () => void}> | {remove: () => void};
}

async function savePushSubscription(
  storeUsername: string,
  payload: {
    platform: 'web' | 'android' | 'ios';
    subscription?: PushSubscriptionJSON;
    deviceToken?: string;
    ownerId?: string;
  }
): Promise<boolean> {
  const slug = sanitizeUsername(storeUsername);
  if (!slug) return false;

  let saved = false;
  try {
    const res = await fetch(`/api/stores/${encodeURIComponent(slug)}/push-subscriptions`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
    });
    saved = res.ok;
  } catch {
    saved = false;
  }

  return saved;
}

async function tryRegisterCapacitorPush(
  storeUsername: string,
  ownerId: string
): Promise<boolean> {
  const cap = (
    window as unknown as {
      Capacitor?: {
        getPlatform?: () => string;
        Plugins?: {PushNotifications?: CapacitorPushPlugin};
      };
    }
  ).Capacitor;
  const plugin = cap?.Plugins?.PushNotifications;
  if (!plugin || typeof plugin.requestPermissions !== 'function') {
    return false;
  }

  try {
    const perm = await plugin.requestPermissions();
    if (perm.receive !== 'granted') return false;
    await plugin.addListener('registration', (token) => {
      if (!token?.value) return;
      const platform = cap?.getPlatform?.() === 'ios' ? 'ios' : 'android';
      void savePushSubscription(storeUsername, {
        platform,
        deviceToken: token.value,
        ownerId,
      });
    });
    await plugin.register();
    return true;
  } catch {
    return false;
  }
}

export async function requestSellerPushNotifications(
  storeUsername: string,
  ownerId: string
): Promise<PushEnableResult> {
  const nativeRegistered =
    typeof window !== 'undefined'
      ? await tryRegisterCapacitorPush(storeUsername, ownerId)
      : false;

  if (!isPushSupported()) {
    if (nativeRegistered) {
      return {
        status: 'granted',
        webPushRegistered: false,
        nativeRegistered: true,
        message: 'Mobile push alerts enabled for Chat to Buy clicks.',
      };
    }
    return {
      status: 'unsupported',
      webPushRegistered: false,
      nativeRegistered: false,
      message: 'Notifications are not supported on this device.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      status: 'denied',
      webPushRegistered: false,
      nativeRegistered,
      message: 'Notifications blocked — you will still see live in-app alerts.',
    };
  }

  let webPushRegistered = false;
  const vapidKey = await fetchVapidPublicKey();
  if (vapidKey && 'serviceWorker' in navigator && 'PushManager' in window) {
    try {
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const keyBytes = urlBase64ToUint8Array(vapidKey);
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes.buffer.slice(
            keyBytes.byteOffset,
            keyBytes.byteOffset + keyBytes.byteLength
          ) as ArrayBuffer,
        });
      }
      webPushRegistered = await savePushSubscription(storeUsername, {
        platform: 'web',
        subscription: sub.toJSON(),
        ownerId,
      });
    } catch {
      webPushRegistered = false;
    }
  }

  const message = webPushRegistered
    ? 'Live in-app and background Web Push notifications enabled.'
    : nativeRegistered
      ? 'Mobile push alerts & browser alerts enabled.'
      : 'Live in-app & browser notifications enabled.';

  return {
    status: 'granted',
    webPushRegistered,
    nativeRegistered,
    message,
  };
}

export function showLocalSellerNotification(title: string, body: string): void {
  if (!isPushSupported() || Notification.permission !== 'granted') return;
  try {
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag: 'stora-chat-click',
    });
  } catch {
    // Ignore errors in restricted browser contexts
  }
}

/**
 * Placeholder hook for future WebSocket/Supabase Realtime bridge proxied via the server.
 * Live Chat to Buy alerts are already delivered via server-sent events (/api/stores/:slug/events)
 * so zero Supabase keys or URLs are ever exposed to the browser.
 */
export function subscribeSupabaseChatClickAlerts(
  _storeUsername: string,
  _onAlert: (payload: ChatClickAlertPayload) => void
): () => void {
  return () => {};
}
