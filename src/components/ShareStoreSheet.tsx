import {useState} from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  Share2,
  X,
} from 'lucide-react';
import {buildStoreShareUrl} from '../utils/storeLogic';
import type {StoreProfile} from '../types';

interface ShareStoreSheetProps {
  open: boolean;
  store: StoreProfile;
  onClose: () => void;
  onOpenStorefront?: () => void;
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function ShareStoreSheet({
  open,
  store,
  onClose,
  onOpenStorefront,
  onToast,
}: ShareStoreSheetProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://stora.app';
  const shareUrl = buildStoreShareUrl(store.username, origin, {
    customDomain: store.customDomain,
    customDomainStatus: store.customDomainStatus,
  });
  const hasPendingCustomDomain =
    Boolean(store.customDomain) && store.customDomainStatus !== 'verified';
  const displayName = store.name.trim() || store.username || 'My Store';
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onToast('Store link copied to clipboard');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast('Select and copy the link manually.', 'info');
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare) return;
    try {
      await navigator.share({
        title: displayName,
        text: store.description
          ? `${displayName} — ${store.description}`
          : `Browse our product catalog on ${displayName}`,
        url: shareUrl,
      });
    } catch {
      // User dismissed native share sheet
    }
  };

  const handleWhatsAppShare = () => {
    const text = `Browse the catalog for ${displayName} and order directly on WhatsApp:\n${shareUrl}`;
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-store-title"
        className="w-full sm:max-w-md bg-white dark:bg-[#18181b] border border-transparent dark:border-white/[0.1] rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl pb-safe animate-sheet-up sm:animate-fade-scale"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-black/15 dark:bg-white/20 rounded-full mx-auto mb-4 sm:hidden" />

        <div className="flex items-start justify-between gap-3 mb-5">
          <div>
            <h2 id="share-store-title" className="text-xl font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
              Share your live store
            </h2>
            <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] mt-0.5">
              Opens straight to your public product catalog — not the seller app.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share sheet"
            className="p-2 rounded-full hover:bg-[#f5f5f7] dark:hover:bg-[#27272a] text-[#6e6e73] dark:text-[#a1a1aa] min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Store Card Preview */}
        <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-[#f5f5f7] dark:bg-[#27272a] mb-5">
          {store.logoUrl ? (
            <img
              src={store.logoUrl}
              alt={displayName}
              className="w-12 h-12 rounded-2xl object-cover bg-white dark:bg-[#18181b] shrink-0"
            />
          ) : (
            <div
              className="w-12 h-12 rounded-2xl text-white flex items-center justify-center text-lg font-semibold shrink-0"
              style={{backgroundColor: store.bannerColor || '#1d1d1f'}}
            >
              {(store.logoText || displayName[0] || 'S').toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold tracking-wider text-[#248a3d] dark:text-[#34c759] uppercase">
              {store.customDomain && store.customDomainStatus === 'verified'
                ? 'Custom Domain Live'
                : 'Short Live Store Link'}
            </p>
            <p className="font-semibold text-sm text-[#1d1d1f] dark:text-[#f5f5f7] truncate">{displayName}</p>
            <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] truncate">{shareUrl}</p>
          </div>
        </div>

        {hasPendingCustomDomain && (
          <p className="text-xs text-[#6e6e73] dark:text-[#a1a1aa] bg-[#f5f5f7] dark:bg-[#27272a] rounded-xl px-3.5 py-2.5 mb-4 leading-relaxed">
            <strong className="text-[#1d1d1f] dark:text-[#f5f5f7]">{store.customDomain}</strong> is still waiting for DNS verification — sharing your active short link so buyers can open your store right away.
          </p>
        )}

        {/* Copy Field */}
        <div className="flex items-center gap-2 p-1.5 pl-4 rounded-2xl bg-[#f5f5f7] dark:bg-[#27272a] mb-4">
          <input
            type="text"
            readOnly
            value={shareUrl}
            aria-label="Shareable live store URL"
            onFocus={(e) => e.currentTarget.select()}
            className="flex-1 bg-transparent text-xs font-medium text-[#1d1d1f] dark:text-[#f5f5f7] outline-none min-w-0"
          />
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="min-h-[40px] px-4 rounded-xl bg-[#1d1d1f] dark:bg-[#f5f5f7] hover:bg-black dark:hover:bg-white text-white dark:text-[#09090b] text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#34c759]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={handleWhatsAppShare}
            className="w-full min-h-[48px] py-3 px-4 rounded-full bg-[#25D366] hover:opacity-95 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-opacity"
          >
            <MessageCircle className="w-4 h-4" />
            Share Store on WhatsApp
          </button>

          {canNativeShare && (
            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="w-full min-h-[48px] py-3 px-4 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Share2 className="w-4 h-4" />
              Share via…
            </button>
          )}

          {onOpenStorefront && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenStorefront();
              }}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-[#27272a] dark:hover:bg-[#3f3f46] text-[#1d1d1f] dark:text-[#f5f5f7] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              Open Live Store
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
