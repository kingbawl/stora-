import {useEffect, useMemo, useRef, useState} from 'react';
import {motion} from 'framer-motion';
import {APPLE_EASE} from './AppleMotion';
import {
  ArrowLeft,
  Clock,
  Film,
  Images,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  Search,
  Share2,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import {ProductImage} from './ProductImage';
import {ProductDetailPage} from './ProductDetailPage';
import {CartDrawer} from './CartDrawer';
import {ShareStoreSheet} from './ShareStoreSheet';
import {ThemeToggle} from './ThemeToggle';
import {runSemanticProductSearch} from '../services/aiApi';
import {
  calculateCartTotals,
  formatCurrency,
  getActiveDmChannel,
  getDmChannelMeta,
  getPlatformUrl,
  getProductCoverImageUrl,
} from '../utils/storeLogic';
import type {
  BuyerProfile,
  CartItem,
  Category,
  MessagingPlatform,
  Product,
  StoreProfile,
} from '../types';

interface StorefrontViewProps {
  store: StoreProfile;
  categories: Category[];
  products: Product[];
  cartItems: CartItem[];
  buyerProfile: BuyerProfile;
  isOwnerPreview: boolean;
  initialProductId?: string | null;
  onBackToDashboard?: () => void;
  onProductView: (product: Product) => void;
  onAddToCart: (product: Product, quantity?: number) => void;
  onUpdateCartQty: (productId: string, nextQty: number) => void;
  onRemoveCartItem: (productId: string) => void;
  onClearCart: () => void;
  onUpdateBuyerProfile: (next: BuyerProfile) => void;
  onSendCartOrder: (profile: BuyerProfile) => void;
  onChatToBuy: (
    product: Product,
    platform: MessagingPlatform,
    quantity?: number
  ) => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function StorefrontView({
  store,
  categories,
  products,
  cartItems,
  buyerProfile,
  isOwnerPreview,
  initialProductId,
  onBackToDashboard,
  onProductView,
  onAddToCart,
  onUpdateCartQty,
  onRemoveCartItem,
  onClearCart,
  onUpdateBuyerProfile,
  onSendCartOrder,
  onChatToBuy,
  onToast,
}: StorefrontViewProps) {
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [semanticRanks, setSemanticRanks] = useState<Map<string, number> | null>(
    null
  );
  const [semanticLoading, setSemanticLoading] = useState(false);
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const catalogScrollYRef = useRef(0);
  const {totalQuantity: cartCount, subtotal: cartSubtotal} = calculateCartTotals(cartItems);

  const openProductPage = (product: Product, pushHistory = true) => {
    if (!activeProduct) {
      catalogScrollYRef.current = window.scrollY;
    }
    setActiveProduct(product);
    onProductView(product);
    if (pushHistory && typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('product', product.id);
      window.history.pushState({storaProductId: product.id}, '', url.toString());
    }
  };

  const closeProductPage = (popHistory = true) => {
    setActiveProduct(null);
    if (popHistory && typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('product')) {
        url.searchParams.delete('product');
        window.history.pushState({}, '', url.toString());
      }
    }
    window.requestAnimationFrame(() => {
      window.scrollTo({top: catalogScrollYRef.current, behavior: 'instant'});
    });
  };

  // Keep activeProduct synced if seller updated media while previewing
  useEffect(() => {
    if (!activeProduct) return;
    const latest = products.find((p) => p.id === activeProduct.id);
    if (latest && latest !== activeProduct) {
      setActiveProduct(latest);
    }
  }, [products, activeProduct]);

  useEffect(() => {
    if (!initialProductId) return;
    const match = products.find((p) => p.id === initialProductId);
    if (match) {
      setActiveProduct(match);
      onProductView(match);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProductId]);

  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const pid = params.get('product');
      if (!pid) {
        setActiveProduct(null);
        window.requestAnimationFrame(() => {
          window.scrollTo({top: catalogScrollYRef.current, behavior: 'instant'});
        });
        return;
      }
      const match = products.find((p) => p.id === pid);
      setActiveProduct(match ?? null);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [products]);

  const categoryNames = useMemo(() => {
    const names = new Set<string>(categories.map((c) => c.name));
    products.forEach((p) => {
      if (p.category) names.add(p.category);
    });
    return ['All', ...Array.from(names)];
  }, [categories, products]);

  const handleSmartSearch = async () => {
    const q = searchQuery.trim();
    if (!q || products.length === 0) {
      setSemanticRanks(null);
      return;
    }
    setSemanticLoading(true);
    try {
      const {results} = await runSemanticProductSearch(q, products);
      const map = new Map<string, number>();
      results.forEach((r) => map.set(r.id, r.score));
      setSemanticRanks(map);
      onToast('Sorted by smart match', 'info');
    } catch {
      setSemanticRanks(null);
      onToast('Showing keyword matches', 'info');
    } finally {
      setSemanticLoading(false);
    }
  };

  useEffect(() => {
    if (!searchQuery.trim() && semanticRanks) {
      setSemanticRanks(null);
    }
  }, [searchQuery, semanticRanks]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      const matchesCat =
        selectedCategory === 'All' || (p.category || 'General') === selectedCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      if (semanticRanks && (semanticRanks.get(p.id) ?? 0) >= 0.45) {
        return true;
      }
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q)
      );
    });

    if (semanticRanks) {
      return [...list].sort(
        (a, b) => (semanticRanks.get(b.id) ?? 0) - (semanticRanks.get(a.id) ?? 0)
      );
    }
    return list;
  }, [products, selectedCategory, searchQuery, semanticRanks]);

  const displayName = store.name.trim() || store.username || 'Store';
  const activeChannel = getActiveDmChannel(store);
  const activeChannelMeta = activeChannel
    ? getDmChannelMeta(activeChannel.platform)
    : null;
  const contactUrl = activeChannel
    ? getPlatformUrl({
        platform: activeChannel.platform,
        handle: activeChannel.link,
        fallbackText:
          activeChannel.platform === 'whatsapp'
            ? `Hello ${displayName}! I'm browsing your catalog.`
            : undefined,
      })
    : '';

  if (activeProduct) {
    return (
      <motion.div
        key={activeProduct.id}
        initial={{opacity: 0, x: 24}}
        animate={{opacity: 1, x: 0}}
        transition={{duration: 0.3, ease: APPLE_EASE}}
      >
        <ProductDetailPage
          product={activeProduct}
          allProducts={products}
          store={store}
          cartCount={cartCount}
          onBack={() => closeProductPage(true)}
          onSelectProduct={(next) => openProductPage(next, true)}
          onOpenShareStore={() => setShareOpen(true)}
          onOpenCart={() => setCartOpen(true)}
          onAddToCart={onAddToCart}
          onChatToBuy={onChatToBuy}
          onToast={onToast}
        />

        <CartDrawer
          open={cartOpen}
          store={store}
          items={cartItems}
          buyerProfile={buyerProfile}
          onClose={() => setCartOpen(false)}
          onUpdateQty={onUpdateCartQty}
          onRemoveItem={onRemoveCartItem}
          onClearCart={onClearCart}
          onUpdateBuyerProfile={onUpdateBuyerProfile}
          onSendOrder={(profile) => {
            onSendCartOrder(profile);
            setCartOpen(false);
          }}
        />

        <ShareStoreSheet
          open={shareOpen}
          store={store}
          onClose={() => setShareOpen(false)}
          onToast={onToast}
        />
      </motion.div>
    );
  }

  return (
    <div className="min-h-screen bg-[#fbfbfd] dark:bg-[#09090b] text-[#1d1d1f] dark:text-[#f5f5f7] transition-colors">
      {/* Owner Preview Strip */}
      {isOwnerPreview && onBackToDashboard && (
        <div className="bg-[#1d1d1f] dark:bg-[#121215] text-white text-xs px-4 py-2.5 flex items-center justify-between gap-3 pt-safe border-b border-transparent dark:border-white/[0.08]">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="inline-flex items-center gap-1.5 font-medium hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Dashboard
          </button>
          <span className="truncate text-white/80">
            {store.isPublished ? 'Public Storefront' : 'Draft Preview (Hidden)'}
          </span>
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="font-medium hover:underline shrink-0"
          >
            Share
          </button>
        </div>
      )}

      {/* Compact Sticky Header */}
      <header className="sticky top-0 z-30 bg-[#fbfbfd]/90 dark:bg-[#09090b]/90 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.08]">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {store.logoUrl ? (
              <img
                src={store.logoUrl}
                alt={displayName}
                className="w-8 h-8 rounded-xl object-cover shrink-0 bg-[#f5f5f7] dark:bg-[#27272a]"
              />
            ) : (
              <div
                className="w-8 h-8 rounded-xl text-white flex items-center justify-center text-sm font-semibold shrink-0"
                style={{backgroundColor: store.bannerColor || '#1d1d1f'}}
              >
                {(store.logoText || displayName[0] || 'S').toUpperCase()}
              </div>
            )}
            <span className="font-semibold text-sm text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
              {displayName}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              aria-label="Share store"
              className="w-9 h-9 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center justify-center transition-colors"
            >
              <Share2 className="w-4 h-4" />
            </button>
            <motion.button
              type="button"
              whileTap={{scale: 0.92}}
              onClick={() => setCartOpen(true)}
              aria-label={`Open cart (${cartCount} items)`}
              className="relative h-9 px-3 rounded-full bg-[#1d1d1f] dark:bg-[#f5f5f7] text-white dark:text-[#09090b] text-xs font-medium inline-flex items-center gap-1.5 shadow-sm"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="tabular-nums">{cartCount}</span>
            </motion.button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 pb-20">
        {/* Store Profile Banner */}
        <section
          className="rounded-3xl p-6 sm:p-8 text-white shadow-sm"
          style={{backgroundColor: store.bannerColor || '#1d1d1f'}}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4 min-w-0">
              {store.logoUrl ? (
                <img
                  src={store.logoUrl}
                  alt={displayName}
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover bg-white shrink-0 shadow-md"
                />
              ) : (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white text-[#1d1d1f] flex items-center justify-center text-3xl font-semibold shadow-md shrink-0">
                  {(store.logoText || displayName[0] || 'S').toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight truncate">
                  {displayName}
                </h1>
                {store.description && (
                  <p className="text-sm text-white/80 max-w-lg mt-1 leading-relaxed">
                    {store.description}
                  </p>
                )}
                {(store.location || store.businessHours) && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2.5 text-xs text-white/75">
                    {store.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {store.location}
                      </span>
                    )}
                    {store.businessHours && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {store.businessHours}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {contactUrl && activeChannelMeta && (
                <a
                  href={contactUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{backgroundColor: activeChannelMeta.brandColor}}
                  className="min-h-[42px] px-4 py-2 rounded-full hover:opacity-95 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-opacity"
                >
                  <MessageCircle className="w-4 h-4" />
                  Message
                </a>
              )}
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="min-h-[42px] px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share
              </button>
            </div>
          </div>
        </section>

        {!store.isPublished && !isOwnerPreview ? (
          <div className="mt-16 text-center max-w-sm mx-auto">
            <div className="w-16 h-16 rounded-full bg-[#f5f5f7] dark:bg-[#27272a] text-[#86868b] dark:text-[#a1a1aa] flex items-center justify-center mx-auto mb-4">
              <Package className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              Store is currently offline
            </h2>
            <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] mt-1">
              Please check back later when the seller publishes their catalog.
            </p>
          </div>
        ) : (
          <>
            {/* Search & Category Filter */}
            <div className="mt-7 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
              <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                {categoryNames.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`min-h-[38px] px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors shrink-0 ${
                      selectedCategory === cat
                        ? 'bg-[#1d1d1f] dark:bg-[#f5f5f7] text-white dark:text-[#09090b]'
                        : 'bg-white dark:bg-[#18181b] border border-black/[0.08] dark:border-white/[0.1] text-[#424245] dark:text-[#d4d4d8] hover:bg-[#f5f5f7] dark:hover:bg-[#27272a]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="relative flex items-center gap-1.5 w-full sm:w-72">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#86868b] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && searchQuery.trim()) {
                        void handleSmartSearch();
                      }
                    }}
                    placeholder="Search catalog…"
                    aria-label="Search catalog products"
                    className="w-full min-h-[42px] pl-10 pr-8 py-2 rounded-full bg-white dark:bg-[#18181b] border border-black/[0.08] dark:border-white/[0.1] text-[#1d1d1f] dark:text-[#f5f5f7] placeholder:text-[#86868b] text-sm outline-none focus:border-[#0071e3] transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSemanticRanks(null);
                      }}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#86868b] hover:text-[#1d1d1f] dark:hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {products.length > 0 && searchQuery.trim() && (
                  <button
                    type="button"
                    disabled={semanticLoading}
                    onClick={() => void handleSmartSearch()}
                    title="Smart match search"
                    aria-label="Run smart semantic search"
                    className="min-h-[42px] px-3 rounded-full bg-[#1d1d1f] dark:bg-[#f5f5f7] hover:bg-black dark:hover:bg-white text-white dark:text-[#09090b] text-xs font-medium inline-flex items-center gap-1 shrink-0 disabled:opacity-60"
                  >
                    {semanticLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    Match
                  </button>
                )}
              </div>
            </div>

            {/* Catalog Content */}
            {products.length === 0 ? (
              <div className="mt-14 py-16 px-6 rounded-3xl bg-white dark:bg-[#18181b] border border-black/[0.06] dark:border-white/[0.08] text-center">
                <div className="w-16 h-16 rounded-full bg-[#f5f5f7] dark:bg-[#27272a] text-[#86868b] dark:text-[#a1a1aa] flex items-center justify-center mx-auto mb-4">
                  <Package className="w-7 h-7 stroke-[1.5]" />
                </div>
                <h2 className="text-lg font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Catalog coming soon
                </h2>
                <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] mt-1 max-w-sm mx-auto">
                  {isOwnerPreview
                    ? 'Add products in your dashboard to start showing items here.'
                    : 'This store has not added any products yet.'}
                </p>
                {isOwnerPreview && onBackToDashboard && (
                  <button
                    type="button"
                    onClick={onBackToDashboard}
                    className="mt-5 min-h-[44px] px-5 py-2.5 rounded-full bg-[#0071e3] text-white text-sm font-medium"
                  >
                    Back to Dashboard
                  </button>
                )}
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="mt-12 py-12 px-6 rounded-3xl bg-white dark:bg-[#18181b] border border-black/[0.06] dark:border-white/[0.08] text-center">
                <p className="text-sm font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">
                  No products match “{searchQuery}”.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('All');
                    setSemanticRanks(null);
                  }}
                  className="mt-3 text-xs font-medium text-[#0071e3] hover:underline"
                >
                  Clear filters
                </button>
              </div>
            ) : store.layout === 'list' ? (
              <div className="mt-6 bg-white dark:bg-[#18181b] rounded-3xl border border-black/[0.06] dark:border-white/[0.08] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
                {filteredProducts.map((product) => {
                  const activePrice = product.salePrice ?? product.price;
                  const cover = getProductCoverImageUrl(product);
                  return (
                    <div
                      key={product.id}
                      className="p-4 flex items-center gap-4 hover:bg-[#fbfbfd] dark:hover:bg-[#1f1f24] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => openProductPage(product, true)}
                        className="relative w-20 h-20 rounded-2xl bg-[#f5f5f7] dark:bg-[#27272a] overflow-hidden shrink-0"
                      >
                        {cover.isVideo && !cover.url.startsWith('data:image') && /\.(mp4|webm|ogg|mov)|^data:video/i.test(cover.url) ? (
                          <video
                            src={cover.url}
                            muted
                            playsInline
                            preload="metadata"
                            className={`w-full h-full object-cover ${
                              !product.available ? 'opacity-50 grayscale' : ''
                            }`}
                          />
                        ) : (
                          <ProductImage
                            src={cover.url}
                            alt={product.name}
                            className={`w-full h-full object-cover ${
                              !product.available ? 'opacity-50 grayscale' : ''
                            }`}
                          />
                        )}
                        {cover.mediaCount > 1 && (
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-md bg-black/65 text-white text-[9px] font-semibold tabular-nums">
                            {cover.mediaCount}
                          </span>
                        )}
                      </button>
                      <div className="flex-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => openProductPage(product, true)}
                          className="text-left w-full"
                        >
                          <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa]">
                            {product.category || 'General'}
                            {!product.available && ' · Sold out'}
                          </p>
                          <h3 className="font-semibold text-base text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                            {product.name}
                          </h3>
                          {product.description && (
                            <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] line-clamp-1 mt-0.5">
                              {product.description}
                            </p>
                          )}
                        </button>
                        <div className="flex items-center gap-2 mt-1.5">
                          <span className="font-semibold text-sm text-[#1d1d1f] dark:text-[#f5f5f7] tabular-nums">
                            {formatCurrency(activePrice, store.currency)}
                          </span>
                          {product.salePrice !== null && (
                            <span className="text-xs text-[#86868b] line-through tabular-nums">
                              {formatCurrency(product.price, store.currency)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={!product.available}
                          onClick={() => onAddToCart(product, 1)}
                          aria-label={`Add ${product.name} to cart`}
                          className="min-h-[40px] px-3 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-white/[0.1] dark:hover:bg-white/[0.16] text-[#1d1d1f] dark:text-[#f5f5f7] text-xs font-medium inline-flex items-center gap-1 disabled:opacity-40 whitespace-nowrap"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Add</span>
                        </button>
                        <button
                          type="button"
                          disabled={!product.available || !activeChannel}
                          onClick={() =>
                            activeChannel && onChatToBuy(product, activeChannel.platform, 1)
                          }
                          className="min-h-[40px] px-3.5 rounded-full text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0 disabled:bg-[#f5f5f7] dark:disabled:bg-[#27272a] disabled:text-[#86868b] whitespace-nowrap"
                          style={
                            product.available && activeChannel
                              ? {backgroundColor: activeChannelMeta?.brandColor || '#25D366'}
                              : undefined
                          }
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>{product.available ? 'Chat' : 'Sold Out'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4 sm:gap-6 mt-6">
                {filteredProducts.map((product) => {
                  const activePrice = product.salePrice ?? product.price;
                  const cover = getProductCoverImageUrl(product);
                  return (
                    <article
                      key={product.id}
                      className="group bg-white dark:bg-[#18181b] rounded-3xl border border-black/[0.06] dark:border-white/[0.08] overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => openProductPage(product, true)}
                        className="aspect-[4/3] bg-[#f5f5f7] dark:bg-[#27272a] overflow-hidden relative w-full text-left"
                      >
                        {cover.isVideo && !cover.url.startsWith('data:image') && /\.(mp4|webm|ogg|mov)|^data:video/i.test(cover.url) ? (
                          <video
                            src={cover.url}
                            muted
                            playsInline
                            preload="metadata"
                            className={`w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 ${
                              !product.available ? 'opacity-50 grayscale' : ''
                            }`}
                          />
                        ) : (
                          <ProductImage
                            src={cover.url}
                            alt={product.name}
                            className={`w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 ${
                              !product.available ? 'opacity-50 grayscale' : ''
                            }`}
                          />
                        )}
                        {(cover.isVideo || cover.mediaCount > 1) && (
                          <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/60 text-white text-[10px] font-medium inline-flex items-center gap-1 tabular-nums">
                            {cover.isVideo ? (
                              <Film className="w-3 h-3" />
                            ) : (
                              <Images className="w-3 h-3" />
                            )}
                            {cover.mediaCount > 1 ? cover.mediaCount : 'Video'}
                          </span>
                        )}
                      </button>
                      <div className="p-3.5 sm:p-5 flex flex-col flex-1 justify-between">
                        <div>
                          <p className="text-[11px] sm:text-xs text-[#6e6e73] dark:text-[#a1a1aa] mb-0.5 truncate">
                            {product.category || 'General'}
                            {product.salePrice !== null && product.available && ' · Sale'}
                            {!product.available && ' · Sold out'}
                          </p>
                          <button
                            type="button"
                            onClick={() => openProductPage(product, true)}
                            className="text-left w-full"
                          >
                            <h3 className="font-semibold text-sm sm:text-base text-[#1d1d1f] dark:text-[#f5f5f7] line-clamp-2 hover:text-[#0071e3] transition-colors">
                              {product.name}
                            </h3>
                          </button>
                          {product.description && (
                            <p className="hidden sm:block text-xs text-[#6e6e73] dark:text-[#a1a1aa] mt-1 line-clamp-2">
                              {product.description}
                            </p>
                          )}
                        </div>
                        <div className="mt-3.5 pt-3 border-t border-black/[0.05] dark:border-white/[0.08] space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-semibold text-sm sm:text-base text-[#1d1d1f] dark:text-[#f5f5f7] tabular-nums">
                                {formatCurrency(activePrice, store.currency)}
                              </span>
                              {product.salePrice !== null && (
                                <span className="hidden sm:inline text-xs text-[#86868b] line-through ml-1.5 tabular-nums">
                                  {formatCurrency(product.price, store.currency)}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={!product.available}
                              onClick={() => onAddToCart(product, 1)}
                              aria-label={`Add ${product.name} to cart`}
                              className="min-h-[34px] px-2.5 sm:px-3 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-white/[0.1] dark:hover:bg-white/[0.16] text-[#1d1d1f] dark:text-[#f5f5f7] text-[11px] sm:text-xs font-medium inline-flex items-center gap-1 shrink-0 transition-colors disabled:opacity-40 whitespace-nowrap"
                            >
                              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                              <span>Add</span>
                            </button>
                          </div>
                          <button
                            type="button"
                            disabled={!product.available || !activeChannel}
                            onClick={() =>
                              activeChannel && onChatToBuy(product, activeChannel.platform, 1)
                            }
                            className="w-full min-h-[36px] px-3 rounded-full text-[11px] sm:text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 transition-opacity hover:opacity-90 disabled:bg-[#f5f5f7] dark:disabled:bg-[#27272a] disabled:text-[#86868b] disabled:cursor-not-allowed whitespace-nowrap"
                            style={
                              product.available && activeChannel
                                ? {backgroundColor: activeChannelMeta?.brandColor || '#25D366'}
                                : undefined
                            }
                          >
                            <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{product.available ? 'Chat to Buy' : 'Sold Out'}</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      {cartCount > 0 && (
        <div className="fixed bottom-4 left-4 right-4 z-30 flex justify-center pb-safe pointer-events-none">
          <motion.button
            type="button"
            initial={{y: 24, opacity: 0}}
            animate={{y: 0, opacity: 1}}
            whileTap={{scale: 0.96}}
            onClick={() => setCartOpen(true)}
            className="pointer-events-auto min-h-[48px] px-5 rounded-full bg-[#1d1d1f] dark:bg-[#f5f5f7] text-white dark:text-[#09090b] shadow-[0_14px_40px_rgba(0,0,0,0.28)] text-sm font-semibold inline-flex items-center gap-3"
          >
            <span className="inline-flex items-center gap-1.5">
              <ShoppingBag className="w-4 h-4" />
              <span className="tabular-nums">{cartCount} {cartCount === 1 ? 'item' : 'items'}</span>
            </span>
            <span className="h-4 w-px bg-white/25 dark:bg-black/20" />
            <span className="tabular-nums">{formatCurrency(cartSubtotal, store.currency)}</span>
            <span className="text-xs font-medium opacity-80">View Cart</span>
          </motion.button>
        </div>
      )}

      <CartDrawer
        open={cartOpen}
        store={store}
        items={cartItems}
        buyerProfile={buyerProfile}
        onClose={() => setCartOpen(false)}
        onUpdateQty={onUpdateCartQty}
        onRemoveItem={onRemoveCartItem}
        onClearCart={onClearCart}
        onUpdateBuyerProfile={onUpdateBuyerProfile}
        onSendOrder={(profile) => {
          onSendCartOrder(profile);
          setCartOpen(false);
        }}
      />

      <ShareStoreSheet
        open={shareOpen}
        store={store}
        onClose={() => setShareOpen(false)}
        onToast={onToast}
      />
    </div>
  );
}
