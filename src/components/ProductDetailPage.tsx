import {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  Instagram,
  Link2,
  MapPin,
  Maximize2,
  MessageCircle,
  Minus,
  Plus,
  Share2,
  ShoppingBag,
  X,
  XCircle,
} from 'lucide-react';
import {ProductImage} from './ProductImage';
import {ThemeToggle} from './ThemeToggle';
import {
  formatCurrency,
  getActiveDmChannel,
  getDmChannelMeta,
  getProductCoverImageUrl,
  getProductMediaList,
  isSafeMediaUrl,
} from '../utils/storeLogic';
import type {MediaItem, MessagingPlatform, Product, StoreProfile} from '../types';

interface ProductDetailPageProps {
  product: Product;
  allProducts: Product[];
  store: StoreProfile;
  cartCount: number;
  onBack: () => void;
  onSelectProduct: (product: Product) => void;
  onOpenShareStore: () => void;
  onOpenCart: () => void;
  onAddToCart: (product: Product, quantity: number) => void;
  onChatToBuy: (
    product: Product,
    platform: MessagingPlatform,
    quantity: number
  ) => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function ProductDetailPage({
  product,
  allProducts,
  store,
  cartCount,
  onBack,
  onSelectProduct,
  onOpenShareStore,
  onOpenCart,
  onAddToCart,
  onChatToBuy,
  onToast,
}: ProductDetailPageProps) {
  const [qty, setQty] = useState(1);
  const [activeMediaIdx, setActiveMediaIdx] = useState(0);
  const [lightboxItem, setLightboxItem] = useState<MediaItem | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const reviewSliderRef = useRef<HTMLDivElement | null>(null);

  const galleryMedia = useMemo(() => getProductMediaList(product), [product]);
  const reviewMedia = useMemo(
    () =>
      Array.isArray(product.reviewMedia)
        ? product.reviewMedia.filter((m) => m && isSafeMediaUrl(m.url))
        : [],
    [product.reviewMedia]
  );

  const currentMedia = galleryMedia[activeMediaIdx] ?? galleryMedia[0] ?? null;

  useEffect(() => {
    setQty(1);
    setActiveMediaIdx(0);
    setLightboxItem(null);
    setCopiedLink(false);
    window.scrollTo({top: 0, behavior: 'instant'});
  }, [product.id]);

  useEffect(() => {
    if (!lightboxItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxItem(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxItem]);

  const activePrice = product.salePrice ?? product.price;
  const hasSale =
    product.salePrice !== null &&
    product.salePrice > 0 &&
    product.salePrice < product.price;
  const savingsAmount = hasSale ? product.price - activePrice : 0;
  const savingsPercent =
    hasSale && product.price > 0
      ? Math.round((savingsAmount / product.price) * 100)
      : 0;
  const maxStock =
    product.stockQty !== null && product.stockQty > 0 ? product.stockQty : 99;
  const isOrderable =
    product.available && (product.stockQty === null || product.stockQty > 0);
  const displayName = store.name.trim() || store.username || 'Store';
  const activeChannel = getActiveDmChannel(store);
  const activeChannelMeta = getDmChannelMeta(activeChannel?.platform ?? 'whatsapp');

  const relatedProducts = useMemo(() => {
    const others = allProducts.filter((p) => p.id !== product.id);
    const sameCat = others.filter(
      (p) => (p.category || 'General') === (product.category || 'General')
    );
    const diffCat = others.filter(
      (p) => (p.category || 'General') !== (product.category || 'General')
    );
    return [...sameCat, ...diffCat].slice(0, 4);
  }, [allProducts, product.id, product.category]);

  const productUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const url = new URL(window.location.href);
    url.searchParams.set('product', product.id);
    return url.toString();
  }, [product.id]);

  const handleCopyProductLink = async () => {
    if (!productUrl) return;
    try {
      await navigator.clipboard.writeText(productUrl);
      setCopiedLink(true);
      onToast('Product link copied');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onToast('Could not copy link', 'error');
    }
  };

  const handleShareProduct = async () => {
    if (navigator.share && productUrl) {
      try {
        await navigator.share({
          title: `${product.name} — ${displayName}`,
          text: `${product.name} (${formatCurrency(activePrice, store.currency)}) at ${displayName}`,
          url: productUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyProductLink();
  };

  const scrollReviewSlider = (dir: -1 | 1) => {
    const el = reviewSliderRef.current;
    if (!el) return;
    el.scrollBy({left: dir * 260, behavior: 'smooth'});
  };

  const stepGallery = (dir: -1 | 1) => {
    if (galleryMedia.length <= 1) return;
    setActiveMediaIdx((prev) => (prev + dir + galleryMedia.length) % galleryMedia.length);
  };

  return (
    <div className="min-h-screen bg-[#fbfbfd] dark:bg-[#09090b] text-[#1d1d1f] dark:text-[#f5f5f7] transition-colors">
      {/* Sticky Top Bar */}
      <header className="sticky top-0 z-30 bg-[#fbfbfd]/92 dark:bg-[#09090b]/92 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.08] pt-safe">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="h-9 px-2.5 -ml-1.5 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#1d1d1f] dark:text-[#f5f5f7] inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Back</span>
            </button>
            <span className="h-4 w-px bg-black/[0.1] dark:bg-white/[0.15] shrink-0" aria-hidden="true" />
            <button
              type="button"
              onClick={onBack}
              className="flex items-center gap-2 min-w-0 text-left hover:opacity-80 transition-opacity"
            >
              {store.logoUrl ? (
                <img
                  src={store.logoUrl}
                  alt={displayName}
                  className="w-6 h-6 rounded-lg object-cover shrink-0 bg-[#f5f5f7] dark:bg-[#27272a]"
                />
              ) : (
                <div
                  className="w-6 h-6 rounded-lg text-white flex items-center justify-center text-[11px] font-semibold shrink-0"
                  style={{backgroundColor: store.bannerColor || '#1d1d1f'}}
                >
                  {(store.logoText || displayName[0] || 'S').toUpperCase()}
                </div>
              )}
              <span className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                {displayName}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => void handleShareProduct()}
              aria-label="Share product"
              className="w-9 h-9 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center justify-center transition-colors"
            >
              <Share2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenCart}
              aria-label={`Open cart (${cartCount} items)`}
              className="h-9 px-3 rounded-full bg-[#1d1d1f] dark:bg-[#f5f5f7] text-white dark:text-[#09090b] text-xs font-medium inline-flex items-center gap-1.5 shadow-sm"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="tabular-nums">{cartCount}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-28 lg:pb-16">
        {/* Clean Unboxed Breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 text-xs text-[#6e6e73] dark:text-[#a1a1aa] mb-5 overflow-x-auto no-scrollbar whitespace-nowrap"
        >
          <button
            type="button"
            onClick={onBack}
            className="hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:underline shrink-0"
          >
            {displayName}
          </button>
          <span aria-hidden="true">/</span>
          <button
            type="button"
            onClick={onBack}
            className="hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] hover:underline shrink-0"
          >
            {product.category || 'General'}
          </button>
          <span aria-hidden="true">/</span>
          <span className="text-[#1d1d1f] dark:text-[#f5f5f7] font-medium truncate max-w-[200px] sm:max-w-xs">
            {product.name}
          </span>
        </nav>

        {/* 3-column Product Detail Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Column 1: Multi-Photo & Video Gallery Stage */}
          <div className="lg:col-span-5 lg:sticky lg:top-20">
            <div className="relative bg-white dark:bg-[#18181b] rounded-3xl border border-black/[0.06] dark:border-white/[0.08] overflow-hidden shadow-sm">
              <div className="w-full aspect-[4/3] sm:aspect-square bg-[#f5f5f7] dark:bg-[#27272a] overflow-hidden relative">
                {currentMedia?.type === 'video' ? (
                  <video
                    key={currentMedia.id}
                    src={currentMedia.url}
                    controls
                    playsInline
                    className="w-full h-full object-contain bg-black"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => currentMedia && setLightboxItem(currentMedia)}
                    aria-label={currentMedia ? `Inspect ${product.name} image` : product.name}
                    className={`block w-full h-full ${
                      currentMedia ? 'cursor-zoom-in group' : 'cursor-default'
                    }`}
                  >
                    <ProductImage
                      src={currentMedia?.url || ''}
                      alt={product.name}
                      className={`w-full h-full object-cover transition-transform duration-300 ${
                        currentMedia ? 'group-hover:scale-[1.03]' : ''
                      } ${!isOrderable ? 'opacity-60 grayscale' : ''}`}
                    />
                  </button>
                )}

                {currentMedia && (
                  <button
                    type="button"
                    onClick={() => setLightboxItem(currentMedia)}
                    aria-label="Open full screen media"
                    className="absolute bottom-3 right-3 w-9 h-9 rounded-full bg-white/90 dark:bg-[#18181b]/90 text-[#1d1d1f] dark:text-[#f5f5f7] shadow-md flex items-center justify-center hover:scale-105 transition-transform"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                )}

                {galleryMedia.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => stepGallery(-1)}
                      aria-label="Previous product media"
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/85 dark:bg-[#18181b]/85 text-[#1d1d1f] dark:text-[#f5f5f7] shadow-md flex items-center justify-center hover:bg-white dark:hover:bg-[#27272a]"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stepGallery(1)}
                      aria-label="Next product media"
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/85 dark:bg-[#18181b]/85 text-[#1d1d1f] dark:text-[#f5f5f7] shadow-md flex items-center justify-center hover:bg-white dark:hover:bg-[#27272a]"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/55 text-white text-[11px] font-medium tabular-nums">
                      {activeMediaIdx + 1} / {galleryMedia.length}
                    </span>
                  </>
                )}
              </div>
            </div>

            {galleryMedia.length > 1 && (
              <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1 snap-x">
                {galleryMedia.map((item, idx) => {
                  const selected = idx === activeMediaIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveMediaIdx(idx)}
                      aria-label={`View media ${idx + 1}${item.type === 'video' ? ' (video)' : ''}`}
                      className={`relative w-16 h-16 rounded-xl overflow-hidden bg-[#f5f5f7] dark:bg-[#27272a] shrink-0 snap-start border-2 transition-all ${
                        selected
                          ? 'border-[#0071e3] shadow-sm'
                          : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                    >
                      {item.type === 'video' ? (
                        <video
                          src={item.url}
                          muted
                          playsInline
                          preload="metadata"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ProductImage
                          src={item.url}
                          alt={`${product.name} ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                      )}
                      {item.type === 'video' && (
                        <span className="absolute inset-0 bg-black/25 flex items-center justify-center text-white">
                          <Film className="w-4 h-4 drop-shadow" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Column 2: Title, Price, About this item + Review Media Horizontal Slider & Specs */}
          <div className="lg:col-span-4 space-y-6">
            <div>
              <div className="flex items-center gap-2 text-xs text-[#6e6e73] dark:text-[#a1a1aa] mb-2">
                <span>{product.category || 'General'}</span>
                {product.sku && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">SKU {product.sku}</span>
                  </>
                )}
              </div>

              <h1 className="text-2xl sm:text-[28px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] tracking-tight leading-tight [text-wrap:balance]">
                {product.name}
              </h1>

              {/* Price Row */}
              <div className="mt-4 pt-4 border-t border-black/[0.06] dark:border-white/[0.08]">
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  <span className="text-3xl font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] tabular-nums">
                    {formatCurrency(activePrice, store.currency)}
                  </span>
                  {hasSale && (
                    <span className="text-base text-[#86868b] line-through tabular-nums">
                      {formatCurrency(product.price, store.currency)}
                    </span>
                  )}
                </div>
                {hasSale && (
                  <p className="text-xs font-medium text-[#248a3d] dark:text-[#34c759] mt-1 tabular-nums">
                    Save {formatCurrency(savingsAmount, store.currency)} ({savingsPercent}% off)
                  </p>
                )}

                <div className="mt-3 flex items-center gap-1.5 text-sm font-medium">
                  {isOrderable ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-[#248a3d] dark:text-[#34c759] shrink-0" />
                      <span className="text-[#248a3d] dark:text-[#34c759]">
                        {product.stockQty !== null
                          ? `In stock · ${product.stockQty} available`
                          : 'In stock'}
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4 text-[#d70015] dark:text-[#ff6961] shrink-0" />
                      <span className="text-[#d70015] dark:text-[#ff6961]">Currently unavailable</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* About this item + Horizontal Review Media Slider */}
            <section className="pt-5 border-t border-black/[0.06] dark:border-white/[0.08] space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] mb-2.5">
                  About this item
                </h2>
                {product.description ? (
                  <p className="text-sm text-[#424245] dark:text-[#d4d4d8] leading-relaxed whitespace-pre-line">
                    {product.description}
                  </p>
                ) : (
                  <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] leading-relaxed">
                    Message {displayName} directly to ask about sizing, materials, color options, or delivery details.
                  </p>
                )}
              </div>

              {reviewMedia.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                      Photos &amp; reviews ({reviewMedia.length})
                    </h3>
                    {reviewMedia.length > 1 && (
                      <div className="hidden sm:flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => scrollReviewSlider(-1)}
                          aria-label="Scroll review slider left"
                          className="w-7 h-7 rounded-full bg-[#f5f5f7] dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center justify-center hover:bg-[#e8e8ed] dark:hover:bg-[#3f3f46]"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => scrollReviewSlider(1)}
                          aria-label="Scroll review slider right"
                          className="w-7 h-7 rounded-full bg-[#f5f5f7] dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center justify-center hover:bg-[#e8e8ed] dark:hover:bg-[#3f3f46]"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div
                    ref={reviewSliderRef}
                    data-testid="review-media-slider"
                    className="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory scroll-smooth"
                  >
                    {reviewMedia.map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setLightboxItem(item)}
                        className="w-44 sm:w-48 shrink-0 snap-start bg-white dark:bg-[#18181b] rounded-2xl border border-black/[0.06] dark:border-white/[0.08] overflow-hidden text-left shadow-sm hover:shadow-md transition-shadow"
                      >
                        <div className="relative aspect-[4/3] bg-[#f5f5f7] dark:bg-[#27272a]">
                          {item.type === 'video' ? (
                            <video
                              src={item.url}
                              muted
                              playsInline
                              preload="metadata"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ProductImage
                              src={item.url}
                              alt={item.caption || `Review media ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          )}
                          {item.type === 'video' && (
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/65 text-white text-[10px] font-medium inline-flex items-center gap-1">
                              <Film className="w-3 h-3" />
                              Video
                            </span>
                          )}
                        </div>
                        {item.caption && (
                          <p className="px-3 py-2 text-[11px] text-[#424245] dark:text-[#d4d4d8] line-clamp-2">
                            {item.caption}
                          </p>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Product Details Specifications */}
            <section className="pt-5 border-t border-black/[0.06] dark:border-white/[0.08]">
              <h2 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] mb-3">
                Product details
              </h2>
              <dl className="divide-y divide-black/[0.05] dark:divide-white/[0.06] text-sm border-y border-black/[0.05] dark:border-white/[0.06]">
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-[#6e6e73] dark:text-[#a1a1aa]">Category</dt>
                  <dd className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7] text-right">
                    {product.category || 'General'}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-[#6e6e73] dark:text-[#a1a1aa]">Availability</dt>
                  <dd className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7] text-right">
                    {isOrderable ? 'In stock' : 'Sold out'}
                  </dd>
                </div>
                {product.sku && (
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-[#6e6e73] dark:text-[#a1a1aa]">Product code</dt>
                    <dd className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7] tabular-nums text-right">
                      {product.sku}
                    </dd>
                  </div>
                )}
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-[#6e6e73] dark:text-[#a1a1aa]">Sold by</dt>
                  <dd className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7] text-right">
                    {displayName}
                  </dd>
                </div>
                {store.location && (
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-[#6e6e73] dark:text-[#a1a1aa]">Location</dt>
                    <dd className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7] text-right">
                      {store.location}
                    </dd>
                  </div>
                )}
                {store.businessHours && (
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-[#6e6e73] dark:text-[#a1a1aa]">Hours</dt>
                    <dd className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7] text-right">
                      {store.businessHours}
                    </dd>
                  </div>
                )}
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-[#6e6e73] dark:text-[#a1a1aa]">How to order</dt>
                  <dd className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7] text-right">
                    Direct Chat to Buy
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          {/* Column 3: Direct Chat to Buy Box */}
          <aside className="lg:col-span-3 lg:sticky lg:top-20 space-y-4">
            <div className="bg-white dark:bg-[#18181b] rounded-3xl border border-black/[0.08] dark:border-white/[0.1] p-5 shadow-sm space-y-4">
              <div>
                <p className="text-2xl font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] tabular-nums">
                  {formatCurrency(activePrice * qty, store.currency)}
                </p>
                {qty > 1 && (
                  <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] mt-0.5 tabular-nums">
                    {formatCurrency(activePrice, store.currency)} each
                  </p>
                )}
                <p
                  className={`text-xs font-medium mt-2 ${
                    isOrderable
                      ? 'text-[#248a3d] dark:text-[#34c759]'
                      : 'text-[#d70015] dark:text-[#ff6961]'
                  }`}
                >
                  {isOrderable ? 'Ready to order via chat' : 'Currently unavailable'}
                </p>
              </div>

              {isOrderable && (
                <div className="flex items-center justify-between pt-3 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <span className="text-xs font-medium text-[#424245] dark:text-[#d4d4d8]">Quantity</span>
                  <div className="flex items-center gap-2 bg-[#f5f5f7] dark:bg-[#27272a] rounded-full p-1">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      disabled={qty <= 1}
                      onClick={() => setQty((prev) => Math.max(1, prev - 1))}
                      className="w-8 h-8 rounded-full bg-white dark:bg-[#18181b] text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center justify-center shadow-sm disabled:opacity-40"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center text-sm font-semibold tabular-nums">
                      {qty}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      disabled={qty >= maxStock}
                      onClick={() => setQty((prev) => Math.min(maxStock, prev + 1))}
                      className="w-8 h-8 rounded-full bg-white dark:bg-[#18181b] text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center justify-center shadow-sm disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={!isOrderable}
                onClick={() => onAddToCart(product, qty)}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-white/[0.1] dark:hover:bg-white/[0.16] text-[#1d1d1f] dark:text-[#f5f5f7] font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span>{isOrderable ? 'Add to Cart' : 'Sold Out'}</span>
              </button>

              <button
                type="button"
                disabled={!isOrderable || !activeChannel}
                onClick={() =>
                  activeChannel && onChatToBuy(product, activeChannel.platform, qty)
                }
                style={
                  isOrderable && activeChannel
                    ? {backgroundColor: activeChannelMeta.brandColor}
                    : undefined
                }
                className="w-full min-h-[48px] py-3 px-4 rounded-full hover:opacity-95 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-opacity disabled:bg-[#f5f5f7] dark:disabled:bg-[#27272a] disabled:text-[#86868b] disabled:cursor-not-allowed shadow-sm"
              >
                {activeChannel?.platform === 'instagram' ? (
                  <Instagram className="w-4 h-4 shrink-0" />
                ) : (
                  <MessageCircle className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {!isOrderable
                    ? 'Sold Out'
                    : activeChannel
                      ? 'Chat to Buy'
                      : 'DM Link Not Set'}
                </span>
              </button>
              {activeChannel && isOrderable && (
                <p className="text-[11px] text-center text-[#6e6e73] dark:text-[#a1a1aa]">
                  Opens {activeChannelMeta.shortLabel} directly with this item
                </p>
              )}

              <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyProductLink()}
                  className="flex-1 min-h-[36px] text-xs font-medium text-[#424245] dark:text-[#d4d4d8] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] inline-flex items-center justify-center gap-1.5 rounded-lg hover:bg-[#f5f5f7] dark:hover:bg-[#27272a] transition-colors"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#248a3d] dark:text-[#34c759]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3.5 h-3.5" />
                      Copy link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onOpenShareStore}
                  className="flex-1 min-h-[36px] text-xs font-medium text-[#424245] dark:text-[#d4d4d8] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7] inline-flex items-center justify-center gap-1.5 rounded-lg hover:bg-[#f5f5f7] dark:hover:bg-[#27272a] transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Share store
                </button>
              </div>
            </div>

            {/* Seller Card */}
            <div className="bg-white dark:bg-[#18181b] rounded-3xl border border-black/[0.06] dark:border-white/[0.08] p-4 shadow-sm">
              <div className="flex items-center gap-3">
                {store.logoUrl ? (
                  <img
                    src={store.logoUrl}
                    alt={displayName}
                    className="w-11 h-11 rounded-2xl object-cover bg-[#f5f5f7] dark:bg-[#27272a] shrink-0"
                  />
                ) : (
                  <div
                    className="w-11 h-11 rounded-2xl text-white flex items-center justify-center text-base font-semibold shrink-0"
                    style={{backgroundColor: store.bannerColor || '#1d1d1f'}}
                  >
                    {(store.logoText || displayName[0] || 'S').toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1aa]">Sold by</p>
                  <p className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                    {displayName}
                  </p>
                </div>
              </div>
              {(store.location || store.businessHours) && (
                <div className="mt-3 space-y-1 text-xs text-[#6e6e73] dark:text-[#a1a1aa]">
                  {store.location && (
                    <p className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{store.location}</span>
                    </p>
                  )}
                  {store.businessHours && (
                    <p className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{store.businessHours}</span>
                    </p>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={onBack}
                className="mt-3 w-full min-h-[38px] rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-[#27272a] dark:hover:bg-[#3f3f46] text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7] transition-colors"
              >
                Browse all products
              </button>
            </div>
          </aside>
        </div>

        {/* Related Products */}
        {relatedProducts.length > 0 && (
          <section className="mt-12 pt-8 border-t border-black/[0.06] dark:border-white/[0.08]">
            <div className="flex items-center justify-between gap-3 mb-5">
              <h2 className="text-lg sm:text-xl font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] tracking-tight">
                More from {displayName}
              </h2>
              <button
                type="button"
                onClick={onBack}
                className="text-xs font-medium text-[#0071e3] hover:underline whitespace-nowrap shrink-0"
              >
                View all
              </button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-5">
              {relatedProducts.map((rel) => {
                const relPrice = rel.salePrice ?? rel.price;
                const cover = getProductCoverImageUrl(rel);
                return (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => onSelectProduct(rel)}
                    className="group bg-white dark:bg-[#18181b] rounded-3xl border border-black/[0.06] dark:border-white/[0.08] overflow-hidden shadow-sm hover:shadow-md transition-all text-left flex flex-col"
                  >
                    <div className="aspect-[4/3] bg-[#f5f5f7] dark:bg-[#27272a] overflow-hidden w-full">
                      <ProductImage
                        src={cover.url}
                        alt={rel.name}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </div>
                    <div className="p-3.5 sm:p-4 flex flex-col flex-1 justify-between">
                      <div>
                        <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1aa] truncate">
                          {rel.category || 'General'}
                        </p>
                        <h3 className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] line-clamp-2 mt-0.5 group-hover:text-[#0071e3] transition-colors">
                          {rel.name}
                        </h3>
                      </div>
                      <div className="mt-2.5 flex items-baseline gap-1.5">
                        <span className="text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] tabular-nums">
                          {formatCurrency(relPrice, store.currency)}
                        </span>
                        {rel.salePrice !== null && (
                          <span className="text-[11px] text-[#86868b] line-through tabular-nums">
                            {formatCurrency(rel.price, store.currency)}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </main>

      {/* Mobile Sticky Bottom Chat to Buy Bar */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#121215]/95 backdrop-blur-xl border-t border-black/[0.08] dark:border-white/[0.1] px-4 py-2.5 pb-safe">
        <div className="flex items-center gap-3 max-w-xl mx-auto">
          <div className="min-w-0 shrink-0 mr-auto">
            <p className="text-base font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] leading-tight tabular-nums">
              {formatCurrency(activePrice * qty, store.currency)}
            </p>
            <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1aa] leading-tight mt-0.5 tabular-nums">
              {isOrderable ? `Qty ${qty} · ${activeChannelMeta.shortLabel}` : 'Sold out'}
            </p>
          </div>
          <button
            type="button"
            disabled={!isOrderable}
            onClick={() => onAddToCart(product, qty)}
            className="h-11 px-4 rounded-full bg-[#f5f5f7] dark:bg-white/[0.12] text-[#1d1d1f] dark:text-[#f5f5f7] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-40 whitespace-nowrap"
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span>Add</span>
          </button>
          <button
            type="button"
            disabled={!isOrderable || !activeChannel}
            onClick={() =>
              activeChannel && onChatToBuy(product, activeChannel.platform, qty)
            }
            style={
              isOrderable && activeChannel
                ? {backgroundColor: activeChannelMeta.brandColor}
                : undefined
            }
            className="h-11 px-5 rounded-full text-white text-sm font-semibold flex items-center justify-center gap-2 shrink-0 disabled:bg-[#f5f5f7] dark:disabled:bg-[#27272a] disabled:text-[#86868b] shadow-sm whitespace-nowrap"
          >
            {activeChannel?.platform === 'instagram' ? (
              <Instagram className="w-4 h-4 shrink-0" />
            ) : (
              <MessageCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{isOrderable ? 'Chat to Buy' : 'Sold Out'}</span>
          </button>
        </div>
      </div>

      {/* Fullscreen Image & Video Lightbox */}
      {lightboxItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Full view of ${lightboxItem.caption || product.name}`}
          onClick={() => setLightboxItem(null)}
          className="fixed inset-0 z-[80] bg-black/92 backdrop-blur-md flex flex-col items-center justify-center p-4 gap-3"
        >
          <button
            type="button"
            onClick={() => setLightboxItem(null)}
            aria-label="Close full screen media"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
          {lightboxItem.type === 'video' ? (
            <video
              src={lightboxItem.url}
              controls
              autoPlay
              playsInline
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-[82vh] rounded-2xl shadow-2xl"
            />
          ) : (
            <img
              src={lightboxItem.url}
              alt={lightboxItem.caption || product.name}
              onClick={(e) => e.stopPropagation()}
              className="max-w-full max-h-[82vh] object-contain rounded-2xl shadow-2xl"
            />
          )}
          {lightboxItem.caption && (
            <p className="text-sm text-white/90 text-center max-w-lg px-4">
              {lightboxItem.caption}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
