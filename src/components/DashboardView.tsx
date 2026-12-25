import {useMemo, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {
  ArrowUpRight,
  Bell,
  BellRing,
  Calendar,
  Check,
  CheckCheck,
  Edit3,
  ExternalLink,
  Film,
  ImagePlus,
  Images,
  LayoutGrid,
  LogOut,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Package,
  Plus,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Store,
  Tag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {StoraLogo} from './StoraLogo';
import {ProductImage} from './ProductImage';
import {ProductModal} from './ProductModal';
import {ShareStoreSheet} from './ShareStoreSheet';
import {ConfirmModal} from './ConfirmModal';
import {APPLE_EASE, APPLE_SPRING, tapSpringProps} from './AppleMotion';
import {PWAInstallButton} from './PWAControls';
import {CustomDomainCard} from './CustomDomainCard';
import {ThemeToggle} from './ThemeToggle';
import {LiveGlobeCard} from './LiveGlobeCard';
import {readAndCompressImage} from '../utils/imageHelpers';
import {
  aggregateDailyAnalytics,
  buildSingleChannelStorePatch,
  computeLiveAnalytics,
  DM_CHANNEL_OPTIONS,
  formatCurrency,
  formatEventLocation,
  formatRelativeTime,
  getActiveDmChannel,
  getDmChannelMeta,
  getProductCoverImageUrl,
  sanitizeUsername,
  summarizeAnalytics,
  validateDmLink,
} from '../utils/storeLogic';
import {
  getNotificationPermission,
  requestSellerPushNotifications,
} from '../services/pushNotifications';
import {storageAdapter} from '../services/storageAdapter';
import {
  CURRENCY_OPTIONS,
  type CartSessionStatus,
  type Category,
  type DashboardTab,
  type MediaItem,
  type MessagingPlatform,
  type Product,
  type SellerWorkspaceData,
  type StoreProfile,
  type UserAccount,
} from '../types';

interface DashboardViewProps {
  user: UserAccount;
  workspace: SellerWorkspaceData;
  activeTab: DashboardTab;
  onChangeTab: (tab: DashboardTab) => void;
  onUpdateStore: (partial: Partial<StoreProfile>) => void;
  onSaveProduct: (data: {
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
  }) => void;
  onDeleteProduct: (id: string) => void;
  onToggleProductAvailability: (id: string) => void;
  onAddCategory: (name: string) => Category | null;
  onRenameCategory: (id: string, nextName: string) => void;
  onDeleteCategory: (id: string) => void;
  onUpdateCartStatus: (cartId: string, status: CartSessionStatus) => void;
  onMarkAllCartsRead: () => void;
  onUpdateProfileName: (fullName: string) => void;
  onOpenStorefront: () => void;
  onOpenPricing: () => void;
  onSignOut: () => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const BANNER_SWATCHES = ['#1d1d1f', '#0f3d2e', '#1e3a5f', '#4a2c2a', '#2c2c34'];
const ACCENT_SWATCHES = ['#0071e3', '#1d1d1f', '#25D366', '#af52de', '#ff9500'];

const NAV_ITEMS: Array<{
  id: DashboardTab;
  label: string;
  icon: typeof LayoutGrid;
}> = [
  {id: 'overview', label: 'Overview', icon: LayoutGrid},
  {id: 'store', label: 'My Store', icon: Store},
  {id: 'products', label: 'Products', icon: Package},
  {id: 'categories', label: 'Categories', icon: Tag},
  {id: 'carts', label: 'Carts', icon: ShoppingBag},
  {id: 'profile', label: 'Profile', icon: User},
];

const PLATFORM_LABELS: Record<MessagingPlatform, string> = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram DM',
  messenger: 'Facebook DM',
};

export function DashboardView({
  user,
  workspace,
  activeTab,
  onChangeTab,
  onUpdateStore,
  onSaveProduct,
  onDeleteProduct,
  onToggleProductAvailability,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onUpdateCartStatus,
  onMarkAllCartsRead,
  onUpdateProfileName,
  onOpenStorefront,
  onOpenPricing,
  onSignOut,
  onToast,
}: DashboardViewProps) {
  const {store, categories, products, analyticsEvents, trackedCarts = [], subscription} = workspace;
  const unreadCartsCount = trackedCarts.filter((c) => c.unread).length;
  const [profileNameDraft, setProfileNameDraft] = useState(user.fullName);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [shareOpen, setShareOpen] = useState(false);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission()
  );
  const [enablingPush, setEnablingPush] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'product' | 'category';
    id: string;
    label: string;
  } | null>(null);

  // Store Builder local form state synced cleanly
  const logoInputRef = useRef<HTMLInputElement>(null);
  const initialDmChannel = getActiveDmChannel(store);
  const [storeDraft, setStoreDraft] = useState<StoreProfile>(store);
  const [dmPlatformDraft, setDmPlatformDraft] = useState<MessagingPlatform>(
    initialDmChannel?.platform ?? 'whatsapp'
  );
  const [dmLinkDraft, setDmLinkDraft] = useState<string>(initialDmChannel?.link ?? '');
  const [categoryInput, setCategoryInput] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');

  // Keep draft aligned when switching to My Store or Profile
  const syncStoreTab = (tab: DashboardTab) => {
    if (tab === 'store') {
      setStoreDraft(store);
      const nextChannel = getActiveDmChannel(store);
      setDmPlatformDraft(nextChannel?.platform ?? 'whatsapp');
      setDmLinkDraft(nextChannel?.link ?? '');
    } else if (tab === 'profile') {
      setProfileNameDraft(user.fullName);
    }
    onChangeTab(tab);
  };

  const userInitials = (user.fullName || user.email || 'U')
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const analyticsSummary = useMemo(
    () => summarizeAnalytics(analyticsEvents),
    [analyticsEvents]
  );
  const liveAnalytics = useMemo(
    () => computeLiveAnalytics(analyticsEvents),
    [analyticsEvents]
  );
  const dailyTrend = useMemo(
    () => aggregateDailyAnalytics(analyticsEvents, 7),
    [analyticsEvents]
  );
  const maxDailyTotal = useMemo(
    () =>
      Math.max(
        1,
        ...dailyTrend.map((d) => Math.max(d.visits, d.views, d.clicks))
      ),
    [dailyTrend]
  );
  const channelRows = useMemo(() => {
    const raw = [
      {id: 'whatsapp', label: 'WhatsApp', value: analyticsSummary.whatsappClicks, color: '#25D366'},
      {id: 'instagram', label: 'Instagram DM', value: analyticsSummary.instagramClicks, color: '#E1306C'},
      {id: 'messenger', label: 'Facebook DM', value: analyticsSummary.messengerClicks, color: '#0084FF'},
    ];
    const total = raw.reduce((sum, r) => sum + r.value, 0);
    return {total, rows: raw};
  }, [analyticsSummary]);
  const topClickedProducts = useMemo(
    () => [...products].filter((p) => p.clicks > 0).sort((a, b) => b.clicks - a.clicks).slice(0, 5),
    [products]
  );

  const handleEnablePushAlerts = async () => {
    setEnablingPush(true);
    try {
      const result = await requestSellerPushNotifications(store.username, user.id);
      setNotifPermission(result.status);
      onToast(result.message, result.status === 'granted' ? 'success' : 'info');
    } catch {
      onToast('Could not enable push alerts on this device.', 'info');
    } finally {
      setEnablingPush(false);
    }
  };

  const handleSaveStoreForm = (e: FormEvent) => {
    e.preventDefault();
    const cleanUsername = sanitizeUsername(storeDraft.username);
    if (!storeDraft.name.trim()) {
      onToast('Store name is required.', 'error');
      return;
    }
    if (cleanUsername.length < 3) {
      onToast('Store username must be at least 3 characters.', 'error');
      return;
    }
    if (!storageAdapter.isUsernameAvailable(cleanUsername, user.id)) {
      onToast('That store username is already taken.', 'error');
      return;
    }
    const dmError = validateDmLink(dmPlatformDraft, dmLinkDraft);
    if (dmError) {
      onToast(dmError, 'error');
      return;
    }
    const channelPatch = buildSingleChannelStorePatch(dmPlatformDraft, dmLinkDraft);
    onUpdateStore({
      ...storeDraft,
      name: storeDraft.name.trim(),
      username: cleanUsername,
      logoText: storeDraft.name.trim().slice(0, 1).toUpperCase(),
      description: storeDraft.description.trim(),
      location: storeDraft.location.trim(),
      businessHours: storeDraft.businessHours.trim(),
      ...channelPatch,
    });
    setStoreDraft((prev) => ({...prev, ...channelPatch}));
    setDmLinkDraft(
      channelPatch.whatsapp || channelPatch.instagram || channelPatch.messenger || ''
    );
    onToast('Store settings saved');
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readAndCompressImage(file, 400, 0.85);
      setStoreDraft((prev) => ({...prev, logoUrl: dataUrl}));
      onToast('Logo ready — tap Save Changes');
    } catch (err: unknown) {
      onToast(err instanceof Error ? err.message : 'Logo upload failed.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleAddCategorySubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = categoryInput.trim();
    if (!trimmed) return;
    if (categories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      onToast('That category already exists.', 'error');
      return;
    }
    onAddCategory(trimmed);
    setCategoryInput('');
  };

  const displayName = store.name.trim() || 'My Store';
  const currentTitle =
    NAV_ITEMS.find((item) => item.id === activeTab)?.label ?? 'Dashboard';

  const setupSteps = [
    {
      label: 'Set up your store profile',
      done: Boolean(store.name.trim() && store.username.trim()),
      action: () => syncStoreTab('store'),
    },
    {
      label: 'Connect your DM link',
      done: Boolean(getActiveDmChannel(store)),
      action: () => syncStoreTab('store'),
    },
    {
      label: 'Add your first product',
      done: products.length > 0,
      action: () => {
        setEditingProduct(null);
        setProductModalOpen(true);
      },
    },
    {
      label: 'Share your storefront link',
      done: analyticsSummary.storeVisits > 0,
      action: () => setShareOpen(true),
    },
  ];
  const setupCompleteCount = setupSteps.filter((s) => s.done).length;

  return (
    <div className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] dark:bg-[#09090b] dark:text-[#f5f5f7] flex transition-colors duration-200">
      {/* Desktop Collapsible Sidebar (macOS / iCloud Style) */}
      <aside
        className={`hidden md:flex flex-col sticky top-0 h-screen bg-white dark:bg-[#121215] border-r border-black/[0.06] dark:border-white/[0.08] shrink-0 transition-[width] duration-200 overflow-hidden ${
          sidebarOpen ? 'w-64' : 'w-[76px]'
        }`}
      >
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-black/[0.05] dark:border-white/[0.08]">
          <StoraLogo size={30} />
          {sidebarOpen && (
            <>
              <span className="font-semibold text-base tracking-tight truncate">
                Stora
              </span>
            </>
          )}
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Dashboard navigation">
          {NAV_ITEMS.filter((i) => i.id !== 'profile').map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const badge = item.id === 'carts' ? unreadCartsCount : 0;
            return (
              <motion.button
                key={item.id}
                type="button"
                whileTap={{scale: 0.97}}
                onClick={() => syncStoreTab(item.id)}
                title={!sidebarOpen ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                className={`relative w-full flex items-center ${
                  sidebarOpen ? 'justify-between px-3.5' : 'justify-center px-0'
                } py-2.5 min-h-[42px] rounded-xl text-sm font-medium transition-colors z-10 ${
                  active
                    ? 'text-white'
                    : 'text-[#424245] hover:bg-[#f5f5f7] dark:text-[#d4d4d8] dark:hover:bg-white/[0.08]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="dashboardSidebarActive"
                    transition={APPLE_SPRING}
                    className="absolute inset-0 rounded-xl bg-[#0071e3] shadow-sm -z-10"
                  />
                )}
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  {sidebarOpen && <span className="truncate">{item.label}</span>}
                </span>
                {badge > 0 && sidebarOpen && (
                  <span
                    className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold inline-flex items-center justify-center tabular-nums ${
                      active ? 'bg-white text-[#0071e3]' : 'bg-[#ff3b30] text-white'
                    }`}
                  >
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}
              </motion.button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-black/[0.05] dark:border-white/[0.08] space-y-2.5">
          {sidebarOpen && <PWAInstallButton />}
          <button
            type="button"
            onClick={onOpenStorefront}
            title={!sidebarOpen ? 'View Live Store' : undefined}
            className="w-full min-h-[40px] flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-xs font-medium transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            {sidebarOpen && <span>View Live Store</span>}
          </button>

          {/* Desktop Profile Card */}
          <button
            type="button"
            onClick={() => syncStoreTab('profile')}
            title={!sidebarOpen ? `${user.fullName} — Profile` : undefined}
            className={`w-full flex items-center ${
              sidebarOpen ? 'gap-2.5 p-2.5' : 'justify-center p-2'
            } rounded-2xl border transition-colors text-left ${
              activeTab === 'profile'
                ? 'bg-[#0071e3]/10 border-[#0071e3]/40 dark:bg-[#0071e3]/20'
                : 'bg-[#fbfbfd] hover:bg-[#f5f5f7] border-black/[0.06] dark:bg-white/[0.04] dark:hover:bg-white/[0.08] dark:border-white/[0.08]'
            }`}
          >
            <span className="w-9 h-9 rounded-full bg-gradient-to-br from-[#0071e3] to-[#5856d6] text-white text-xs font-semibold flex items-center justify-center shrink-0 shadow-sm">
              {userInitials}
            </span>
            {sidebarOpen && (
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                  {user.fullName}
                </span>
                <span className="block text-[11px] text-[#6e6e73] dark:text-[#a1a1aa] truncate">
                  {user.email}
                </span>
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            title={!sidebarOpen ? 'Sign Out' : undefined}
            className="w-full min-h-[38px] flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-medium text-[#ff3b30] hover:bg-[#ff3b30]/10 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            {sidebarOpen && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-14 sm:h-16 bg-white/85 dark:bg-[#121215]/85 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.08] px-3.5 sm:px-6 flex items-center justify-between gap-2 sm:gap-3 sticky top-0 z-30 pt-safe">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((prev) => !prev)}
              aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
              className="hidden md:flex p-2 rounded-lg hover:bg-[#f5f5f7] dark:hover:bg-white/[0.08] text-[#424245] dark:text-[#d4d4d8] transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="md:hidden shrink-0">
              <StoraLogo size={26} />
            </div>
            <h1 className="font-semibold text-base sm:text-lg truncate">
              {currentTitle}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ThemeToggle />
            <motion.button
              type="button"
              {...tapSpringProps}
              onClick={() => setShareOpen(true)}
              aria-label="Share store link"
              className="min-h-[36px] sm:min-h-[38px] px-2.5 sm:px-3.5 py-1.5 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Share Store</span>
            </motion.button>
            <motion.button
              type="button"
              {...tapSpringProps}
              onClick={() => {
                setEditingProduct(null);
                setProductModalOpen(true);
              }}
              className="min-h-[36px] sm:min-h-[38px] px-3 sm:px-4 py-1.5 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors shadow-sm whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                Add<span className="hidden sm:inline"> Product</span>
              </span>
            </motion.button>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="md:hidden w-9 h-9 rounded-full bg-[#ff3b30]/10 text-[#ff3b30] flex items-center justify-center shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="p-4 sm:p-8 max-w-6xl w-full mx-auto flex-1 pb-28 md:pb-10">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={{opacity: 0, y: 12, scale: 0.992}}
              animate={{opacity: 1, y: 0, scale: 1}}
              exit={{opacity: 0, y: -8, scale: 0.995}}
              transition={{duration: 0.24, ease: APPLE_EASE}}
            >
          {/* OVERVIEW — Shopify Live View Style */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Top Real-time Push Notification Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white dark:bg-[#18181b] border border-black/[0.06] dark:border-white/[0.08] shadow-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      notifPermission === 'granted'
                        ? 'bg-[#34c759]/15 text-[#248a3d] dark:text-[#34c759]'
                        : 'bg-[#8b5cf6]/12 text-[#7c3aed] dark:text-[#a78bfa]'
                    }`}
                  >
                    {notifPermission === 'granted' ? (
                      <BellRing className="w-4 h-4" />
                    ) : (
                      <Bell className="w-4 h-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                      {notifPermission === 'granted'
                        ? 'Chat to Buy push alerts are active'
                        : 'Get real-time Chat to Buy alerts'}
                    </p>
                    <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] truncate">
                      {notifPermission === 'granted'
                        ? 'Instant notifications when shoppers tap Chat to Buy on web or mobile.'
                        : 'Instant push notifications on PC, web, and mobile apps when a buyer taps Chat to Buy.'}
                    </p>
                  </div>
                </div>
                {notifPermission !== 'granted' && (
                  <button
                    type="button"
                    disabled={enablingPush}
                    onClick={() => void handleEnablePushAlerts()}
                    className="min-h-[38px] px-4 py-1.5 rounded-full bg-[#1d1d1f] hover:bg-black dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0 disabled:opacity-60"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    {enablingPush ? 'Enabling…' : 'Enable Push Alerts'}
                  </button>
                )}
              </div>

              {/* Shopify Live View Dotted Globe + 2x2 KPIs + Customer Behavior */}
              <LiveGlobeCard analytics={liveAnalytics} />

              {/* Getting Started Checklist (shown until completed) */}
              {setupCompleteCount < setupSteps.length && (
                <section className="bg-white dark:bg-[#18181b] p-5 sm:p-6 rounded-3xl border border-black/[0.06] dark:border-white/[0.08] shadow-sm">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="font-semibold text-base text-[#1d1d1f] dark:text-[#f5f5f7]">
                        Get your store ready
                      </h2>
                      <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] mt-0.5 tabular-nums">
                        {setupCompleteCount} of {setupSteps.length} completed
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {setupSteps.map((step) => (
                      <button
                        key={step.label}
                        type="button"
                        onClick={step.action}
                        className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#fbfbfd] hover:bg-[#f5f5f7] dark:bg-[#121215] dark:hover:bg-white/[0.06] border border-black/[0.05] dark:border-white/[0.08] text-left transition-colors min-h-[48px]"
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                              step.done
                                ? 'bg-[#34c759] text-white'
                                : 'border border-black/20 dark:border-white/25 bg-white dark:bg-[#18181b]'
                            }`}
                          >
                            {step.done && <Check className="w-3 h-3" />}
                          </span>
                          <span
                            className={`text-sm truncate ${
                              step.done
                                ? 'text-[#6e6e73] dark:text-[#a1a1aa] line-through'
                                : 'text-[#1d1d1f] dark:text-[#f5f5f7] font-medium'
                            }`}
                          >
                            {step.label}
                          </span>
                        </span>
                        {!step.done && (
                          <ArrowUpRight className="w-4 h-4 text-[#86868b] dark:text-[#a1a1aa] shrink-0" />
                        )}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* 7-Day Store Analytics Trend */}
              <section className="bg-white dark:bg-[#18181b] p-5 sm:p-6 rounded-3xl border border-black/[0.06] dark:border-white/[0.08] shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                  <div>
                    <h2 className="font-semibold text-base text-[#1d1d1f] dark:text-[#f5f5f7]">
                      Last 7 days
                    </h2>
                    <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa]">
                      Store visits, product views, and Chat to Buy clicks
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-medium text-[#6e6e73] dark:text-[#a1a1aa]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#38bdf8]" />
                      Visits
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#0071e3]" />
                      Views
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#8b5cf6]" />
                      Chat to Buy
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-2 sm:gap-3 items-end h-36">
                  {dailyTrend.map((point) => (
                    <div key={point.dateKey} className="flex flex-col items-center gap-2 h-full justify-end">
                      <div className="w-full flex items-end justify-center gap-1 flex-1 min-h-[80px]">
                        <div
                          title={`${point.visits} visits`}
                          className="w-2 sm:w-2.5 rounded-t-full bg-[#38bdf8] transition-all"
                          style={{height: `${Math.max(4, Math.round((point.visits / maxDailyTotal) * 100))}%`}}
                        />
                        <div
                          title={`${point.views} product views`}
                          className="w-2 sm:w-2.5 rounded-t-full bg-[#0071e3] transition-all"
                          style={{height: `${Math.max(4, Math.round((point.views / maxDailyTotal) * 100))}%`}}
                        />
                        <div
                          title={`${point.clicks} Chat to Buy clicks`}
                          className="w-2 sm:w-2.5 rounded-t-full bg-[#8b5cf6] transition-all"
                          style={{height: `${Math.max(4, Math.round((point.clicks / maxDailyTotal) * 100))}%`}}
                        />
                      </div>
                      <span className="text-[11px] text-[#6e6e73] dark:text-[#a1a1aa] font-medium">
                        {point.day}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6">
                <div className="lg:col-span-2 bg-white dark:bg-[#18181b] p-5 sm:p-6 rounded-3xl border border-black/[0.06] dark:border-white/[0.08] shadow-sm space-y-6">
                  {/* Top Locations & Recent Click Activity */}
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-3.5">
                      <div>
                        <h2 className="font-semibold text-base">Recent clicks &amp; locations</h2>
                        <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa]">
                          Where shoppers visited and clicked Chat to Buy from
                        </p>
                      </div>
                      <span className="text-xs font-medium text-[#6e6e73] dark:text-[#a1a1aa] tabular-nums shrink-0">
                        {liveAnalytics.recentActivity.length} events
                      </span>
                    </div>

                    {liveAnalytics.recentActivity.length === 0 ? (
                      <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] py-3">
                        No clicks recorded yet. Share your store link to track buyer locations in real time.
                      </p>
                    ) : (
                      <div className="divide-y divide-black/[0.05] dark:divide-white/[0.08]">
                        {liveAnalytics.recentActivity.slice(0, 6).map((evt) => {
                          const isClick = evt.type === 'chat_click' || evt.type === 'order_sent';
                          return (
                            <div
                              key={evt.id}
                              className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span
                                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                    isClick
                                      ? 'bg-[#8b5cf6]/12 text-[#7c3aed] dark:text-[#a78bfa]'
                                      : 'bg-[#e0f2fe] dark:bg-[#0ea5e9]/20 text-[#0284c7] dark:text-[#38bdf8]'
                                  }`}
                                >
                                  {isClick ? (
                                    <MessageCircle className="w-4 h-4" />
                                  ) : (
                                    <MapPin className="w-4 h-4" />
                                  )}
                                </span>
                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                                    {isClick
                                      ? evt.productName
                                        ? `Chat to Buy · ${evt.productName}`
                                        : 'Chat to Buy click'
                                      : evt.type === 'product_view'
                                        ? evt.productName
                                          ? `Viewed ${evt.productName}`
                                          : 'Viewed product'
                                        : 'Visited storefront'}
                                  </p>
                                  <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1aa] truncate flex items-center gap-1.5">
                                    <span>{formatEventLocation(evt)}</span>
                                    {evt.device && (
                                      <span className="inline-flex items-center gap-0.5">
                                        · <Smartphone className="w-3 h-3" /> {evt.device}
                                      </span>
                                    )}
                                  </p>
                                </div>
                              </div>
                              <span className="text-[11px] text-[#86868b] dark:text-[#a1a1aa] whitespace-nowrap shrink-0 tabular-nums">
                                {formatRelativeTime(evt.timestamp)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Top Clicked Products */}
                  <div className="pt-5 border-t border-black/[0.06] dark:border-white/[0.08]">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="font-semibold text-sm text-[#1d1d1f] dark:text-[#f5f5f7]">
                        Top Clicked Products
                      </h3>
                      {products.length > 0 && (
                        <button
                          type="button"
                          onClick={() => syncStoreTab('products')}
                          className="text-xs font-medium text-[#0071e3] dark:text-[#66b0ff] hover:underline"
                        >
                          Manage Products
                        </button>
                      )}
                    </div>

                    {topClickedProducts.length === 0 ? (
                      <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] py-2">
                        Chat to Buy clicks per product appear here once shoppers interact with your catalog.
                      </p>
                    ) : (
                      <div className="divide-y divide-black/[0.05] dark:divide-white/[0.08]">
                        {topClickedProducts.map((p) => {
                          const cover = getProductCoverImageUrl(p);
                          return (
                            <div
                              key={p.id}
                              className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-9 h-9 rounded-xl overflow-hidden bg-[#f5f5f7] dark:bg-white/[0.08] shrink-0">
                                  <ProductImage
                                    src={cover.url}
                                    alt={p.name}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                                    {p.name}
                                  </p>
                                  <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1aa] tabular-nums">
                                    {p.views} views
                                  </p>
                                </div>
                              </div>
                              <span className="text-xs font-semibold text-[#8b5cf6] dark:text-[#a78bfa] tabular-nums shrink-0">
                                {p.clicks} clicks
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Column: Store Status + Channel Activity */}
                <div className="space-y-5">
                  <div className="bg-white dark:bg-[#18181b] p-5 sm:p-6 rounded-3xl border border-black/[0.06] dark:border-white/[0.08] shadow-sm flex flex-col justify-between">
                    <div>
                      <h2 className="font-semibold text-base mb-1">Store Status</h2>
                      <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] mb-5 truncate">{displayName}</p>
                      <div className="p-4 rounded-2xl bg-[#fbfbfd] dark:bg-[#121215] border border-black/[0.05] dark:border-white/[0.08] space-y-2.5 text-sm">
                        <div className="flex justify-between">
                          <span className="text-[#6e6e73] dark:text-[#a1a1aa]">Visibility</span>
                          <span
                            className={`font-medium ${
                              store.isPublished
                                ? 'text-[#248a3d] dark:text-[#34c759]'
                                : 'text-[#6e6e73] dark:text-[#a1a1aa]'
                            }`}
                          >
                            {store.isPublished ? 'Published' : 'Draft'}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#6e6e73] dark:text-[#a1a1aa]">Products</span>
                          <span className="font-medium tabular-nums">
                            {products.length} listed
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#6e6e73] dark:text-[#a1a1aa]">Categories</span>
                          <span className="font-medium tabular-nums">
                            {categories.length}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#6e6e73] dark:text-[#a1a1aa]">DM Channel</span>
                          <span className="font-medium">
                            {getActiveDmChannel(store)
                              ? PLATFORM_LABELS[getActiveDmChannel(store)!.platform]
                              : 'Not set'}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="mt-5 space-y-2.5">
                      <button
                        type="button"
                        onClick={onOpenStorefront}
                        className="w-full min-h-[46px] py-2.5 rounded-full bg-[#1d1d1f] hover:bg-black dark:bg-[#f5f5f7] dark:text-[#1d1d1f] dark:hover:bg-white text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                      >
                        Open Storefront
                        <ArrowUpRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShareOpen(true)}
                        className="w-full min-h-[42px] py-2 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-[#1d1d1f] dark:text-[#f5f5f7] text-xs font-medium flex items-center justify-center gap-1.5"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        Share Catalog Link
                      </button>
                      <button
                        type="button"
                        onClick={onSignOut}
                        className="md:hidden w-full min-h-[40px] py-2 rounded-full text-xs font-medium text-[#ff3b30] hover:bg-[#ff3b30]/10 flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Sign Out
                      </button>
                    </div>
                  </div>

                  <div className="bg-white dark:bg-[#18181b] p-5 rounded-3xl border border-black/[0.06] dark:border-white/[0.08] shadow-sm">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="font-semibold text-sm">DM Channel Clicks</h3>
                      <span className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] tabular-nums">
                        {channelRows.total}
                      </span>
                    </div>
                    {channelRows.total === 0 ? (
                      <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa]">
                        No Chat to Buy clicks recorded yet.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {channelRows.rows.map((row) => {
                          const pct =
                            channelRows.total > 0
                              ? Math.round((row.value / channelRows.total) * 100)
                              : 0;
                          return (
                            <div key={row.id} className="space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-medium flex items-center gap-1.5">
                                  <span
                                    className="w-2 h-2 rounded-full"
                                    style={{backgroundColor: row.color}}
                                  />
                                  {row.label}
                                </span>
                                <span className="text-[#6e6e73] dark:text-[#a1a1aa] tabular-nums">
                                  {row.value} · {pct}%
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-[#f5f5f7] dark:bg-white/[0.08] overflow-hidden">
                                <div
                                  className="h-full rounded-full"
                                  style={{width: `${pct}%`, backgroundColor: row.color}}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PRODUCTS */}
          {activeTab === 'products' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] tabular-nums">
                  {products.length} {products.length === 1 ? 'product' : 'products'} in your catalog
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingProduct(null);
                    setProductModalOpen(true);
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Product
                </button>
              </div>

              {products.length === 0 ? (
                <div className="bg-white dark:bg-[#18181b] rounded-3xl border border-black/[0.06] dark:border-white/[0.08] py-16 px-6 text-center shadow-sm">
                  <div className="w-16 h-16 rounded-full bg-[#f5f5f7] dark:bg-white/[0.08] text-[#86868b] dark:text-[#a1a1aa] flex items-center justify-center mx-auto mb-4">
                    <Package className="w-7 h-7 stroke-[1.5]" />
                  </div>
                  <h2 className="text-lg font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    No products yet
                  </h2>
                  <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] mt-1 max-w-sm mx-auto">
                    Add your first item with photos, videos, price, and description so customers can message you directly via Chat to Buy.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProduct(null);
                      setProductModalOpen(true);
                    }}
                    className="mt-5 min-h-[46px] px-6 py-2.5 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-sm font-medium inline-flex items-center gap-2"
                  >
                    <Plus className="w-4 h-4" />
                    Add First Product
                  </button>
                </div>
              ) : (
                <>
                  {/* Mobile native-style list */}
                  <div className="md:hidden bg-white dark:bg-[#18181b] rounded-3xl border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden shadow-sm">
                    {products.map((p) => (
                      <div key={p.id} className="p-4 flex items-center gap-3.5">
                        <div className="w-14 h-14 rounded-2xl overflow-hidden bg-[#f5f5f7] dark:bg-white/[0.08] shrink-0">
                          <ProductImage
                            src={p.image}
                            alt={p.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-sm text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                            {p.name}
                          </p>
                          <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] truncate">
                            {p.category || 'General'} ·{' '}
                            <span className="tabular-nums font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                              {formatCurrency(p.salePrice ?? p.price, store.currency)}
                            </span>
                          </p>
                          <button
                            type="button"
                            onClick={() => onToggleProductAvailability(p.id)}
                            className={`text-[11px] font-medium mt-1 ${
                              p.available ? 'text-[#248a3d] dark:text-[#34c759]' : 'text-[#86868b] dark:text-[#a1a1aa]'
                            }`}
                          >
                            {p.available ? 'Available' : 'Sold Out'} · Tap to toggle
                          </button>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            aria-label={`Edit ${p.name}`}
                            onClick={() => {
                              setEditingProduct(p);
                              setProductModalOpen(true);
                            }}
                            className="p-2.5 rounded-full hover:bg-[#f5f5f7] dark:hover:bg-white/[0.08] text-[#424245] dark:text-[#d4d4d8]"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${p.name}`}
                            onClick={() =>
                              setDeleteTarget({
                                type: 'product',
                                id: p.id,
                                label: p.name,
                              })
                            }
                            className="p-2.5 rounded-full hover:bg-red-50 dark:hover:bg-[#ff453a]/15 text-[#86868b] dark:text-[#a1a1aa] hover:text-[#ff3b30] dark:hover:text-[#ff6961]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block bg-white dark:bg-[#18181b] rounded-3xl border border-black/[0.06] dark:border-white/[0.08] shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-[#fbfbfd] dark:bg-[#121215] text-[#6e6e73] dark:text-[#a1a1aa] text-xs uppercase border-b border-black/[0.06] dark:border-white/[0.08]">
                          <tr>
                            <th className="px-6 py-3.5 font-medium">Product</th>
                            <th className="px-6 py-3.5 font-medium">Category</th>
                            <th className="px-6 py-3.5 font-medium">Price</th>
                            <th className="px-6 py-3.5 font-medium">Clicks</th>
                            <th className="px-6 py-3.5 font-medium">Status</th>
                            <th className="px-6 py-3.5 font-medium text-right">
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.08]">
                          {products.map((p) => (
                            <tr key={p.id} className="hover:bg-[#fbfbfd] dark:hover:bg-white/[0.04]">
                              <td className="px-6 py-4">
                                <div className="flex items-center gap-3">
                                  <div className="w-11 h-11 rounded-xl overflow-hidden bg-[#f5f5f7] dark:bg-white/[0.08] shrink-0">
                                    <ProductImage
                                      src={p.image}
                                      alt={p.name}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7] truncate max-w-[240px]">
                                      {p.name}
                                    </div>
                                    <div className="text-xs text-[#86868b] dark:text-[#a1a1aa] tabular-nums flex items-center gap-1.5 flex-wrap">
                                      <span>{p.views} views</span>
                                      {p.stockQty !== null && (
                                        <span>· {p.stockQty} in stock</span>
                                      )}
                                      {(p.media?.length ?? 0) > 1 && (
                                        <span className="inline-flex items-center gap-0.5 text-[#0071e3] dark:text-[#66b0ff]">
                                          · <Images className="w-3 h-3" /> {p.media!.length}
                                        </span>
                                      )}
                                      {(p.reviewMedia?.length ?? 0) > 0 && (
                                        <span className="inline-flex items-center gap-0.5 text-[#8b5cf6] dark:text-[#a78bfa]">
                                          · <Film className="w-3 h-3" /> {p.reviewMedia!.length} rev
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-6 py-4 text-xs text-[#6e6e73] dark:text-[#a1a1aa]">
                                {p.category || 'General'}
                              </td>
                              <td className="px-6 py-4 font-medium tabular-nums">
                                {formatCurrency(p.salePrice ?? p.price, store.currency)}
                                {p.salePrice !== null && (
                                  <span className="text-xs text-[#86868b] dark:text-[#a1a1aa] line-through ml-1.5">
                                    {formatCurrency(p.price, store.currency)}
                                  </span>
                                )}
                              </td>
                              <td className="px-6 py-4 font-medium text-[#0071e3] dark:text-[#66b0ff] tabular-nums">
                                {p.clicks}
                              </td>
                              <td className="px-6 py-4">
                                <button
                                  type="button"
                                  onClick={() => onToggleProductAvailability(p.id)}
                                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                                    p.available
                                      ? 'bg-[#34c759]/15 text-[#248a3d] dark:bg-[#34c759]/20 dark:text-[#34c759]'
                                      : 'bg-black/[0.06] text-[#6e6e73] dark:bg-white/[0.08] dark:text-[#a1a1aa]'
                                  }`}
                                >
                                  {p.available ? 'Available' : 'Sold Out'}
                                </button>
                              </td>
                              <td className="px-6 py-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingProduct(p);
                                    setProductModalOpen(true);
                                  }}
                                  aria-label={`Edit ${p.name}`}
                                  className="p-2 rounded-lg text-[#6e6e73] dark:text-[#a1a1aa] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:bg-[#f5f5f7] dark:hover:bg-white/[0.08] transition-colors mr-1"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTarget({
                                      type: 'product',
                                      id: p.id,
                                      label: p.name,
                                    })
                                  }
                                  aria-label={`Delete ${p.name}`}
                                  className="p-2 rounded-lg text-[#86868b] dark:text-[#a1a1aa] hover:text-[#ff3b30] dark:hover:text-[#ff6961] hover:bg-red-50 dark:hover:bg-[#ff453a]/15 transition-colors"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* CATEGORIES */}
          {activeTab === 'categories' && (
            <div className="max-w-2xl space-y-5">
              <form
                onSubmit={handleAddCategorySubmit}
                className="bg-white dark:bg-[#18181b] rounded-3xl p-5 sm:p-6 border border-black/[0.06] dark:border-white/[0.08] shadow-sm flex flex-col sm:flex-row gap-3"
              >
                <input
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value)}
                  placeholder="New category name (e.g., Dresses, Accessories)"
                  aria-label="New category name"
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-white/[0.08] text-sm text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] dark:placeholder:text-[#a1a1aa] outline-none focus:ring-2 focus:ring-[#0071e3]/30"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-6 py-2.5 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-sm font-medium shrink-0"
                >
                  Add Category
                </button>
              </form>

              <div className="bg-white dark:bg-[#18181b] rounded-3xl border border-black/[0.06] dark:border-white/[0.08] shadow-sm overflow-hidden">
                {categories.length === 0 ? (
                  <div className="py-12 px-6 text-center">
                    <Tag className="w-7 h-7 text-[#aeaeb2] dark:text-[#71717a] mx-auto mb-2 stroke-[1.5]" />
                    <p className="text-sm font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                      No categories yet
                    </p>
                    <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] mt-1">
                      Create categories so buyers can filter your catalog effortlessly.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                    {categories.map((cat) => {
                      const count = products.filter(
                        (p) => p.category === cat.name
                      ).length;
                      const isEditing = editingCategoryId === cat.id;
                      return (
                        <div
                          key={cat.id}
                          className="p-4 sm:px-6 flex items-center justify-between gap-3"
                        >
                          {isEditing ? (
                            <div className="flex-1 flex items-center gap-2">
                              <input
                                value={editingCategoryName}
                                onChange={(e) => setEditingCategoryName(e.target.value)}
                                className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-[#f5f5f7] dark:bg-white/[0.08] text-sm text-[#1d1d1f] dark:text-[#f5f5f7] outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const next = editingCategoryName.trim();
                                  if (next) onRenameCategory(cat.id, next);
                                  setEditingCategoryId(null);
                                }}
                                className="min-h-[38px] px-3.5 rounded-full bg-[#0071e3] text-white text-xs font-medium"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingCategoryId(null)}
                                className="p-2 text-[#6e6e73] dark:text-[#a1a1aa]"
                                aria-label="Cancel rename"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="min-w-0">
                                <p className="font-medium text-sm text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                                  {cat.name}
                                </p>
                                <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] tabular-nums">
                                  {count} {count === 1 ? 'product' : 'products'}
                                </p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  aria-label={`Rename ${cat.name}`}
                                  onClick={() => {
                                    setEditingCategoryId(cat.id);
                                    setEditingCategoryName(cat.name);
                                  }}
                                  className="p-2 rounded-lg text-[#6e6e73] dark:text-[#a1a1aa] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:bg-[#f5f5f7] dark:hover:bg-white/[0.08]"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${cat.name}`}
                                  onClick={() =>
                                    setDeleteTarget({
                                      type: 'category',
                                      id: cat.id,
                                      label: cat.name,
                                    })
                                  }
                                  className="p-2 rounded-lg text-[#86868b] dark:text-[#a1a1aa] hover:text-[#ff3b30] dark:hover:text-[#ff6961] hover:bg-red-50 dark:hover:bg-[#ff453a]/15"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* MY STORE BUILDER */}
          {activeTab === 'store' && (
            <div className="space-y-6">
              <form
                onSubmit={handleSaveStoreForm}
                className="max-w-2xl bg-white dark:bg-[#18181b] rounded-3xl p-6 sm:p-8 border border-black/[0.06] dark:border-white/[0.08] shadow-sm space-y-5"
              >
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl font-semibold">Store Builder</h2>
                <button
                  type="button"
                  onClick={onOpenStorefront}
                  className="text-xs font-medium text-[#0071e3] dark:text-[#66b0ff] hover:underline inline-flex items-center gap-1"
                >
                  Live Preview
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Store Logo Upload */}
              <div className="flex items-center gap-4">
                {storeDraft.logoUrl ? (
                  <img
                    src={storeDraft.logoUrl}
                    alt={storeDraft.name || 'Store logo'}
                    className="w-16 h-16 rounded-2xl object-cover bg-[#f5f5f7] dark:bg-white/[0.08] shrink-0"
                  />
                ) : (
                  <div
                    className="w-16 h-16 rounded-2xl text-white flex items-center justify-center text-2xl font-semibold shrink-0"
                    style={{backgroundColor: storeDraft.bannerColor || '#1d1d1f'}}
                  >
                    {(storeDraft.name[0] || storeDraft.logoText || 'S').toUpperCase()}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleLogoUpload(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="min-h-[40px] px-4 py-2 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    Upload Logo
                  </button>
                  {storeDraft.logoUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setStoreDraft((prev) => ({...prev, logoUrl: ''}))
                      }
                      className="min-h-[40px] px-3 py-2 text-xs text-[#6e6e73] dark:text-[#a1a1aa] hover:text-[#ff3b30] dark:hover:text-[#ff6961]"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="store-name"
                    className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
                  >
                    Store Name
                  </label>
                  <input
                    id="store-name"
                    required
                    value={storeDraft.name}
                    onChange={(e) =>
                      setStoreDraft({...storeDraft, name: e.target.value})
                    }
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-white/[0.08] text-sm text-[#1d1d1f] dark:text-[#f5f5f7] outline-none focus:ring-2 focus:ring-[#0071e3]/30"
                  />
                </div>
                <div>
                  <label
                    htmlFor="store-username"
                    className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
                  >
                    Store Handle
                  </label>
                  <input
                    id="store-username"
                    required
                    value={storeDraft.username}
                    onChange={(e) =>
                      setStoreDraft({
                        ...storeDraft,
                        username: sanitizeUsername(e.target.value),
                      })
                    }
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-white/[0.08] text-sm text-[#1d1d1f] dark:text-[#f5f5f7] outline-none focus:ring-2 focus:ring-[#0071e3]/30"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="store-desc"
                  className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
                >
                  Description
                </label>
                <textarea
                  id="store-desc"
                  rows={3}
                  value={storeDraft.description}
                  onChange={(e) =>
                    setStoreDraft({...storeDraft, description: e.target.value})
                  }
                  placeholder="Share what makes your shop special, shipping times, or return policy."
                  className="w-full px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-white/[0.08] text-sm text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] dark:placeholder:text-[#a1a1aa] outline-none focus:ring-2 focus:ring-[#0071e3]/30 resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="store-location"
                    className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
                  >
                    Location (optional)
                  </label>
                  <input
                    id="store-location"
                    value={storeDraft.location}
                    onChange={(e) =>
                      setStoreDraft({...storeDraft, location: e.target.value})
                    }
                    placeholder="e.g., Mumbai / Ships nationwide"
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-white/[0.08] text-sm text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] dark:placeholder:text-[#a1a1aa] outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="store-hours"
                    className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
                  >
                    Business Hours (optional)
                  </label>
                  <input
                    id="store-hours"
                    value={storeDraft.businessHours}
                    onChange={(e) =>
                      setStoreDraft({
                        ...storeDraft,
                        businessHours: e.target.value,
                      })
                    }
                    placeholder="e.g., Mon–Sat, 10 AM–7 PM"
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-white/[0.08] text-sm text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] dark:placeholder:text-[#a1a1aa] outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="store-currency"
                    className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
                  >
                    Currency
                  </label>
                  <select
                    id="store-currency"
                    value={storeDraft.currency}
                    onChange={(e) =>
                      setStoreDraft({...storeDraft, currency: e.target.value})
                    }
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-[#27272a] text-sm text-[#1d1d1f] dark:text-[#f5f5f7] outline-none"
                  >
                    {CURRENCY_OPTIONS.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <span className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5">
                    Catalog Layout
                  </span>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#f5f5f7] dark:bg-white/[0.08]">
                    {(['grid', 'list'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setStoreDraft({...storeDraft, layout: mode})}
                        className={`min-h-[36px] rounded-lg text-xs font-medium capitalize transition-colors ${
                          storeDraft.layout === mode
                            ? 'bg-white dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] shadow-sm'
                            : 'text-[#6e6e73] dark:text-[#a1a1aa]'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <span className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-2">
                    Header Color
                  </span>
                  <div className="flex items-center gap-2.5">
                    {BANNER_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Select header color ${c}`}
                        onClick={() =>
                          setStoreDraft({...storeDraft, bannerColor: c})
                        }
                        className={`w-8 h-8 rounded-full border-2 transition-transform ${
                          storeDraft.bannerColor === c
                            ? 'border-[#0071e3] scale-110'
                            : 'border-transparent'
                        }`}
                        style={{backgroundColor: c}}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <span className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-2">
                    Button Accent
                  </span>
                  <div className="flex items-center gap-2.5">
                    {ACCENT_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Select accent color ${c}`}
                        onClick={() =>
                          setStoreDraft({...storeDraft, accentColor: c})
                        }
                        className={`w-8 h-8 rounded-full border-2 transition-transform ${
                          storeDraft.accentColor === c
                            ? 'border-[#1d1d1f] dark:border-[#f5f5f7] scale-110'
                            : 'border-transparent'
                        }`}
                        style={{backgroundColor: c}}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between p-4 rounded-2xl bg-[#f5f5f7] dark:bg-[#121215] border border-transparent dark:border-white/[0.06]">
                <div>
                  <p className="text-sm font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                    Publish storefront
                  </p>
                  <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa]">
                    Allow anyone with your link to view your catalog.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={storeDraft.isPublished}
                  aria-label="Toggle store published visibility"
                  onClick={() =>
                    setStoreDraft((prev) => ({
                      ...prev,
                      isPublished: !prev.isPublished,
                    }))
                  }
                  className={`w-12 h-7 rounded-full p-0.5 transition-colors ${
                    storeDraft.isPublished ? 'bg-[#34c759]' : 'bg-black/20 dark:bg-white/25'
                  }`}
                >
                  <span
                    className={`block w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${
                      storeDraft.isPublished ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

                {/* Single DM Link Connection Section */}
                <div className="pt-6 border-t border-black/[0.06] dark:border-white/[0.08] space-y-4">
                  <div>
                    <h3 className="text-base font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      DM Connection Link
                    </h3>
                    <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] mt-0.5">
                      Add one link — WhatsApp Link, Instagram DM Link, or Facebook DM Link — where all orders and messages are sent.
                    </p>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-2">
                      Choose one DM channel
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {DM_CHANNEL_OPTIONS.map((option) => {
                        const active = dmPlatformDraft === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => {
                              setDmPlatformDraft(option.id);
                              if (dmPlatformDraft !== option.id) {
                                setDmLinkDraft('');
                              }
                            }}
                            className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-medium border transition-colors ${
                              active
                                ? 'bg-[#0071e3] border-[#0071e3] text-white shadow-sm'
                                : 'bg-[#f5f5f7] dark:bg-white/[0.08] border-transparent text-[#424245] dark:text-[#d4d4d8] hover:bg-[#e8e8ed] dark:hover:bg-white/[0.14]'
                            }`}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="conn-dm-link"
                      className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8] mb-1.5"
                    >
                      {getDmChannelMeta(dmPlatformDraft).label}
                    </label>
                    <input
                      id="conn-dm-link"
                      type="text"
                      inputMode="url"
                      value={dmLinkDraft}
                      onChange={(e) => setDmLinkDraft(e.target.value)}
                      placeholder={getDmChannelMeta(dmPlatformDraft).placeholder}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-white/[0.08] text-sm text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] dark:placeholder:text-[#a1a1aa] outline-none focus:ring-2 focus:ring-[#0071e3]/30"
                    />
                    <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1aa] mt-1.5 leading-relaxed">
                      {getDmChannelMeta(dmPlatformDraft).helper} Switching channels replaces your previous DM link so buyers see only one link.
                    </p>
                  </div>
                </div>

                <button
                  type="submit"
                  className="min-h-[46px] px-7 py-2.5 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-sm font-medium transition-colors"
                >
                  Save Store Settings
                </button>
              </form>

              <CustomDomainCard
                ownerId={user.id}
                store={store}
                categories={categories}
                products={products}
                onUpdateStore={onUpdateStore}
                onOpenStorefront={onOpenStorefront}
                onToast={onToast}
              />
            </div>
          )}

          {/* LIVE BUYER CARTS */}
          {activeTab === 'carts' && (
            <div className="space-y-5 max-w-4xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                    Live Buyer Carts
                  </p>
                  <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa]">
                    Real-time alerts whenever shoppers add items or send a cart order.
                  </p>
                </div>
                {unreadCartsCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllCartsRead}
                    className="min-h-[38px] px-4 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-white/[0.1] dark:hover:bg-white/[0.16] text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Mark all read ({unreadCartsCount})
                  </button>
                )}
              </div>

              {trackedCarts.length === 0 ? (
                <div className="bg-white dark:bg-[#18181b] rounded-3xl border border-black/[0.06] dark:border-white/[0.08] py-16 px-6 text-center shadow-sm">
                  <div className="w-16 h-16 rounded-full bg-[#f5f5f7] dark:bg-white/[0.08] text-[#86868b] flex items-center justify-center mx-auto mb-4">
                    <ShoppingBag className="w-7 h-7 stroke-[1.5]" />
                  </div>
                  <h2 className="text-lg font-semibold">No buyer carts yet</h2>
                  <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] mt-1 max-w-sm mx-auto">
                    When customers tap Add to Cart or send an order from your storefront, it appears here right away with instant alerts.
                  </p>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {trackedCarts.map((cart) => (
                    <div
                      key={cart.id}
                      className={`bg-white dark:bg-[#18181b] rounded-3xl p-5 border shadow-sm space-y-3 ${
                        cart.unread
                          ? 'border-[#0071e3]/45 ring-1 ring-[#0071e3]/20'
                          : 'border-black/[0.06] dark:border-white/[0.08]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-semibold truncate">
                              {cart.buyerLabel}
                            </p>
                            {cart.unread && (
                              <span className="px-2 py-0.5 rounded-full bg-[#0071e3] text-white text-[10px] font-semibold">
                                New
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${
                                cart.status === 'sent'
                                  ? 'bg-[#34c759]/15 text-[#248a3d] dark:text-[#34c759]'
                                  : cart.status === 'completed'
                                    ? 'bg-[#0071e3]/12 text-[#0071e3] dark:text-[#66b0ff]'
                                    : 'bg-black/[0.06] dark:bg-white/[0.1] text-[#6e6e73] dark:text-[#a1a1aa]'
                              }`}
                            >
                              {cart.status}
                            </span>
                          </div>
                          <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] mt-0.5">
                            {cart.lastAction} · {formatRelativeTime(cart.updatedAt)}
                          </p>
                          {(cart.customerPhone || cart.customerAddress || cart.buyerLocation) && (
                            <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1aa] mt-1">
                              {[cart.customerPhone, cart.customerAddress || cart.buyerLocation]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-base font-semibold tabular-nums">
                            {formatCurrency(cart.subtotal, cart.currency || store.currency)}
                          </p>
                          <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1aa] tabular-nums">
                            {cart.totalQuantity} {cart.totalQuantity === 1 ? 'item' : 'items'}
                          </p>
                        </div>
                      </div>

                      {cart.items.length > 0 && (
                        <div className="pt-3 border-t border-black/[0.05] dark:border-white/[0.08] space-y-1.5">
                          {cart.items.map((item) => (
                            <div
                              key={`${cart.id}-${item.productId}`}
                              className="flex items-center justify-between gap-3 text-xs"
                            >
                              <span className="truncate text-[#424245] dark:text-[#d4d4d8]">
                                {item.name} × {item.quantity}
                              </span>
                              <span className="font-medium tabular-nums shrink-0">
                                {formatCurrency(item.unitPrice * item.quantity, cart.currency || store.currency)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {cart.note && (
                        <p className="text-xs italic text-[#6e6e73] dark:text-[#a1a1aa] bg-[#f5f5f7] dark:bg-white/[0.05] px-3 py-2 rounded-xl">
                          “{cart.note}”
                        </p>
                      )}

                      {cart.status !== 'completed' && cart.items.length > 0 && (
                        <div className="pt-2 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => onUpdateCartStatus(cart.id, 'completed')}
                            className="min-h-[34px] px-3.5 rounded-full bg-[#1d1d1f] dark:bg-[#f5f5f7] text-white dark:text-[#09090b] text-xs font-medium inline-flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Mark Completed
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* PROFILE & ACCOUNT */}
          {activeTab === 'profile' && (
            <div className="max-w-2xl space-y-5">
              <div className="bg-white dark:bg-[#18181b] rounded-3xl p-6 sm:p-7 border border-black/[0.06] dark:border-white/[0.08] shadow-sm space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className="w-16 h-16 rounded-full bg-gradient-to-br from-[#0071e3] to-[#5856d6] text-white text-xl font-semibold flex items-center justify-center shadow-md shrink-0">
                    {userInitials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-xl font-semibold truncate">{user.fullName}</h2>
                    <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] truncate flex items-center gap-1.5 mt-0.5">
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      {user.email}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0071e3]/12 text-[#0071e3] dark:text-[#66b0ff] text-[11px] font-semibold">
                        <ShieldCheck className="w-3 h-3" />
                        {subscription.planName}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#6e6e73] dark:text-[#a1a1aa]">
                        <Calendar className="w-3 h-3" />
                        Joined {new Date(user.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const cleaned = profileNameDraft.trim();
                    if (!cleaned) {
                      onToast('Please enter your name.', 'error');
                      return;
                    }
                    onUpdateProfileName(cleaned);
                  }}
                  className="pt-5 border-t border-black/[0.06] dark:border-white/[0.08] space-y-3"
                >
                  <label
                    htmlFor="profile-fullname"
                    className="block text-xs font-medium text-[#424245] dark:text-[#d4d4d8]"
                  >
                    Display Name
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      id="profile-fullname"
                      type="text"
                      value={profileNameDraft}
                      onChange={(e) => setProfileNameDraft(e.target.value)}
                      className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#f5f5f7] dark:bg-white/[0.08] text-sm outline-none focus:ring-2 focus:ring-[#0071e3]/35"
                    />
                    <button
                      type="submit"
                      className="min-h-[44px] px-6 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-sm font-medium shrink-0"
                    >
                      Save Name
                    </button>
                  </div>
                </form>

                <div className="pt-5 border-t border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  <div className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium">Appearance</p>
                      <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa]">Switch between light and dark theme</p>
                    </div>
                    <ThemeToggle />
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium">Push Notifications</p>
                      <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa]">
                        {notifPermission === 'granted'
                          ? 'Active for Chat to Buy & Cart alerts'
                          : 'Enable instant alerts on this device'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={notifPermission === 'granted' || enablingPush}
                      onClick={() => void handleEnablePushAlerts()}
                      className="min-h-[36px] px-4 rounded-full bg-[#f5f5f7] dark:bg-white/[0.1] text-xs font-medium disabled:opacity-60"
                    >
                      {notifPermission === 'granted' ? 'Enabled' : enablingPush ? 'Enabling…' : 'Enable'}
                    </button>
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium">Plan &amp; Billing</p>
                      <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa]">
                        {subscription.planName} · {subscription.status === 'trial' ? '3-day trial' : subscription.status}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenPricing}
                      className="min-h-[36px] px-4 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-xs font-medium transition-colors"
                    >
                      {subscription.planId === 'YEARLY' && subscription.status === 'active'
                        ? 'Manage Plan'
                        : 'Upgrade Plan'}
                    </button>
                  </div>
                  <div className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium">Your Storefront</p>
                      <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] truncate max-w-[200px]">
                        /{store.username}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenStorefront}
                      className="min-h-[36px] px-4 rounded-full bg-[#f5f5f7] dark:bg-white/[0.1] text-xs font-medium inline-flex items-center gap-1"
                    >
                      Open
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <motion.button
                    type="button"
                    {...tapSpringProps}
                    onClick={onSignOut}
                    className="w-full min-h-[48px] rounded-full bg-[#ff3b30]/10 hover:bg-[#ff3b30]/18 text-[#d70015] dark:text-[#ff6961] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out / Log Out
                  </motion.button>
                </div>
              </div>
            </div>
          )}

            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Mobile Bottom Tab Bar — 6 compact icons with Profile & Carts */}
      <nav
        aria-label="Mobile dashboard navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/94 dark:bg-[#121215]/94 backdrop-blur-xl border-t border-black/[0.08] dark:border-white/[0.08] pb-safe"
      >
        <div className="grid grid-cols-6 h-16 items-center px-1">
          {(
            [
              {id: 'overview', label: 'Home', icon: LayoutGrid},
              {id: 'store', label: 'Store', icon: Store},
              {id: 'products', label: 'Items', icon: Package},
              {id: 'categories', label: 'Tags', icon: Tag},
              {id: 'carts', label: 'Carts', icon: ShoppingBag},
              {id: 'profile', label: 'Profile', icon: User},
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const badge = item.id === 'carts' ? unreadCartsCount : 0;
            return (
              <motion.button
                key={item.id}
                type="button"
                whileTap={{scale: 0.9}}
                onClick={() => syncStoreTab(item.id)}
                className={`relative flex flex-col items-center justify-center min-h-[50px] py-1 transition-colors ${
                  active ? 'text-[#0071e3] dark:text-[#66b0ff]' : 'text-[#6e6e73] dark:text-[#a1a1aa]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="dashboardMobileTabDot"
                    transition={APPLE_SPRING}
                    className="absolute top-0.5 w-6 h-0.5 rounded-full bg-[#0071e3] dark:bg-[#66b0ff]"
                  />
                )}
                <span className="relative">
                  <Icon className="w-[19px] h-[19px]" />
                  {badge > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-[#ff3b30] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                      {badge > 9 ? '9+' : badge}
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-medium leading-tight mt-1 whitespace-nowrap">
                  {item.label}
                </span>
              </motion.button>
            );
          })}
        </div>
      </nav>

      {/* Modals & Sheets */}
      <ProductModal
        open={productModalOpen}
        editingProduct={editingProduct}
        categories={categories}
        currency={store.currency}
        onClose={() => {
          setProductModalOpen(false);
          setEditingProduct(null);
        }}
        onSave={(data) => {
          onSaveProduct(data);
          setProductModalOpen(false);
          setEditingProduct(null);
        }}
        onQuickAddCategory={onAddCategory}
      />

      <ShareStoreSheet
        open={shareOpen}
        store={store}
        onClose={() => setShareOpen(false)}
        onOpenStorefront={onOpenStorefront}
        onToast={onToast}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.type === 'product'
            ? 'Delete product?'
            : 'Delete category?'
        }
        message={
          deleteTarget?.type === 'product'
            ? `Remove “${deleteTarget.label}” from your storefront catalog? This cannot be undone.`
            : `Delete the “${deleteTarget?.label}” category? Products in it will remain in your store under General.`
        }
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          if (deleteTarget.type === 'product') {
            onDeleteProduct(deleteTarget.id);
          } else {
            onDeleteCategory(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
