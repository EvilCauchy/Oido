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
      includeAssets: ['icons/favicon.svg', 'icons/apple-touch-icon.png'],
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
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Audio is included, so every recorded line works offline after install.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,mp3,m4a}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: /\/audio\/.+\.(mp3|m4a|aac|ogg|wav)$/i,
            handler: 'CacheFirst',
            options: { cacheName: 'oido-audio', expiration: { maxEntries: 3000 } },
          },
        ],
      },
    }),
  ],
});
