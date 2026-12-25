import {AnimatePresence, motion} from 'framer-motion';
import {AlertCircle, CheckCircle2, Info} from 'lucide-react';
import {APPLE_SPRING} from './AppleMotion';

export interface ToastState {
  message: string;
  type: 'success' | 'error' | 'info';
}

export function Toast({
  toast,
  elevated = false,
}: {
  toast: ToastState | null;
  elevated?: boolean;
}) {
  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast.message}
          role="status"
          aria-live="polite"
          initial={{opacity: 0, y: 22, scale: 0.92}}
          animate={{opacity: 1, y: 0, scale: 1}}
          exit={{opacity: 0, y: 14, scale: 0.94}}
          transition={APPLE_SPRING}
          className={`fixed ${elevated ? 'bottom-24' : 'bottom-24 md:bottom-6'} left-1/2 -translate-x-1/2 z-[70] flex items-center gap-2.5 px-5 py-3 rounded-full bg-[#1d1d1f]/95 dark:bg-[#27272a]/95 dark:border dark:border-white/15 text-white text-sm font-medium shadow-2xl backdrop-blur-md max-w-[calc(100vw-2rem)]`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 text-[#ff453a] shrink-0" />
          ) : toast.type === 'info' ? (
            <Info className="w-4 h-4 text-[#2997ff] shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[#34c759] shrink-0" />
          )}
          <span className="truncate">{toast.message}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
