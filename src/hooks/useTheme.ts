import {useEffect, useState} from 'react';

export type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'stora_v1_theme';
const THEME_CHANGE_EVENT = 'stora-theme-change';

export function getStoredTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function applyTheme(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const isDark = theme === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', isDark ? '#09090b' : '#fbfbfd');
  }
}

export function setThemePreference(theme: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors in restricted browsing contexts
  }
  applyTheme(theme);
  window.dispatchEvent(new CustomEvent<ThemeMode>(THEME_CHANGE_EVENT, {detail: theme}));
}

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeMode>(() => getStoredTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    const onThemeEvent = (evt: Event) => {
      const custom = evt as CustomEvent<ThemeMode>;
      if (custom.detail === 'light' || custom.detail === 'dark') {
        setThemeState(custom.detail);
      }
    };
    const onStorage = (evt: StorageEvent) => {
      if (evt.key === THEME_STORAGE_KEY) {
        const next: ThemeMode = evt.newValue === 'dark' ? 'dark' : 'light';
        setThemeState(next);
        applyTheme(next);
      }
    };
    window.addEventListener(THEME_CHANGE_EVENT, onThemeEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const toggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setThemeState(next);
    setThemePreference(next);
  };

  return {
    theme,
    isDark: theme === 'dark',
    setTheme: (next: ThemeMode) => {
      setThemeState(next);
      setThemePreference(next);
    },
    toggleTheme,
  };
}
