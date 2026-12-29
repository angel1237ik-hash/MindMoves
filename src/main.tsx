import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      const checkUpdate = () => {
        if (navigator.onLine) {
          registration.update().catch(() => {
            // Ignore transient offline update errors
          });
        }
      };
      window.addEventListener('online', checkUpdate);
      window.setInterval(checkUpdate, 60 * 60 * 1000);
    },
    onRegisterError(err) {
      // Keep app usable even if a browser context blocks service workers
      console.warn('MindMoves service worker registration failed:', err);
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
