import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource/patrick-hand';
import './styles.css';
import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './app';
import { updateReady } from './components/UpdateBanner';
import { cacheAudio } from './lib/offline';

render(<App />, document.getElementById('app')!);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const update = registerSW({
    onNeedRefresh() {
      updateReady.value = () => void update(true);
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      // A home-screen app is often resumed rather than restarted, so also look for
      // a new version whenever it comes back to the front, and every 30 minutes.
      const check = () => {
        if (navigator.onLine) void reg.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
      setInterval(check, 30 * 60_000);
    },
  });
  // Download recorded audio for offline use, a few seconds after start.
  setTimeout(() => void cacheAudio(), 4000);
}
