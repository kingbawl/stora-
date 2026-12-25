import {X} from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        className="w-full sm:max-w-sm bg-white dark:bg-[#18181b] border border-transparent dark:border-white/[0.1] rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl pb-safe animate-sheet-up sm:animate-fade-scale"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-black/15 dark:bg-white/20 rounded-full mx-auto mb-4 sm:hidden" />
        <div className="flex items-start justify-between gap-3 mb-2">
          <h2 id="confirm-modal-title" className="text-lg font-semibold text-[#1d1d1f] dark:text-[#f5f5f7]">
            {title}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close confirmation"
            className="p-1.5 rounded-full hover:bg-[#f5f5f7] dark:hover:bg-[#27272a] text-[#6e6e73] dark:text-[#a1a1aa] min-h-[36px] min-w-[36px] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-sm text-[#6e6e73] dark:text-[#a1a1aa] leading-relaxed mb-6">{message}</p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 min-h-[44px] py-2.5 px-4 rounded-full bg-[#f5f5f7] hover:bg-[#e8e8ed] dark:bg-[#27272a] dark:hover:bg-[#3f3f46] text-[#1d1d1f] dark:text-[#f5f5f7] text-sm font-medium transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`flex-1 min-h-[44px] py-2.5 px-4 rounded-full text-white text-sm font-medium transition-colors ${
              destructive
                ? 'bg-[#ff3b30] hover:bg-[#d70015]'
                : 'bg-[#0071e3] hover:bg-[#0077ed]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
