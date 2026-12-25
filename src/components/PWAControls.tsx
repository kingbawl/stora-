import {useState} from 'react';
import {Download, Share, WifiOff, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {useOnlineStatus} from '../hooks/useOnlineStatus';

export function PWAInstallButton({
  compact = false,
  className = '',
}: {
  compact?: boolean;
  className?: string;
}) {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-2 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-[#27272a] dark:hover:bg-[#3f3f46] text-[#1d1d1f] dark:text-[#f5f5f7] font-medium transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-1.5 text-xs min-h-[36px]' : 'px-4 py-2.5 text-xs min-h-[44px] w-full'
        } ${className}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-[#27272a] dark:hover:bg-[#3f3f46] text-[#1d1d1f] dark:text-[#f5f5f7] font-medium transition-colors whitespace-nowrap shrink-0 ${
            compact ? 'px-3 py-1.5 text-xs min-h-[36px]' : 'px-4 py-2.5 text-xs min-h-[44px] w-full'
          } ${className}`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Add to Home</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[65] bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="ios-install-title"
              className="w-full sm:max-w-sm bg-white dark:bg-[#18181b] border border-transparent dark:border-white/[0.1] rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl pb-safe animate-sheet-up sm:animate-fade-scale"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1 bg-black/15 dark:bg-white/20 rounded-full mx-auto mb-4 sm:hidden" />
              <div className="flex items-start justify-between mb-3">
                <h3 id="ios-install-title" className="text-lg font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
                  Install Stora on iPhone or iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="p-1.5 rounded-full hover:bg-[#f5f5f7] dark:hover:bg-[#27272a] text-[#6e6e73] dark:text-[#a1a1aa]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-3 text-sm text-[#424245] dark:text-[#d4d4d8] mb-6">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#f5f5f7] dark:bg-[#27272a] text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span className="flex items-center flex-wrap gap-1">
                    Tap the <strong>Share</strong> icon <Share className="w-3.5 h-3.5 text-[#0071e3] inline" /> in Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#f5f5f7] dark:bg-[#27272a] text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Scroll down and select <strong>Add to Home Screen</strong>.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] py-2.5 rounded-full bg-[#0071e3] hover:bg-[#0077ed] text-white text-sm font-medium"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[75] flex items-center gap-2 rounded-full bg-[#1d1d1f] text-white px-4 py-2 text-xs font-medium shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#ff9f0a] shrink-0" />
      <span>Offline — viewing saved store data</span>
    </div>
  );
}
