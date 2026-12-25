import {useEffect, useState, type FormEvent} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {
  Instagram,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {ProductImage} from './ProductImage';
import {APPLE_EASE, APPLE_SPRING, tapSpringProps} from './AppleMotion';
import {
  calculateCartTotals,
  formatCurrency,
  getActiveDmChannel,
  getDmChannelMeta,
} from '../utils/storeLogic';
import type {BuyerProfile, CartItem, StoreProfile} from '../types';

interface CartDrawerProps {
  open: boolean;
  store: StoreProfile;
  items: CartItem[];
  buyerProfile: BuyerProfile;
  onClose: () => void;
  onUpdateQty: (productId: string, nextQty: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onUpdateBuyerProfile: (next: BuyerProfile) => void;
  onSendOrder: (profile: BuyerProfile) => void;
}

export function CartDrawer({
  open,
  store,
  items,
  buyerProfile,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onUpdateBuyerProfile,
  onSendOrder,
}: CartDrawerProps) {
  const [name, setName] = useState(buyerProfile.customerName);
  const [phone, setPhone] = useState(buyerProfile.customerPhone);
  const [address, setAddress] = useState(buyerProfile.customerAddress);
  const [note, setNote] = useState(buyerProfile.note);

  useEffect(() => {
    if (!open) return;
    setName(buyerProfile.customerName);
    setPhone(buyerProfile.customerPhone);
    setAddress(buyerProfile.customerAddress);
    setNote(buyerProfile.note);
  }, [open, buyerProfile]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const {totalQuantity, subtotal} = calculateCartTotals(items);
  const activeChannel = getActiveDmChannel(store);
  const channelMeta = getDmChannelMeta(activeChannel?.platform ?? 'whatsapp');

  const syncField = (patch: Partial<BuyerProfile>) => {
    const next: BuyerProfile = {
      customerName: patch.customerName ?? name,
      customerPhone: patch.customerPhone ?? phone,
      customerAddress: patch.customerAddress ?? address,
      note: patch.note ?? note,
    };
    onUpdateBuyerProfile(next);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;
    const nextProfile: BuyerProfile = {
      customerName: name.trim(),
      customerPhone: phone.trim(),
      customerAddress: address.trim(),
      note: note.trim(),
    };
    onUpdateBuyerProfile(nextProfile);
    onSendOrder(nextProfile);
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[70] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Shopping cart"
        >
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            transition={{duration: 0.22}}
            onClick={onClose}
            className="absolute inset-0 bg-black/45 backdrop-blur-sm"
          />

          <motion.div
            initial={{x: '100%'}}
            animate={{x: 0}}
            exit={{x: '100%'}}
            transition={{duration: 0.34, ease: APPLE_EASE}}
            className="relative w-full max-w-md h-full bg-white dark:bg-[#121215] text-[#1d1d1f] dark:text-[#f5f5f7] shadow-2xl flex flex-col border-l border-black/[0.08] dark:border-white/[0.1]"
          >
            {/* Header */}
            <div className="px-5 h-16 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#0071e3]/12 text-[#0071e3] dark:text-[#66b0ff] flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-semibold text-base leading-tight">Your Cart</h2>
                  <p className="text-[11px] text-[#6e6e73] dark:text-[#a1a1aa] tabular-nums">
                    {totalQuantity} {totalQuantity === 1 ? 'item' : 'items'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearCart}
                    className="px-2.5 py-1.5 rounded-full text-xs font-medium text-[#6e6e73] hover:text-[#ff3b30] hover:bg-red-50 dark:hover:bg-[#ff453a]/15 transition-colors"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close cart"
                  className="w-9 h-9 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.1] flex items-center justify-center transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {items.length === 0 ? (
                <div className="py-20 text-center">
                  <div className="w-16 h-16 rounded-full bg-[#f5f5f7] dark:bg-white/[0.08] text-[#86868b] flex items-center justify-center mx-auto mb-4">
                    <ShoppingBag className="w-7 h-7 stroke-[1.5]" />
                  </div>
                  <p className="text-base font-semibold">Your cart is empty</p>
                  <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] mt-1 max-w-[220px] mx-auto">
                    Add products from {store.name || 'the store'} and send your order straight to the seller’s DM.
                  </p>
                </div>
              ) : (
                <>
                  <ul className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                    {items.map((item) => (
                      <motion.li
                        key={item.productId}
                        layout
                        initial={{opacity: 0, y: 8}}
                        animate={{opacity: 1, y: 0}}
                        exit={{opacity: 0, x: 24}}
                        transition={APPLE_SPRING}
                        className="py-3.5 first:pt-0 flex items-center gap-3"
                      >
                        <div className="w-14 h-14 rounded-2xl overflow-hidden bg-[#f5f5f7] dark:bg-white/[0.08] shrink-0">
                          <ProductImage
                            src={item.image}
                            alt={item.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold truncate">{item.name}</p>
                          <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] tabular-nums">
                            {formatCurrency(item.unitPrice, store.currency)} each
                          </p>
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-1.5 bg-[#f5f5f7] dark:bg-white/[0.08] rounded-full p-0.5">
                              <button
                                type="button"
                                aria-label={`Decrease quantity of ${item.name}`}
                                onClick={() => onUpdateQty(item.productId, item.quantity - 1)}
                                className="w-6 h-6 rounded-full bg-white dark:bg-[#27272a] flex items-center justify-center shadow-sm"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="w-5 text-center text-xs font-semibold tabular-nums">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                aria-label={`Increase quantity of ${item.name}`}
                                onClick={() => onUpdateQty(item.productId, item.quantity + 1)}
                                className="w-6 h-6 rounded-full bg-white dark:bg-[#27272a] flex items-center justify-center shadow-sm"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            <span className="text-xs font-semibold tabular-nums">
                              {formatCurrency(item.unitPrice * item.quantity, store.currency)}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.productId)}
                          aria-label={`Remove ${item.name}`}
                          className="p-2 rounded-full text-[#86868b] hover:text-[#ff3b30] hover:bg-red-50 dark:hover:bg-[#ff453a]/15 shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </motion.li>
                    ))}
                  </ul>

                  {/* Optional Buyer Delivery Details */}
                  <form
                    id="cart-order-form"
                    onSubmit={handleSubmit}
                    className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08] space-y-3"
                  >
                    <p className="text-xs font-semibold text-[#424245] dark:text-[#d4d4d8]">
                      Your details (optional)
                    </p>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        syncField({customerName: e.target.value});
                      }}
                      placeholder="Your name"
                      aria-label="Your name"
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#f5f5f7] dark:bg-white/[0.08] text-sm outline-none focus:ring-2 focus:ring-[#0071e3]/35"
                    />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        syncField({customerPhone: e.target.value});
                      }}
                      placeholder="Phone number"
                      aria-label="Phone number"
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#f5f5f7] dark:bg-white/[0.08] text-sm outline-none focus:ring-2 focus:ring-[#0071e3]/35"
                    />
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => {
                        setAddress(e.target.value);
                        syncField({customerAddress: e.target.value});
                      }}
                      placeholder="Delivery address / city"
                      aria-label="Delivery address"
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#f5f5f7] dark:bg-white/[0.08] text-sm outline-none focus:ring-2 focus:ring-[#0071e3]/35"
                    />
                    <textarea
                      rows={2}
                      value={note}
                      onChange={(e) => {
                        setNote(e.target.value);
                        syncField({note: e.target.value});
                      }}
                      placeholder="Size, color, or note for the seller"
                      aria-label="Order note"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#f5f5f7] dark:bg-white/[0.08] text-sm outline-none focus:ring-2 focus:ring-[#0071e3]/35 resize-none"
                    />
                  </form>
                </>
              )}
            </div>

            {/* Footer */}
            {items.length > 0 && (
              <div className="p-5 border-t border-black/[0.06] dark:border-white/[0.08] bg-[#fbfbfd] dark:bg-[#18181b] space-y-3 pb-safe shrink-0">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-[#6e6e73] dark:text-[#a1a1aa]">Subtotal</span>
                  <span className="text-lg font-semibold tabular-nums">
                    {formatCurrency(subtotal, store.currency)}
                  </span>
                </div>
                <motion.button
                  type="submit"
                  form="cart-order-form"
                  disabled={!activeChannel}
                  {...(!activeChannel ? {} : tapSpringProps)}
                  style={activeChannel ? {backgroundColor: channelMeta.brandColor} : undefined}
                  className="w-full min-h-[48px] px-5 rounded-full text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm hover:opacity-95 disabled:bg-[#e5e5ea] dark:disabled:bg-white/[0.12] disabled:text-[#86868b]"
                >
                  {activeChannel?.platform === 'instagram' ? (
                    <Instagram className="w-4 h-4 shrink-0" />
                  ) : (
                    <MessageCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    {activeChannel
                      ? `Send Order via ${channelMeta.shortLabel}`
                      : 'Seller DM Link Not Set'}
                  </span>
                </motion.button>
                <p className="text-[11px] text-center text-[#6e6e73] dark:text-[#a1a1aa]">
                  Notifies the seller immediately and opens their DM with your cart summary.
                </p>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
