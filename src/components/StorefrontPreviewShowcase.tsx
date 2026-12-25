import {useRef, useState} from 'react';
import {AnimatePresence, motion, useScroll, useTransform} from 'framer-motion';
import {Lock, MessageCircle, Monitor, Share2, Smartphone} from 'lucide-react';
import {ProductImage} from './ProductImage';
import {APPLE_EASE, APPLE_SPRING, Tilt3DCard} from './AppleMotion';

interface PreviewProduct {
  id: string;
  name: string;
  category: 'Bags' | 'Home' | 'Drinkware';
  price: number;
  salePrice: number | null;
  image: string;
}

const PREVIEW_CATEGORIES = ['All', 'Bags', 'Home', 'Drinkware'] as const;

const PREVIEW_PRODUCTS: PreviewProduct[] = [
  {
    id: 'preview-tote',
    name: 'Heavyweight Linen Tote',
    category: 'Bags',
    price: 42,
    salePrice: 36,
    image: '/src/assets/images/demo_store_tote_1798127182620.jpg',
  },
  {
    id: 'preview-mug',
    name: 'Speckled Stoneware Mug',
    category: 'Home',
    price: 24,
    salePrice: null,
    image: '/src/assets/images/demo_store_mug_1798127182772.jpg',
  },
  {
    id: 'preview-tumbler',
    name: 'Insulated Graphite Tumbler',
    category: 'Drinkware',
    price: 38,
    salePrice: 32,
    image: '/src/assets/images/demo_store_tumbler_1798127183456.jpg',
  },
  {
    id: 'preview-candle',
    name: 'Amber Glass Soy Candle',
    category: 'Home',
    price: 28,
    salePrice: null,
    image: '/src/assets/images/demo_store_candle_1798127182244.jpg',
  },
];

function fmt(amount: number) {
  return `$${amount.toFixed(0)}`;
}

export function StorefrontPreviewShowcase() {
  const [previewMode, setPreviewMode] = useState<'pc' | 'phone'>('pc');
  const stageRef = useRef<HTMLDivElement>(null);

  const {scrollYProgress} = useScroll({
    target: stageRef,
    offset: ['start end', 'end start'],
  });
  const scrollScale = useTransform(scrollYProgress, [0, 0.42, 1], [0.94, 1, 0.98]);
  const scrollY = useTransform(scrollYProgress, [0, 0.42, 1], [28, 0, -18]);
  const scrollRotateX = useTransform(scrollYProgress, [0, 0.42, 1], [6, 0, -2]);

  const desktopFrame = (
    <Tilt3DCard maxTilt={5} className="max-w-4xl mx-auto rounded-3xl">
      <div className="rounded-3xl bg-white dark:bg-[#18181b] border border-black/[0.08] dark:border-white/[0.1] shadow-[0_24px_80px_rgba(0,0,0,0.08)] dark:shadow-[0_24px_80px_rgba(0,0,0,0.55)] overflow-hidden text-left flex flex-col">
        {/* Browser Chrome */}
        <div className="h-11 bg-[#f5f5f7] dark:bg-[#121215] border-b border-black/[0.06] dark:border-white/[0.08] px-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-black/15 dark:bg-white/20" />
            <span className="w-2.5 h-2.5 rounded-full bg-black/10 dark:bg-white/15" />
            <span className="w-2.5 h-2.5 rounded-full bg-black/10 dark:bg-white/15" />
          </div>
          <div className="px-3.5 py-1 rounded-full bg-white dark:bg-[#27272a] text-[11px] text-[#6e6e73] dark:text-[#d4d4d8] font-medium flex items-center gap-1.5 truncate max-w-[240px]">
            <Lock className="w-3 h-3 shrink-0" />
            <span className="truncate">yourstore.stora.app</span>
          </div>
          <div className="w-7 h-7 rounded-full bg-white dark:bg-[#27272a] text-[#1d1d1f] dark:text-[#f5f5f7] inline-flex items-center justify-center border border-black/[0.06] dark:border-white/[0.08] shrink-0">
            <Share2 className="w-3 h-3" />
          </div>
        </div>

        {/* Storefront Content */}
        <div className="p-5 sm:p-6 bg-[#fbfbfd] dark:bg-[#09090b] flex-1 flex flex-col">
          {/* Store Banner */}
          <div className="rounded-2xl bg-[#1d1d1f] dark:bg-[#1f1f24] text-white p-4 sm:p-5 flex items-center justify-between gap-3 border border-transparent dark:border-white/[0.06]">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-white text-[#1d1d1f] font-semibold text-lg sm:text-xl flex items-center justify-center shrink-0">
                Y
              </div>
              <div className="min-w-0">
                <p className="text-base sm:text-lg font-semibold leading-tight truncate">
                  Your Store
                </p>
                <p className="text-xs text-white/75 truncate mt-0.5">
                  Interactive storefront preview · Add to Cart &amp; Direct DM
                </p>
              </div>
            </div>
            <div className="h-9 px-3.5 rounded-full bg-[#25D366] text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Message</span>
            </div>
          </div>

          {/* Category Row */}
          <div className="flex items-center gap-1.5 overflow-hidden mt-4 mb-4">
            {PREVIEW_CATEGORIES.map((cat, idx) => (
              <span
                key={cat}
                className={`h-8 px-3.5 rounded-full text-xs font-medium whitespace-nowrap inline-flex items-center shrink-0 ${
                  idx === 0
                    ? 'bg-[#1d1d1f] dark:bg-[#f5f5f7] text-white dark:text-[#09090b]'
                    : 'bg-white dark:bg-[#18181b] border border-black/[0.08] dark:border-white/[0.1] text-[#424245] dark:text-[#d4d4d8]'
                }`}
              >
                {cat}
              </span>
            ))}
          </div>

          {/* Product Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 flex-1">
            {PREVIEW_PRODUCTS.map((product, idx) => {
              const price = product.salePrice ?? product.price;
              return (
                <motion.div
                  key={product.id}
                  initial={{opacity: 0, y: 18, scale: 0.96}}
                  whileInView={{opacity: 1, y: 0, scale: 1}}
                  viewport={{once: true, amount: 'some'}}
                  transition={{duration: 0.5, delay: 0.06 * idx, ease: APPLE_EASE}}
                  className="bg-white dark:bg-[#18181b] rounded-2xl border border-black/[0.06] dark:border-white/[0.08] overflow-hidden flex flex-col"
                >
                  <div className="aspect-[4/3] bg-[#f5f5f7] dark:bg-[#27272a] overflow-hidden w-full">
                    <ProductImage
                      src={product.image}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-3 flex flex-col flex-1 justify-between">
                    <div>
                      <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1aa]">
                        {product.category}
                        {product.salePrice !== null && ' · Sale'}
                      </p>
                      <p className="text-xs sm:text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] leading-snug mt-0.5 line-clamp-2">
                        {product.name}
                      </p>
                    </div>
                    <div className="mt-2.5 pt-2 border-t border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-1.5">
                      <div className="min-w-0">
                        <span className="text-xs sm:text-sm font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] tabular-nums">
                          {fmt(price)}
                        </span>
                        {product.salePrice !== null && (
                          <span className="text-[10px] text-[#86868b] line-through ml-1 tabular-nums">
                            {fmt(product.price)}
                          </span>
                        )}
                      </div>
                      <span className="h-7 px-2.5 rounded-full bg-[#25D366] text-white text-[10px] font-medium inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                        <MessageCircle className="w-2.5 h-2.5" />
                        <span>Chat</span>
                      </span>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>
    </Tilt3DCard>
  );

  const phoneFrame = (
    <Tilt3DCard maxTilt={9} className="mx-auto w-[292px] sm:w-[310px] rounded-[44px]">
      <div className="w-full rounded-[44px] bg-[#1d1d1f] dark:bg-[#27272a] p-[10px] shadow-[0_28px_70px_rgba(0,0,0,0.22)] dark:shadow-[0_28px_70px_rgba(0,0,0,0.65)] ring-1 ring-black/15 dark:ring-white/15 shrink-0 text-left">
        <div className="rounded-[34px] bg-[#fbfbfd] dark:bg-[#09090b] overflow-hidden flex flex-col h-[540px] relative">
          {/* Status Bar + Dynamic Island */}
          <div className="h-9 px-5 pt-1.5 flex items-center justify-between bg-[#fbfbfd] dark:bg-[#09090b] shrink-0">
            <span className="text-[11px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] tabular-nums">
              9:41
            </span>
            <div className="w-[70px] h-[19px] rounded-full bg-[#1d1d1f] dark:bg-black" />
            <div className="flex items-center gap-1">
              <span className="w-3.5 h-2 rounded-[2px] border border-[#1d1d1f]/60 dark:border-white/60 p-[1px] inline-flex items-center">
                <span className="w-full h-full bg-[#1d1d1f] dark:bg-[#f5f5f7] rounded-[1px]" />
              </span>
            </div>
          </div>

          {/* Sticky Mobile Store Navigation Bar */}
          <div className="h-11 px-3.5 bg-[#fbfbfd]/95 dark:bg-[#09090b]/95 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-lg bg-[#1d1d1f] dark:bg-[#f5f5f7] text-white dark:text-[#09090b] text-[11px] font-semibold flex items-center justify-center shrink-0">
                Y
              </div>
              <span className="text-[13px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] truncate">
                Your Store
              </span>
            </div>
            <div className="w-7 h-7 rounded-full text-[#1d1d1f] dark:text-[#f5f5f7] flex items-center justify-center shrink-0">
              <Share2 className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* Phone Body */}
          <div className="flex-1 overflow-hidden px-3 py-3 space-y-3 pb-16">
            <div className="rounded-2xl bg-[#1d1d1f] dark:bg-[#1f1f24] text-white p-3.5 flex items-center gap-3 border border-transparent dark:border-white/[0.06]">
              <div className="w-9 h-9 rounded-xl bg-white text-[#1d1d1f] font-semibold text-base flex items-center justify-center shrink-0">
                Y
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold leading-tight truncate">
                  Your Store
                </p>
                <p className="text-[10px] text-white/75 truncate mt-0.5">
                  Interactive preview · Add to Cart &amp; DM
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-hidden">
              {PREVIEW_CATEGORIES.map((cat, idx) => (
                <span
                  key={cat}
                  className={`h-7 px-3 rounded-full text-[11px] font-medium whitespace-nowrap inline-flex items-center shrink-0 ${
                    idx === 0
                      ? 'bg-[#1d1d1f] dark:bg-[#f5f5f7] text-white dark:text-[#09090b]'
                      : 'bg-white dark:bg-[#18181b] border border-black/[0.08] dark:border-white/[0.1] text-[#424245] dark:text-[#d4d4d8]'
                  }`}
                >
                  {cat}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {PREVIEW_PRODUCTS.map((product) => {
                const price = product.salePrice ?? product.price;
                return (
                  <div
                    key={product.id}
                    className="bg-white dark:bg-[#18181b] rounded-2xl border border-black/[0.06] dark:border-white/[0.08] overflow-hidden flex flex-col"
                  >
                    <div className="aspect-[4/3] bg-[#f5f5f7] dark:bg-[#27272a] w-full overflow-hidden">
                      <ProductImage
                        src={product.image}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-2 flex flex-col flex-1 justify-between">
                      <div>
                        <p className="text-[10px] text-[#6e6e73] dark:text-[#a1a1aa] truncate">
                          {product.category}
                        </p>
                        <p className="text-[11px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] leading-snug line-clamp-1 mt-0.5">
                          {product.name}
                        </p>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-1">
                        <span className="text-[11px] font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] tabular-nums">
                          {fmt(price)}
                        </span>
                        <span className="h-5 px-2 rounded-full bg-[#25D366] text-white text-[9px] font-medium inline-flex items-center gap-0.5 shrink-0">
                          <MessageCircle className="w-2.5 h-2.5" />
                          <span>Buy</span>
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom Chat CTA */}
          <div className="absolute bottom-0 left-0 right-0 bg-white/95 dark:bg-[#121215]/95 border-t border-black/[0.06] dark:border-white/[0.08] px-3 pt-2 pb-2.5">
            <div className="w-full h-9 px-3 rounded-xl bg-[#25D366] text-white text-xs font-semibold flex items-center justify-center gap-1.5">
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Message Your Store</span>
            </div>
            <div className="w-24 h-1 rounded-full bg-black/15 dark:bg-white/20 mx-auto mt-2" />
          </div>
        </div>
      </div>
    </Tilt3DCard>
  );

  return (
    <div ref={stageRef} className="mt-12 sm:mt-16" style={{perspective: 1400}}>
      {/* Tiny top Phone / PC switch with sliding spring indicator */}
      <div className="flex justify-center mb-6">
        <div
          role="tablist"
          aria-label="Preview device mode"
          className="relative inline-flex items-center p-1 rounded-full bg-black/[0.05] dark:bg-white/[0.08] border border-black/[0.06] dark:border-white/[0.1]"
        >
          {(
            [
              {id: 'phone', label: 'Phone', icon: Smartphone},
              {id: 'pc', label: 'PC', icon: Monitor},
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = previewMode === item.id;
            return (
              <motion.button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                whileTap={{scale: 0.94}}
                onClick={() => setPreviewMode(item.id)}
                className={`relative h-7 px-3.5 rounded-full text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap z-10 ${
                  active
                    ? 'text-[#1d1d1f] dark:text-[#f5f5f7]'
                    : 'text-[#6e6e73] dark:text-[#a1a1aa] hover:text-[#1d1d1f] dark:hover:text-[#f5f5f7]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="previewDevicePill"
                    transition={APPLE_SPRING}
                    className="absolute inset-0 rounded-full bg-white dark:bg-[#27272a] shadow-sm -z-10"
                  />
                )}
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Scroll-linked 3D preview stage */}
      <motion.div
        style={{
          scale: scrollScale,
          y: scrollY,
          rotateX: scrollRotateX,
          transformStyle: 'preserve-3d',
        }}
        className="select-none will-change-transform"
        aria-hidden="true"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={previewMode}
            initial={{
              opacity: 0,
              rotateY: previewMode === 'phone' ? -18 : 18,
              scale: 0.93,
              y: 14,
            }}
            animate={{opacity: 1, rotateY: 0, scale: 1, y: 0}}
            exit={{
              opacity: 0,
              rotateY: previewMode === 'phone' ? 16 : -16,
              scale: 0.94,
              y: -10,
            }}
            transition={{duration: 0.48, ease: APPLE_EASE}}
            style={{transformStyle: 'preserve-3d'}}
            className="flex justify-center"
          >
            {previewMode === 'pc' ? (
              <div className="w-full">{desktopFrame}</div>
            ) : (
              phoneFrame
            )}
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
