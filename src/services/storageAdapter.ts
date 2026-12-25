import type {
  AnalyticsEvent,
  BuyerProfile,
  CartItem,
  CartSessionStatus,
  Category,
  MessagingPlatform,
  OrderRecord,
  OrderStatus,
  PlanId,
  Product,
  SellerWorkspaceData,
  StoreProfile,
  TrackedCart,
  UserAccount,
} from '../types';
import {
  createSubscriptionForPlan,
  sanitizeUsername,
  upsertTrackedCart,
} from '../utils/storeLogic';

/**
 * Storage adapter with server-side Supabase bridge via /api/*.
 * Credentials stay strictly in server environment variables (never exposed in the browser).
 */
const KEYS = {
  USERS: 'stora_v1_users',
  SESSION: 'stora_v1_session_user_id',
  WORKSPACES: 'stora_v1_workspaces',
} as const;

/**
 * Paddle Billing is configured server-side via /api/paddle/config.
 * Keep secrets strictly in Settings -> Secrets.
 */
export const PADDLE_PRICE_IDS = {
  MONTHLY: 'pri_01manc3wz3x91kj6j77jpkvdjv',
  YEARLY: 'pri_01manc65r8rj88zexvkmzf0tsk',
} as const;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
}

async function hashPassword(password: string, salt: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(`${salt}:${password}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Minimal deterministic fallback for non-secure test contexts
  let hash = 0;
  const input = `${salt}:${password}`;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16);
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyWorkspace(
  ownerId: string,
  fullName: string,
  preferredPlan: PlanId = 'FREE_TRIAL'
): SellerWorkspaceData {
  const now = new Date().toISOString();
  const baseName = fullName.trim() || 'My Store';
  const suggestedUsername = sanitizeUsername(baseName.replace(/\s+/g, '')) || 'mystore';

  return {
    ownerId,
    store: {
      id: generateId('store'),
      ownerId,
      name: '',
      username: suggestedUsername,
      description: '',
      logoText: baseName.slice(0, 1).toUpperCase(),
      logoUrl: '',
      bannerColor: '#1d1d1f',
      accentColor: '#0071e3',
      currency: 'USD',
      layout: 'grid',
      isPublished: true,
      whatsapp: '',
      instagram: '',
      messenger: '',
      businessHours: '',
      location: '',
      defaultPlatform: 'whatsapp',
      createdAt: now,
      updatedAt: now,
    },
    categories: [],
    products: [],
    orders: [],
    trackedCarts: [],
    analyticsEvents: [],
    subscription: createSubscriptionForPlan(preferredPlan),
    onboardingCompleted: false,
  };
}

export const storageAdapter = {
  getUsers(): UserAccount[] {
    return readJson<UserAccount[]>(KEYS.USERS, []);
  },

  getCurrentUser(): UserAccount | null {
    const userId = localStorage.getItem(KEYS.SESSION);
    if (!userId) return null;
    const users = this.getUsers();
    return users.find((u) => u.id === userId) ?? null;
  },

  async signUp(params: {
    fullName: string;
    email: string;
    password: string;
    preferredPlan?: PlanId;
  }): Promise<{user: UserAccount; workspace: SellerWorkspaceData}> {
    const email = params.email.trim().toLowerCase();
    const users = this.getUsers();
    if (users.some((u) => u.email.toLowerCase() === email)) {
      throw new Error('An account with this email already exists. Please sign in.');
    }

    const userId = generateId('usr');
    const passwordHash = await hashPassword(params.password, email);
    const user: UserAccount = {
      id: userId,
      fullName: params.fullName.trim(),
      email,
      passwordHash,
      createdAt: new Date().toISOString(),
    };

    const nextUsers = [...users, user];
    writeJson(KEYS.USERS, nextUsers);
    localStorage.setItem(KEYS.SESSION, userId);

    const workspace = createEmptyWorkspace(
      userId,
      user.fullName,
      params.preferredPlan ?? 'FREE_TRIAL'
    );
    this.saveWorkspace(workspace);

    return {user, workspace};
  },

  async signIn(params: {
    email: string;
    password: string;
  }): Promise<{user: UserAccount; workspace: SellerWorkspaceData}> {
    const email = params.email.trim().toLowerCase();
    const users = this.getUsers();
    const user = users.find((u) => u.email.toLowerCase() === email);
    if (!user) {
      throw new Error('No account found for that email. Try creating an account.');
    }

    const candidateHash = await hashPassword(params.password, email);
    if (candidateHash !== user.passwordHash) {
      throw new Error('Incorrect password. Please try again.');
    }

    localStorage.setItem(KEYS.SESSION, user.id);
    const workspace =
      this.getWorkspaceByOwner(user.id) ??
      createEmptyWorkspace(user.id, user.fullName);
    this.saveWorkspace(workspace);
    return {user, workspace};
  },


  updateUserFullName(userId: string, fullName: string): UserAccount | null {
    const cleaned = fullName.trim();
    if (!cleaned) return null;
    const users = this.getUsers();
    const target = users.find((u) => u.id === userId);
    if (!target) return null;
    const updated: UserAccount = {...target, fullName: cleaned};
    writeJson(
      KEYS.USERS,
      users.map((u) => (u.id === userId ? updated : u))
    );
    return updated;
  },

  signOut(): void {
    localStorage.removeItem(KEYS.SESSION);
  },

  getAllWorkspaces(): Record<string, SellerWorkspaceData> {
    return readJson<Record<string, SellerWorkspaceData>>(KEYS.WORKSPACES, {});
  },

  getWorkspaceByOwner(ownerId: string): SellerWorkspaceData | null {
    const all = this.getAllWorkspaces();
    return all[ownerId] ?? null;
  },

  getWorkspaceByUsername(username: string): SellerWorkspaceData | null {
    const clean = sanitizeUsername(username);
    if (!clean) return null;
    const all = this.getAllWorkspaces();
    return (
      Object.values(all).find(
        (ws) => sanitizeUsername(ws.store.username) === clean
      ) ?? null
    );
  },

  isUsernameAvailable(username: string, currentOwnerId: string): boolean {
    const clean = sanitizeUsername(username);
    if (!clean) return false;
    const all = this.getAllWorkspaces();
    return !Object.values(all).some(
      (ws) =>
        ws.ownerId !== currentOwnerId &&
        sanitizeUsername(ws.store.username) === clean
    );
  },

  saveWorkspace(workspace: SellerWorkspaceData): void {
    const all = this.getAllWorkspaces();
    all[workspace.ownerId] = {
      ...workspace,
      store: {
        ...workspace.store,
        updatedAt: new Date().toISOString(),
      },
    };
    writeJson(KEYS.WORKSPACES, all);
  },

  recordPublicEvent(
    ownerId: string,
    event: Omit<AnalyticsEvent, 'id' | 'timestamp'> & {id?: string}
  ): SellerWorkspaceData | null {
    const ws = this.getWorkspaceByOwner(ownerId);
    if (!ws) return null;
    const newEvent: AnalyticsEvent = {
      ...event,
      id: event.id || generateId('evt'),
      timestamp: new Date().toISOString(),
    };
    const nextProducts: Product[] = event.productId
      ? ws.products.map((p) => {
          if (p.id !== event.productId) return p;
          return {
            ...p,
            views: event.type === 'product_view' ? p.views + 1 : p.views,
            clicks:
              event.type === 'chat_click' || event.type === 'order_sent'
                ? p.clicks + 1
                : p.clicks,
          };
        })
      : ws.products;

    const updated: SellerWorkspaceData = {
      ...ws,
      products: nextProducts,
      analyticsEvents: [...ws.analyticsEvents, newEvent],
    };
    this.saveWorkspace(updated);
    return updated;
  },

  appendPublicOrder(ownerId: string, order: OrderRecord): SellerWorkspaceData | null {
    const ws = this.getWorkspaceByOwner(ownerId);
    if (!ws) return null;
    const event: AnalyticsEvent = {
      id: generateId('evt'),
      type: 'order_sent',
      platform: order.platform,
      timestamp: order.createdAt,
    };
    const orderedIds = new Set(order.items.map((i) => i.productId));
    const nextProducts = ws.products.map((p) =>
      orderedIds.has(p.id) ? {...p, clicks: p.clicks + 1} : p
    );
    const updated: SellerWorkspaceData = {
      ...ws,
      products: nextProducts,
      orders: [order, ...ws.orders],
      analyticsEvents: [...ws.analyticsEvents, event],
    };
    this.saveWorkspace(updated);
    return updated;
  },

  updateOrderStatus(
    ownerId: string,
    orderId: string,
    status: OrderStatus
  ): SellerWorkspaceData | null {
    const ws = this.getWorkspaceByOwner(ownerId);
    if (!ws) return null;
    const updated: SellerWorkspaceData = {
      ...ws,
      orders: ws.orders.map((o) => (o.id === orderId ? {...o, status} : o)),
    };
    this.saveWorkspace(updated);
    return updated;
  },

  updateStore(ownerId: string, partial: Partial<StoreProfile>): SellerWorkspaceData | null {
    const ws = this.getWorkspaceByOwner(ownerId);
    if (!ws) return null;
    const updated: SellerWorkspaceData = {
      ...ws,
      store: {
        ...ws.store,
        ...partial,
        updatedAt: new Date().toISOString(),
      },
    };
    this.saveWorkspace(updated);
    return updated;
  },

  addCategory(ownerId: string, name: string): {workspace: SellerWorkspaceData; category: Category} | null {
    const ws = this.getWorkspaceByOwner(ownerId);
    if (!ws) return null;
    const category: Category = {
      id: generateId('cat'),
      name: name.trim(),
      createdAt: new Date().toISOString(),
    };
    const updated: SellerWorkspaceData = {
      ...ws,
      categories: [...ws.categories, category],
    };
    this.saveWorkspace(updated);
    return {workspace: updated, category};
  },

  upsertPublicCart(
    ownerId: string,
    patch: {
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
  ): {workspace: SellerWorkspaceData; cart: TrackedCart} | null {
    const ws = this.getWorkspaceByOwner(ownerId);
    if (!ws) return null;
    const {carts, cart} = upsertTrackedCart(ws.trackedCarts ?? [], {
      ...patch,
      storeUsername: ws.store.username,
    });
    const updated: SellerWorkspaceData = {
      ...ws,
      trackedCarts: carts,
    };
    this.saveWorkspace(updated);
    return {workspace: updated, cart};
  },

  updateTrackedCartStatus(
    ownerId: string,
    cartId: string,
    status: CartSessionStatus
  ): SellerWorkspaceData | null {
    const ws = this.getWorkspaceByOwner(ownerId);
    if (!ws) return null;
    const updated: SellerWorkspaceData = {
      ...ws,
      trackedCarts: (ws.trackedCarts ?? []).map((c) =>
        c.id === cartId ? {...c, status, unread: false} : c
      ),
    };
    this.saveWorkspace(updated);
    return updated;
  },

  markAllCartsRead(ownerId: string): SellerWorkspaceData | null {
    const ws = this.getWorkspaceByOwner(ownerId);
    if (!ws) return null;
    const updated: SellerWorkspaceData = {
      ...ws,
      trackedCarts: (ws.trackedCarts ?? []).map((c) =>
        c.unread ? {...c, unread: false} : c
      ),
    };
    this.saveWorkspace(updated);
    return updated;
  },

  getOrCreateBuyerCartId(username: string): string {
    const slug = sanitizeUsername(username) || 'store';
    const key = `stora_buyer_cart_id_${slug}`;
    try {
      const existing = localStorage.getItem(key);
      if (existing) return existing;
      const created = generateId('cart');
      localStorage.setItem(key, created);
      return created;
    } catch {
      return generateId('cart');
    }
  },

  getBuyerProfile(username: string): BuyerProfile {
    const slug = sanitizeUsername(username) || 'store';
    const empty: BuyerProfile = {
      customerName: '',
      customerPhone: '',
      customerAddress: '',
      note: '',
    };
    return readJson<BuyerProfile>(`stora_buyer_profile_${slug}`, empty);
  },

  saveBuyerProfile(username: string, profile: BuyerProfile): void {
    const slug = sanitizeUsername(username) || 'store';
    try {
      writeJson(`stora_buyer_profile_${slug}`, profile);
    } catch {
      // Ignore storage errors in restricted browsing contexts
    }
  },
};

export function createEntityId(prefix: string): string {
  return generateId(prefix);
}
