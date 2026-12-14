import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import { APP_NAME } from './src/config.ts';

// Relative paths, so the site works at any address (e.g. https://<user>.github.io/Oido/).
export default defineConfig({
  base: './',
  plugins: [
    preact(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/favicon.svg', 'icons/apple-touch-icon-v2.png'],
      manifest: {
        name: APP_NAME,
        short_name: APP_NAME,
        description: 'Hospitality Spanish for Barcelona',
        lang: 'en',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f1eee7',
        theme_color: '#12355b',
        icons: [
          { src: 'icons/icon-192-v2.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512-v2.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512-v2.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Audio is NOT precached: 500+ files would make every update wait for ~9 MB of
        // downloads (and iOS stops that when the app is closed). The app downloads the
        // audio into the "oido-audio" cache in the background instead (src/lib/offline.ts).
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: /\/audio\/.+\.(mp3|m4a|aac|ogg|wav)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'oido-audio',
              expiration: { maxEntries: 3000 },
              cacheableResponse: { statuses: [200] },
              rangeRequests: true,
            },
          },
        ],
      },
    }),
  ],
});
