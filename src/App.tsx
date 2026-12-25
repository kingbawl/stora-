import {useCallback, useEffect, useRef, useState} from 'react';
import {Loader2, Package} from 'lucide-react';
import {LandingView} from './components/LandingView';
import {PricingView} from './components/PricingView';
import {AuthView} from './components/AuthView';
import {OnboardingView} from './components/OnboardingView';
import {DashboardView} from './components/DashboardView';
import {StorefrontView} from './components/StorefrontView';
import {Toast, type ToastState} from './components/Toast';
import {OfflineIndicator} from './components/PWAControls';
import {
  createEntityId,
  storageAdapter,
} from './services/storageAdapter';
import {AnimatePresence, MotionConfig, motion} from 'framer-motion';
import {
  logServerAuthEvent,
  signOutSupabase,
} from './services/supabaseClient';
import {fetchServerSubscription} from './services/paddleClient';
import {
  fetchPublicStoreSnapshot,
  fetchServerAnalyticsEvents,
  fetchTrackedCartsFromServer,
  markAllServerCartsRead,
  publishStoreSnapshotToServer,
  pushPublicAnalyticsEvent,
  resolveStoreByHost,
  syncTrackedCartToServer,
  updateServerCartStatus,
} from './services/storeSyncApi';
import {
  showLocalSellerNotification,
  subscribeSupabaseChatClickAlerts,
} from './services/pushNotifications';
import {
  buildWhatsAppCartOrderMessage,
  buildWhatsAppCartOrderUrl,
  buildWhatsAppProductUrl,
  createSubscriptionForPlan,
  detectBuyerDevice,
  extractStoreSlugFromLocation,
  getActiveDmChannel,
  getPlatformUrl,
  getProductCoverImageUrl,
  inferApproxGeoFromTimezone,
  inferBuyerSource,
  sanitizeUsername,
  upsertTrackedCart,
} from './utils/storeLogic';
import type {
  AnalyticsEvent,
  AppView,
  BuyerProfile,
  CartItem,
  CartSessionStatus,
  Category,
  DashboardTab,
  MediaItem,
  MessagingPlatform,
  PlanId,
  Product,
  SellerWorkspaceData,
  StoreProfile,
  SubscriptionState,
  TrackedCart,
  UserAccount,
} from './types';

function mergeAnalyticsLists(
  localList: AnalyticsEvent[],
  serverList: AnalyticsEvent[]
): AnalyticsEvent[] {
  const byId = new Map<string, AnalyticsEvent>();
  for (const evt of localList) byId.set(evt.id, evt);
  for (const evt of serverList) byId.set(evt.id, evt);
  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
}

function getInitialStoreRoute(): {
  storeSlug: string | null;
  productParam: string | null;
} {
  if (typeof window === 'undefined') {
    return {storeSlug: null, productParam: null};
  }
  const {storeSlug, productId} = extractStoreSlugFromLocation(
    window.location.pathname,
    window.location.search
  );
  return {
    storeSlug,
    productParam: productId,
  };
}

function getClientAnalyticsContext(product?: Product): Partial<AnalyticsEvent> {
  if (typeof window === 'undefined') {
    return product ? {productName: product.name} : {};
  }
  let timezone = '';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    timezone = '';
  }
  const approx = inferApproxGeoFromTimezone(timezone);
  const device =
    typeof navigator !== 'undefined' ? detectBuyerDevice(navigator.userAgent) : '';
  const source =
    typeof document !== 'undefined'
      ? inferBuyerSource(document.referrer)
      : 'Direct Link';

  return {
    ...(product ? {productName: product.name} : {}),
    ...(device ? {device} : {}),
    ...(source ? {source} : {}),
    ...(approx
      ? {
          city: approx.city,
          country: approx.country,
          lat: approx.lat,
          lng: approx.lng,
          approxGeo: true,
        }
      : {}),
  };
}

export default function App() {
  const [view, setView] = useState<AppView>('landing');
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>('overview');
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('signup');
  const [preferredPlan, setPreferredPlan] = useState<PlanId>('FREE_TRIAL');

  const [user, setUser] = useState<UserAccount | null>(null);
  const [workspace, setWorkspace] = useState<SellerWorkspaceData | null>(null);

  // Public storefront target when opened via /:username, /store/:username, ?store=, or a custom domain
  const [publicWorkspace, setPublicWorkspace] =
    useState<SellerWorkspaceData | null>(null);
  const [loadingPublicStore, setLoadingPublicStore] = useState(false);
  const [missingStoreUsername, setMissingStoreUsername] = useState<string | null>(
    null
  );
  const [initialProductId, setInitialProductId] = useState<string | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const [buyerCart, setBuyerCart] = useState<CartItem[]>([]);
  const [buyerProfile, setBuyerProfile] = useState<BuyerProfile>({
    customerName: '',
    customerPhone: '',
    customerAddress: '',
    note: '',
  });
  const lastAlertKeyRef = useRef<string>('');
  const lastCartAlertKeyRef = useRef<string>('');

  const showToast = useCallback(
    (message: string, type: 'success' | 'error' | 'info' = 'success') => {
      setToast({message, type});
      window.setTimeout(() => {
        setToast((prev) => (prev?.message === message ? null : prev));
      }, 3600);
    },
    []
  );

  // Always start top-level view transitions at the top of the viewport
  useEffect(() => {
    window.scrollTo({top: 0, behavior: 'instant' as ScrollBehavior});
  }, [view]);

  // Restore session & check /store/<username> (or legacy ?store=<username>) shared link on boot
  useEffect(() => {
    let cancelled = false;
    const existingUser = storageAdapter.getCurrentUser();
    if (existingUser) {
      const ws = storageAdapter.getWorkspaceByOwner(existingUser.id);
      setUser(existingUser);
      setWorkspace(ws);
    }

    const {storeSlug, productParam} = getInitialStoreRoute();
    const visitCtx = getClientAnalyticsContext();
    if (storeSlug) {
      const localWs = storageAdapter.getWorkspaceByUsername(storeSlug);
      if (localWs) {
        const eventId = createEntityId('evt');
        const updated = storageAdapter.recordPublicEvent(localWs.ownerId, {
          id: eventId,
          type: 'store_visit',
          ...visitCtx,
        });
        const resolved = updated ?? localWs;
        setPublicWorkspace(resolved);
        if (existingUser && existingUser.id === resolved.ownerId) {
          setWorkspace(resolved);
        }
        setInitialProductId(productParam);
        setView('storefront');
        void pushPublicAnalyticsEvent(resolved.store.username, {
          id: eventId,
          type: 'store_visit',
          ...visitCtx,
        });
      } else {
        setLoadingPublicStore(true);
        setView('storefront');
        setInitialProductId(productParam);
      }

      // Always check server snapshot so live shared links work across browsers & devices
      void fetchPublicStoreSnapshot(storeSlug).then((snapshot) => {
        if (cancelled) return;
        setLoadingPublicStore(false);
        if (snapshot) {
          const mergedWs: SellerWorkspaceData = localWs
            ? {
                ...localWs,
                store: snapshot.store,
                categories: snapshot.categories,
                products: snapshot.products,
              }
            : {
                ownerId: snapshot.ownerId,
                store: snapshot.store,
                categories: snapshot.categories,
                products: snapshot.products,
                orders: [],
                trackedCarts: [],
                analyticsEvents: [],
                subscription: createSubscriptionForPlan('FREE_TRIAL'),
                onboardingCompleted: true,
              };
          setMissingStoreUsername(null);
          setPublicWorkspace(mergedWs);
          if (!localWs) {
            void pushPublicAnalyticsEvent(snapshot.store.username, {
              type: 'store_visit',
              ...visitCtx,
            });
          }
        } else if (!localWs) {
          setMissingStoreUsername(storeSlug);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    if (existingUser) {
      const ws = storageAdapter.getWorkspaceByOwner(existingUser.id);
      setView(ws?.onboardingCompleted ? 'dashboard' : 'onboarding');
    } else if (
      typeof window !== 'undefined' &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1'
    ) {
      // Check if visitor arrived on a seller's connected custom domain
      void resolveStoreByHost(window.location.hostname).then((resolved) => {
        if (cancelled || !resolved) return;
        const mergedWs: SellerWorkspaceData = {
          ownerId: resolved.snapshot.ownerId,
          store: resolved.snapshot.store,
          categories: resolved.snapshot.categories,
          products: resolved.snapshot.products,
          orders: [],
          trackedCarts: [],
          analyticsEvents: [],
          subscription: createSubscriptionForPlan('FREE_TRIAL'),
          onboardingCompleted: true,
        };
        setMissingStoreUsername(null);
        setPublicWorkspace(mergedWs);
        setInitialProductId(productParam);
        setView('storefront');
        void pushPublicAnalyticsEvent(resolved.storeUsername, {
          type: 'store_visit',
          ...visitCtx,
        });
      });
    }

    return () => {
      cancelled = true;
    };
  }, []);

  // Sync verified Paddle subscription state from server when signed in
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    void fetchServerSubscription(user.id).then((serverSub) => {
      if (cancelled || !serverSub) return;
      setWorkspace((prev) => {
        if (!prev || prev.ownerId !== user.id) return prev;
        if (
          prev.subscription.planId === serverSub.planId &&
          prev.subscription.status === serverSub.status &&
          prev.subscription.paddleTransactionId === serverSub.paddleTransactionId &&
          prev.subscription.paddleSubscriptionId === serverSub.paddleSubscriptionId
        ) {
          return prev;
        }
        const next: SellerWorkspaceData = {...prev, subscription: serverSub};
        storageAdapter.saveWorkspace(next);
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  // Automatically keep server-hosted live store snapshot synced whenever seller edits store/products/categories
  useEffect(() => {
    if (!workspace || !workspace.onboardingCompleted) return;
    const slug = sanitizeUsername(workspace.store.username);
    if (!slug) return;
    void publishStoreSnapshotToServer({
      ownerId: workspace.ownerId,
      store: workspace.store,
      categories: workspace.categories,
      products: workspace.products,
    });
  }, [
    workspace?.ownerId,
    workspace?.onboardingCompleted,
    workspace?.store,
    workspace?.categories,
    workspace?.products,
  ]);

  // Real-time seller analytics & Chat to Buy push alerts (SSE + Supabase Realtime + localStorage sync)
  const sellerUsername = workspace?.onboardingCompleted
    ? sanitizeUsername(workspace.store.username)
    : '';
  const sellerOwnerId = workspace?.ownerId ?? '';

  useEffect(() => {
    if (!user || !sellerUsername || !sellerOwnerId) return;

    const handleChatClickAlert = (payload: {
      event?: AnalyticsEvent;
      title?: string;
      body?: string;
    }) => {
      if (payload.event) {
        const evt = payload.event;
        setWorkspace((prev) => {
          if (!prev || prev.ownerId !== sellerOwnerId) return prev;
          const merged = mergeAnalyticsLists(prev.analyticsEvents, [evt]);
          const next: SellerWorkspaceData = {...prev, analyticsEvents: merged};
          storageAdapter.saveWorkspace(next);
          return next;
        });
      }

      const alertKey = payload.event?.id || `${payload.title}:${payload.body}`;
      if (!alertKey || lastAlertKeyRef.current === alertKey) return;
      lastAlertKeyRef.current = alertKey;

      const title = payload.title || 'New Chat to Buy click — Stora';
      const body =
        payload.body ||
        `A buyer clicked Chat to Buy for ${payload.event?.productName || 'a product'}.`;

      showToast(body, 'info');
      showLocalSellerNotification(title, body);
    };

    void fetchServerAnalyticsEvents(sellerUsername).then((serverEvents) => {
      if (!serverEvents) return;
      setWorkspace((prev) => {
        if (!prev || prev.ownerId !== sellerOwnerId) return prev;
        const merged = mergeAnalyticsLists(prev.analyticsEvents, serverEvents);
        const next: SellerWorkspaceData = {...prev, analyticsEvents: merged};
        storageAdapter.saveWorkspace(next);
        return next;
      });
    });

    void fetchTrackedCartsFromServer(sellerUsername).then((serverCarts) => {
      if (!serverCarts) return;
      setWorkspace((prev) => {
        if (!prev || prev.ownerId !== sellerOwnerId) return prev;
        const byId = new Map<string, TrackedCart>();
        for (const c of prev.trackedCarts ?? []) byId.set(c.id, c);
        for (const c of serverCarts) byId.set(c.id, c);
        const merged = Array.from(byId.values()).sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
        const next: SellerWorkspaceData = {...prev, trackedCarts: merged};
        storageAdapter.saveWorkspace(next);
        return next;
      });
    });

    const handleCartAlert = (payload: {
      cart?: TrackedCart;
      title?: string;
      body?: string;
    }) => {
      if (payload.cart) {
        const incoming = payload.cart;
        setWorkspace((prev) => {
          if (!prev || prev.ownerId !== sellerOwnerId) return prev;
          const rest = (prev.trackedCarts ?? []).filter((c) => c.id !== incoming.id);
          const merged = [incoming, ...rest].sort(
            (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
          );
          const next: SellerWorkspaceData = {...prev, trackedCarts: merged};
          storageAdapter.saveWorkspace(next);
          return next;
        });
      }
      if (!payload.title && !payload.body) return;
      const alertKey = payload.cart
        ? `${payload.cart.id}:${payload.cart.updatedAt}`
        : `${payload.title}:${payload.body}`;
      if (lastCartAlertKeyRef.current === alertKey) return;
      lastCartAlertKeyRef.current = alertKey;
      const title = payload.title || 'Cart Updated — Stora';
      const body = payload.body || 'A customer updated their cart.';
      showToast(body, 'info');
      showLocalSellerNotification(title, body);
    };

    // SSE stream for instant cross-device / cross-tab live analytics, cart & Chat to Buy alerts
    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource(
        `/api/stores/${encodeURIComponent(sellerUsername)}/events`
      );
      eventSource.onmessage = (evt) => {
        try {
          const data = JSON.parse(evt.data) as {
            type?: string;
            event?: AnalyticsEvent;
            cart?: TrackedCart;
            title?: string;
            body?: string;
          };
          if (data.type === 'chat_click_alert') {
            handleChatClickAlert(data);
          } else if (data.type === 'cart_alert') {
            handleCartAlert(data);
          } else if (data.type === 'cart_updated' && data.cart) {
            handleCartAlert({cart: data.cart});
          } else if (data.type === 'analytics_updated' && data.event) {
            setWorkspace((prev) => {
              if (!prev || prev.ownerId !== sellerOwnerId) return prev;
              const merged = mergeAnalyticsLists(prev.analyticsEvents, [data.event!]);
              const next: SellerWorkspaceData = {...prev, analyticsEvents: merged};
              storageAdapter.saveWorkspace(next);
              return next;
            });
          }
        } catch {
          // Ignore malformed SSE payload
        }
      };
    } catch {
      // Fall back gracefully if EventSource unavailable
    }

    // Supabase Realtime broadcast channel (active when Supabase env vars are configured)
    const unsubscribeSupabase = subscribeSupabaseChatClickAlerts(
      sellerUsername,
      (alert) => {
        handleChatClickAlert({
          event: alert.event,
          title: alert.title,
          body: alert.body,
        });
      }
    );

    // Fallback storage event sync across tabs
    const onStorage = (evt: StorageEvent) => {
      if (evt.key !== 'stora_v1_workspaces') return;
      const latest = storageAdapter.getWorkspaceByOwner(sellerOwnerId);
      if (latest) {
        setWorkspace(latest);
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      eventSource?.close();
      unsubscribeSupabase();
      window.removeEventListener('storage', onStorage);
    };
  }, [user, sellerUsername, sellerOwnerId, showToast]);

  // Helper to commit seller workspace mutations cleanly
  const updateWorkspace = useCallback(
    (updater: (current: SellerWorkspaceData) => SellerWorkspaceData) => {
      setWorkspace((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        storageAdapter.saveWorkspace(next);
        if (publicWorkspace?.ownerId === next.ownerId) {
          setPublicWorkspace(next);
        }
        return next;
      });
    },
    [publicWorkspace?.ownerId]
  );

  // Auth & Navigation Handlers
  const handleAuthenticated = (
    signedInUser: UserAccount,
    ws: SellerWorkspaceData,
    isNewSignup: boolean
  ) => {
    setUser(signedInUser);
    setWorkspace(ws);
    setMissingStoreUsername(null);
    setView('pricing');
    if (isNewSignup) {
      showToast('Account created — choose your plan.');
    } else {
      showToast(`Welcome back, ${signedInUser.fullName}`);
    }
  };

  const handleSignOut = () => {
    if (user) {
      void logServerAuthEvent({
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        action: 'logout',
      });
    }
    storageAdapter.signOut();
    void signOutSupabase();
    setUser(null);
    setWorkspace(null);
    setPublicWorkspace(null);
    setMissingStoreUsername(null);
    setDashboardTab('overview');
    if (window.location.search || window.location.pathname !== '/') {
      window.history.replaceState({}, '', '/');
    }
    setView('landing');
    showToast('Signed out', 'info');
  };

  const handleSelectPlan = (planId: PlanId) => {
    setPreferredPlan(planId);
    if (planId === 'FREE_TRIAL') {
      if (workspace) {
        const nextSub = createSubscriptionForPlan('FREE_TRIAL');
        updateWorkspace((curr) => ({...curr, subscription: nextSub}));
        showToast('3-day free trial activated');
        setView(workspace.onboardingCompleted ? 'dashboard' : 'onboarding');
        if (workspace.onboardingCompleted) setDashboardTab('overview');
        return;
      }
      setAuthMode('signup');
      setView('auth');
      return;
    }

    if (!user || !workspace) {
      setAuthMode('signup');
      setView('auth');
      return;
    }

    // Paid plans (Pro Monthly / Pro Plus Yearly) complete via Paddle checkout on the pricing view
    setView('pricing');
  };

  const handleSubscriptionActivated = (nextSub: SubscriptionState) => {
    updateWorkspace((curr) => ({...curr, subscription: nextSub}));
    if (user) {
      void logServerAuthEvent({
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        action: 'plan_upgrade',
        planId: nextSub.planId,
      });
    }
    if (workspace) {
      setView(workspace.onboardingCompleted ? 'dashboard' : 'onboarding');
      if (workspace.onboardingCompleted) setDashboardTab('overview');
    }
  };

  const handleOnboardingComplete = (storeProfile: StoreProfile) => {
    updateWorkspace((curr) => ({
      ...curr,
      store: storeProfile,
      onboardingCompleted: true,
    }));
    setView('dashboard');
    setDashboardTab('overview');
    showToast('Your storefront is ready');
  };

  // Seller CRUD Handlers
  const handleUpdateStore = (partial: Partial<StoreProfile>) => {
    updateWorkspace((curr) => ({
      ...curr,
      store: {...curr.store, ...partial},
    }));
  };

  const handleSaveProduct = (data: {
    id?: string;
    name: string;
    price: number;
    salePrice: number | null;
    category: string;
    available: boolean;
    stockQty: number | null;
    sku: string;
    description: string;
    image: string;
    media: MediaItem[];
    reviewMedia: MediaItem[];
  }) => {
    const now = new Date().toISOString();
    if (data.id) {
      updateWorkspace((curr) => ({
        ...curr,
        products: curr.products.map((p) =>
          p.id === data.id
            ? {
                ...p,
                ...data,
                id: p.id,
                media: data.media,
                reviewMedia: data.reviewMedia,
                updatedAt: now,
              }
            : p
        ),
      }));
      showToast(`Updated “${data.name}”`);
    } else {
      const created: Product = {
        id: createEntityId('prod'),
        name: data.name,
        price: data.price,
        salePrice: data.salePrice,
        category: data.category,
        available: data.available,
        stockQty: data.stockQty,
        sku: data.sku,
        description: data.description,
        image: data.image,
        media: data.media,
        reviewMedia: data.reviewMedia,
        views: 0,
        clicks: 0,
        createdAt: now,
        updatedAt: now,
      };
      updateWorkspace((curr) => ({
        ...curr,
        products: [created, ...curr.products],
      }));
      showToast(`Added “${created.name}”`);
    }
  };

  const handleDeleteProduct = (id: string) => {
    updateWorkspace((curr) => ({
      ...curr,
      products: curr.products.filter((p) => p.id !== id),
    }));
    showToast('Product removed');
  };

  const handleToggleProductAvailability = (id: string) => {
    updateWorkspace((curr) => ({
      ...curr,
      products: curr.products.map((p) =>
        p.id === id ? {...p, available: !p.available} : p
      ),
    }));
  };

  const handleAddCategory = (name: string): Category | null => {
    const trimmed = name.trim();
    if (!trimmed || !workspace) return null;
    const category: Category = {
      id: createEntityId('cat'),
      name: trimmed,
      createdAt: new Date().toISOString(),
    };
    updateWorkspace((curr) => ({
      ...curr,
      categories: [...curr.categories, category],
    }));
    showToast(`Added category “${trimmed}”`);
    return category;
  };

  const handleRenameCategory = (id: string, nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    updateWorkspace((curr) => {
      const existing = curr.categories.find((c) => c.id === id);
      if (!existing) return curr;
      return {
        ...curr,
        categories: curr.categories.map((c) =>
          c.id === id ? {...c, name: trimmed} : c
        ),
        products: curr.products.map((p) =>
          p.category === existing.name ? {...p, category: trimmed} : p
        ),
      };
    });
    showToast('Category renamed');
  };

  const handleDeleteCategory = (id: string) => {
    updateWorkspace((curr) => {
      const existing = curr.categories.find((c) => c.id === id);
      if (!existing) return curr;
      return {
        ...curr,
        categories: curr.categories.filter((c) => c.id !== id),
        products: curr.products.map((p) =>
          p.category === existing.name ? {...p, category: 'General'} : p
        ),
      };
    });
    showToast('Category deleted');
  };

  const handleUpdateCartStatus = (cartId: string, status: CartSessionStatus) => {
    if (!workspace) return;
    const updated = storageAdapter.updateTrackedCartStatus(workspace.ownerId, cartId, status);
    if (updated) {
      setWorkspace(updated);
    } else {
      updateWorkspace((curr) => ({
        ...curr,
        trackedCarts: (curr.trackedCarts ?? []).map((c) =>
          c.id === cartId ? {...c, status, unread: false} : c
        ),
      }));
    }
    void updateServerCartStatus(workspace.store.username, cartId, {status, unread: false});
    showToast(`Cart marked ${status}`);
  };

  const handleMarkAllCartsRead = () => {
    if (!workspace) return;
    const updated = storageAdapter.markAllCartsRead(workspace.ownerId);
    if (updated) {
      setWorkspace(updated);
    } else {
      updateWorkspace((curr) => ({
        ...curr,
        trackedCarts: (curr.trackedCarts ?? []).map((c) =>
          c.unread ? {...c, unread: false} : c
        ),
      }));
    }
    void markAllServerCartsRead(workspace.store.username);
    showToast('All cart notifications marked read', 'info');
  };

  const handleUpdateProfileName = (fullName: string) => {
    if (!user) return;
    const updated = storageAdapter.updateUserFullName(user.id, fullName);
    if (updated) {
      setUser(updated);
    } else {
      setUser((prev) => (prev ? {...prev, fullName} : prev));
    }
    void logServerAuthEvent({
      userId: user.id,
      email: user.email,
      fullName,
      action: 'profile_update',
    });
    showToast('Profile name updated');
  };

  // Storefront Handlers (work both for owner preview and real shared buyers)
  const activeStorefrontWorkspace = publicWorkspace ?? workspace;
  const isOwnerPreview = Boolean(
    user && activeStorefrontWorkspace && user.id === activeStorefrontWorkspace.ownerId
  );

  // Restore saved buyer cart & profile for active storefront
  const activeStoreSlug = activeStorefrontWorkspace?.store.username ?? '';
  useEffect(() => {
    if (!activeStoreSlug) return;
    setBuyerProfile(storageAdapter.getBuyerProfile(activeStoreSlug));
    try {
      const saved = localStorage.getItem(`stora_buyer_cart_items_${sanitizeUsername(activeStoreSlug)}`);
      setBuyerCart(saved ? (JSON.parse(saved) as CartItem[]) : []);
    } catch {
      setBuyerCart([]);
    }
  }, [activeStoreSlug]);

  const persistAndSyncBuyerCart = (
    nextItems: CartItem[],
    lastAction: string,
    options?: {
      status?: CartSessionStatus;
      profile?: BuyerProfile;
      orderNumber?: string;
      platform?: MessagingPlatform;
      unread?: boolean;
    }
  ) => {
    if (!activeStorefrontWorkspace) return;
    const store = activeStorefrontWorkspace.store;
    const slug = sanitizeUsername(store.username);
    setBuyerCart(nextItems);
    try {
      localStorage.setItem(`stora_buyer_cart_items_${slug}`, JSON.stringify(nextItems));
    } catch {
      // Ignore storage failures
    }

    const cartId = storageAdapter.getOrCreateBuyerCartId(slug);
    const prof = options?.profile ?? buyerProfile;
    const ctx = getClientAnalyticsContext();
    const buyerLocation = [ctx.city, ctx.country].filter(Boolean).join(', ');
    const patch = {
      id: cartId,
      currency: store.currency,
      items: nextItems,
      lastAction,
      status: options?.status,
      unread: options?.unread ?? true,
      orderNumber: options?.orderNumber,
      customerName: prof.customerName,
      customerPhone: prof.customerPhone,
      customerAddress: prof.customerAddress,
      buyerLocation: buyerLocation || undefined,
      buyerDevice: ctx.device,
      buyerSource: ctx.source,
      note: prof.note,
      platform: options?.platform,
    };

    const localRes = storageAdapter.upsertPublicCart(activeStorefrontWorkspace.ownerId, patch);
    if (localRes) {
      setPublicWorkspace(localRes.workspace);
      if (user?.id === localRes.workspace.ownerId) setWorkspace(localRes.workspace);
    } else if (user?.id === activeStorefrontWorkspace.ownerId) {
      updateWorkspace((curr) => ({
        ...curr,
        trackedCarts: upsertTrackedCart(curr.trackedCarts ?? [], {
          ...patch,
          storeUsername: store.username,
        }).carts,
      }));
    }
    void syncTrackedCartToServer(store.username, patch);
  };

  const handleAddToCart = (product: Product, quantity = 1) => {
    if (!activeStorefrontWorkspace) return;
    const qtyToAdd = Math.max(1, Math.floor(quantity));
    const unitPrice = product.salePrice ?? product.price;
    const cover = getProductCoverImageUrl(product);
    const existing = buyerCart.find((i) => i.productId === product.id);
    const nextItems = existing
      ? buyerCart.map((i) =>
          i.productId === product.id
            ? {...i, quantity: Math.min(99, i.quantity + qtyToAdd), unitPrice}
            : i
        )
      : [
          ...buyerCart,
          {
            productId: product.id,
            name: product.name,
            unitPrice,
            originalPrice: product.price,
            image: cover.url,
            category: product.category || 'General',
            quantity: qtyToAdd,
          },
        ];

    persistAndSyncBuyerCart(nextItems, `Added ${qtyToAdd}× ${product.name}`, {
      status: 'active',
      unread: true,
    });

    const ctx = getClientAnalyticsContext(product);
    const eventId = createEntityId('evt');
    const updated = storageAdapter.recordPublicEvent(activeStorefrontWorkspace.ownerId, {
      id: eventId,
      type: 'cart_add',
      productId: product.id,
      ...ctx,
    });
    if (updated) {
      setPublicWorkspace(updated);
      if (user?.id === updated.ownerId) setWorkspace(updated);
    }
    void pushPublicAnalyticsEvent(activeStorefrontWorkspace.store.username, {
      id: eventId,
      type: 'cart_add',
      productId: product.id,
      ...ctx,
    });
    showToast(`Added “${product.name}” to cart`);
  };

  const handleUpdateCartQty = (productId: string, nextQty: number) => {
    const target = buyerCart.find((i) => i.productId === productId);
    if (!target) return;
    if (nextQty <= 0) {
      handleRemoveCartItem(productId);
      return;
    }
    const nextItems = buyerCart.map((i) =>
      i.productId === productId ? {...i, quantity: Math.min(99, nextQty)} : i
    );
    persistAndSyncBuyerCart(nextItems, `Updated ${target.name} qty to ${nextQty}`, {
      status: 'active',
      unread: false,
    });
  };

  const handleRemoveCartItem = (productId: string) => {
    const target = buyerCart.find((i) => i.productId === productId);
    const nextItems = buyerCart.filter((i) => i.productId !== productId);
    persistAndSyncBuyerCart(
      nextItems,
      target ? `Removed ${target.name}` : 'Removed item',
      {status: nextItems.length === 0 ? 'cleared' : 'active', unread: false}
    );
  };

  const handleClearCart = () => {
    persistAndSyncBuyerCart([], 'Cleared cart', {status: 'cleared', unread: false});
    showToast('Cart cleared', 'info');
  };

  const handleUpdateBuyerProfile = (next: BuyerProfile) => {
    setBuyerProfile(next);
    if (activeStoreSlug) {
      storageAdapter.saveBuyerProfile(activeStoreSlug, next);
    }
  };

  const handleSendCartOrder = (profile: BuyerProfile) => {
    if (!activeStorefrontWorkspace || buyerCart.length === 0) return;
    const store = activeStorefrontWorkspace.store;
    const activeChannel = getActiveDmChannel(store);
    if (!activeChannel) {
      showToast('Seller has not connected a DM link yet.', 'info');
      return;
    }
    const orderNumber = `ORD-${Date.now().toString().slice(-5)}`;
    const itemsSnapshot = [...buyerCart];
    persistAndSyncBuyerCart(itemsSnapshot, `Sent order ${orderNumber}`, {
      status: 'sent',
      profile,
      orderNumber,
      platform: activeChannel.platform,
      unread: true,
    });

    const ctx = getClientAnalyticsContext();
    const eventId = createEntityId('evt');
    storageAdapter.recordPublicEvent(activeStorefrontWorkspace.ownerId, {
      id: eventId,
      type: 'order_sent',
      platform: activeChannel.platform,
      ...ctx,
    });
    void pushPublicAnalyticsEvent(store.username, {
      id: eventId,
      type: 'order_sent',
      platform: activeChannel.platform,
      ...ctx,
    });

    const origin = window.location.origin;
    if (activeChannel.platform === 'whatsapp') {
      const url = buildWhatsAppCartOrderUrl({
        phone: activeChannel.link,
        storeName: store.name || store.username,
        storeUsername: store.username,
        orderNumber,
        items: itemsSnapshot,
        currency: store.currency,
        customerName: profile.customerName,
        customerPhone: profile.customerPhone,
        customerAddress: profile.customerAddress,
        note: profile.note,
        origin,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
      showToast('Order sent — opening WhatsApp');
    } else {
      const receipt = buildWhatsAppCartOrderMessage({
        storeName: store.name || store.username,
        storeUsername: store.username,
        orderNumber,
        items: itemsSnapshot,
        currency: store.currency,
        customerName: profile.customerName,
        customerPhone: profile.customerPhone,
        customerAddress: profile.customerAddress,
        note: profile.note,
        origin,
      });
      void navigator.clipboard?.writeText(receipt).catch(() => {});
      const dmUrl = getPlatformUrl({
        platform: activeChannel.platform,
        handle: activeChannel.link,
      });
      if (dmUrl) window.open(dmUrl, '_blank', 'noopener,noreferrer');
      showToast(
        activeChannel.platform === 'instagram'
          ? 'Order summary copied — opening Instagram DM'
          : 'Order summary copied — opening Facebook DM'
      );
    }

    // Clear buyer cart after sending so they start fresh next time
    setBuyerCart([]);
    try {
      localStorage.removeItem(`stora_buyer_cart_items_${sanitizeUsername(store.username)}`);
    } catch {
      // Ignore storage failures
    }
  };

  const openOwnerStorefront = () => {
    if (!workspace) return;
    const cleanSlug = sanitizeUsername(workspace.store.username);
    const ctx = getClientAnalyticsContext();
    const eventId = createEntityId('evt');
    const updated = storageAdapter.recordPublicEvent(workspace.ownerId, {
      id: eventId,
      type: 'store_visit',
      ...ctx,
    });
    if (updated) {
      setWorkspace(updated);
      setPublicWorkspace(updated);
    } else {
      setPublicWorkspace(workspace);
    }
    if (cleanSlug) {
      window.history.pushState({}, '', `/${encodeURIComponent(cleanSlug)}`);
      void pushPublicAnalyticsEvent(cleanSlug, {id: eventId, type: 'store_visit', ...ctx});
    }
    setMissingStoreUsername(null);
    setInitialProductId(null);
    setView('storefront');
  };

  const handleProductView = (product: Product) => {
    if (!activeStorefrontWorkspace) return;
    const ctx = getClientAnalyticsContext(product);
    const eventId = createEntityId('evt');
    const updated = storageAdapter.recordPublicEvent(
      activeStorefrontWorkspace.ownerId,
      {id: eventId, type: 'product_view', productId: product.id, ...ctx}
    );
    if (updated) {
      setPublicWorkspace(updated);
      if (user?.id === updated.ownerId) setWorkspace(updated);
    }
    void pushPublicAnalyticsEvent(activeStorefrontWorkspace.store.username, {
      id: eventId,
      type: 'product_view',
      productId: product.id,
      ...ctx,
    });
  };

  const handleChatToBuy = (
    product: Product,
    platform: MessagingPlatform,
    quantity: number = 1
  ) => {
    if (!activeStorefrontWorkspace) return;
    const store = activeStorefrontWorkspace.store;
    const activeChannel = getActiveDmChannel(store);
    const effectivePlatform = activeChannel?.platform ?? platform;
    const dmLink = activeChannel?.link ?? '';
    const ctx = getClientAnalyticsContext(product);
    const eventId = createEntityId('evt');

    const updated = storageAdapter.recordPublicEvent(
      activeStorefrontWorkspace.ownerId,
      {
        id: eventId,
        type: 'chat_click',
        productId: product.id,
        platform: effectivePlatform,
        ...ctx,
      }
    );
    if (updated) {
      setPublicWorkspace(updated);
      if (user?.id === updated.ownerId) setWorkspace(updated);
    }
    void pushPublicAnalyticsEvent(store.username, {
      id: eventId,
      type: 'chat_click',
      productId: product.id,
      platform: effectivePlatform,
      ...ctx,
    });

    if (!dmLink) {
      showToast('Seller has not connected a DM link yet.', 'info');
      return;
    }

    const origin = window.location.origin;
    if (effectivePlatform === 'whatsapp') {
      const url = buildWhatsAppProductUrl({
        phone: dmLink,
        product,
        storeUsername: store.username,
        currency: store.currency,
        origin,
        quantity,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
      showToast('Opening WhatsApp with your message');
    } else if (effectivePlatform === 'instagram') {
      const url = getPlatformUrl({
        platform: 'instagram',
        handle: dmLink,
      });
      if (url) {
        window.open(url, '_blank', 'noopener,noreferrer');
        showToast('Opening Instagram DM');
      }
    } else {
      const url = getPlatformUrl({
        platform: 'messenger',
        handle: dmLink,
      });
      if (url) {
        window.open(url, '_blank', 'noopener,noreferrer');
        showToast('Opening Facebook DM');
      }
    }
  };

  // ==========================================
  // VIEW ROUTING
  // ==========================================
  return (
    <MotionConfig reducedMotion="user">
      <OfflineIndicator />
      <Toast toast={toast} elevated={view === 'storefront'} />

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={view}
          initial={{opacity: 0, y: 12, scale: 0.992}}
          animate={{opacity: 1, y: 0, scale: 1}}
          exit={{opacity: 0, y: -8, scale: 0.995}}
          transition={{duration: 0.28, ease: [0.22, 1, 0.36, 1]}}
          className="min-h-screen"
        >
          {view === 'landing' && (
            <LandingView
              isSignedIn={Boolean(user)}
              onSignIn={() => {
                setAuthMode('login');
                setView('auth');
              }}
              onSignUp={() => {
                setAuthMode('signup');
                setView('auth');
              }}
              onOpenPricing={() => setView('pricing')}
              onSelectPlan={handleSelectPlan}
              onOpenDashboard={() =>
                setView(workspace?.onboardingCompleted ? 'dashboard' : 'onboarding')
              }
            />
          )}

          {view === 'pricing' && (
            <PricingView
              currentSubscription={workspace?.subscription}
              userId={user?.id}
              userEmail={user?.email}
              storeUsername={workspace?.store.username}
              isSignedIn={Boolean(user)}
              continueLabel={
                workspace?.onboardingCompleted ? 'Open Dashboard' : 'Continue Setup'
              }
              onContinue={
                workspace
                  ? () =>
                      setView(workspace.onboardingCompleted ? 'dashboard' : 'onboarding')
                  : undefined
              }
              onBack={() =>
                setView(
                  user
                    ? workspace?.onboardingCompleted
                      ? 'dashboard'
                      : 'onboarding'
                    : 'landing'
                )
              }
              onSelectPlan={handleSelectPlan}
              onSubscriptionActivated={handleSubscriptionActivated}
              onOpenAuth={() => {
                setAuthMode('login');
                setView('auth');
              }}
              onToast={showToast}
            />
          )}

          {view === 'auth' && (
            <AuthView
              initialMode={authMode}
              preferredPlan={preferredPlan}
              onBack={() => setView('landing')}
              onAuthenticated={handleAuthenticated}
            />
          )}

          {view === 'onboarding' && user && workspace && (
            <OnboardingView
              ownerId={user.id}
              initialStore={workspace.store}
              onComplete={handleOnboardingComplete}
            />
          )}

          {view === 'storefront' &&
            (loadingPublicStore ? (
              <div className="min-h-screen bg-[#fbfbfd] dark:bg-[#09090b] flex items-center justify-center p-6">
                <div className="flex flex-col items-center gap-3 text-[#6e6e73] dark:text-[#a1a1aa]">
                  <Loader2 className="w-6 h-6 animate-spin text-[#0071e3]" />
                  <p className="text-sm font-medium">Opening live store…</p>
                </div>
              </div>
            ) : missingStoreUsername ? (
              <div className="min-h-screen bg-[#fbfbfd] dark:bg-[#09090b] flex items-center justify-center p-6">
                <div className="max-w-sm w-full bg-white dark:bg-[#18181b] rounded-3xl p-8 border border-black/[0.06] dark:border-white/[0.08] text-center shadow-sm">
                  <div className="w-14 h-14 rounded-full bg-[#f5f5f7] dark:bg-[#27272a] text-[#86868b] dark:text-[#a1a1aa] flex items-center justify-center mx-auto mb-4">
                    <Package className="w-6 h-6" />
                  </div>
                  <h1 className="text-xl font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    Store not found
                  </h1>
                  <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] mt-1.5 mb-6">
                    No published storefront matches “{missingStoreUsername}” yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      window.history.replaceState({}, '', '/');
                      setMissingStoreUsername(null);
                      setView(user ? 'dashboard' : 'landing');
                    }}
                    className="w-full min-h-[46px] py-2.5 rounded-full bg-[#0071e3] text-white text-sm font-medium"
                  >
                    Go to Stora
                  </button>
                </div>
              </div>
            ) : activeStorefrontWorkspace ? (
              <StorefrontView
                store={activeStorefrontWorkspace.store}
                categories={activeStorefrontWorkspace.categories}
                products={activeStorefrontWorkspace.products}
                cartItems={buyerCart}
                buyerProfile={buyerProfile}
                isOwnerPreview={isOwnerPreview}
                initialProductId={initialProductId}
                onBackToDashboard={
                  isOwnerPreview
                    ? () => {
                        window.history.replaceState({}, '', '/');
                        setView('dashboard');
                      }
                    : undefined
                }
                onProductView={handleProductView}
                onAddToCart={handleAddToCart}
                onUpdateCartQty={handleUpdateCartQty}
                onRemoveCartItem={handleRemoveCartItem}
                onClearCart={handleClearCart}
                onUpdateBuyerProfile={handleUpdateBuyerProfile}
                onSendCartOrder={handleSendCartOrder}
                onChatToBuy={handleChatToBuy}
                onToast={showToast}
              />
            ) : null)}

          {view === 'dashboard' && user && workspace && (
            <DashboardView
              user={user}
              workspace={workspace}
              activeTab={dashboardTab}
              onChangeTab={setDashboardTab}
              onUpdateStore={handleUpdateStore}
              onSaveProduct={handleSaveProduct}
              onDeleteProduct={handleDeleteProduct}
              onToggleProductAvailability={handleToggleProductAvailability}
              onAddCategory={handleAddCategory}
              onRenameCategory={handleRenameCategory}
              onDeleteCategory={handleDeleteCategory}
              onUpdateCartStatus={handleUpdateCartStatus}
              onMarkAllCartsRead={handleMarkAllCartsRead}
              onUpdateProfileName={handleUpdateProfileName}
              onOpenStorefront={openOwnerStorefront}
              onOpenPricing={() => setView('pricing')}
              onSignOut={handleSignOut}
              onToast={showToast}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </MotionConfig>
  );
}
