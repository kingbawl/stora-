import {Moon, Sun} from 'lucide-react';
import {useTheme} from '../hooks/useTheme';

interface ThemeToggleProps {
  className?: string;
}

export function ThemeToggle({className = ''}: ThemeToggleProps) {
  const {isDark, toggleTheme} = useTheme();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Light mode' : 'Dark mode'}
      onClick={toggleTheme}
      className={`relative inline-flex items-center h-8 w-[60px] rounded-full p-1 transition-colors duration-200 border shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0071e3]/50 ${
        isDark
          ? 'bg-[#27272a] border-white/15'
          : 'bg-[#e8e8ed] border-black/[0.08]'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className={`w-6 h-6 rounded-full shadow-sm transition-transform duration-200 flex items-center justify-center ${
          isDark
            ? 'translate-x-7 bg-[#09090b] text-[#f5f5f7]'
            : 'translate-x-0 bg-white text-[#1d1d1f]'
        }`}
      >
        {isDark ? (
          <Moon className="w-3.5 h-3.5" />
        ) : (
          <Sun className="w-3.5 h-3.5" />
        )}
      </span>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 transition-opacity duration-200 ${
          isDark ? 'left-2 text-[#a1a1aa] opacity-80' : 'right-2 text-[#6e6e73] opacity-80'
        }`}
      >
        {isDark ? (
          <Sun className="w-3 h-3" />
        ) : (
          <Moon className="w-3 h-3" />
        )}
      </span>
    </button>
  );
}
