import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {applyTheme, getStoredTheme} from './hooks/useTheme';
import './index.css';

applyTheme(getStoredTheme());

if (import.meta.env.PROD) {
  registerSW({immediate: true});
}

createRoot(document.getElementById('root')!).render(<App />);
