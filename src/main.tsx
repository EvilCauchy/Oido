import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource/patrick-hand';
import './styles.css';
import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './app';
import { updateReady } from './components/UpdateBanner';

render(<App />, document.getElementById('app')!);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const update = registerSW({
    onNeedRefresh() {
      updateReady.value = () => void update(true);
    },
  });
}
