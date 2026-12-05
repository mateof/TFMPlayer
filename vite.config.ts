import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'path'
import { readFileSync } from 'fs'

// Single source of truth for the version shown in Settings
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'))

export default defineConfig({
  base: '/TFMPlayer/',
  define: {
    'import.meta.env.APP_VERSION': JSON.stringify(pkg.version),
    'import.meta.env.BUILD_TIMESTAMP': JSON.stringify(new Date().toISOString().replace('T', ' ').slice(0, 19))
  },
  build: {
    // No manualChunks: splitting vendors by hand created a circular import
    // between the react and data chunks (React undefined at startup, blank
    // page in 1.8.0). Screens are lazy routes already; the main chunk holds
    // the shell and the libraries.
    chunkSizeWarningLimit: 700
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['pwa-192x192.svg', 'pwa-512x512.svg'],
      manifest: {
        name: 'TFM Audio',
        short_name: 'TFM Audio',
        description: 'Audio player for Telegram File Manager',
        theme_color: '#10b981',
        background_color: '#0f172a',
        display: 'standalone',
        // 'any': the desktop layout uses landscape windows and tablets rotate
        orientation: 'any',
        start_url: '/TFMPlayer/',
        scope: '/TFMPlayer/',
        icons: [
          {
            src: 'pwa-192x192.svg',
            sizes: '192x192',
            type: 'image/svg+xml'
          },
          {
            src: 'pwa-512x512.svg',
            sizes: '512x512',
            type: 'image/svg+xml'
          },
          {
            src: 'pwa-512x512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        runtimeCaching: [
          {
            // Never cache audio streams in the SW (IndexedDB handles those);
            // for the rest of the API fall back to the cached response fast
            // when the server doesn't answer, and keep entries long enough
            // to be useful offline
            urlPattern: /\/api\/mobile\/(?!stream\/)/,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'api-cache',
              expiration: {
                maxEntries: 200,
                maxAgeSeconds: 7 * 24 * 60 * 60
              },
              networkTimeoutSeconds: 4
            }
          },
          {
            // Audiobook covers and Telegram thumbnails: images that never
            // change for a URL, kept so the audiobook library shows its
            // covers offline. The server is cross-origin, so match on the
            // path (a RegExp would have to match from the URL start).
            urlPattern: ({ url }) =>
              /^\/api\/v1\/(library\/images\/|channels\/[^/]+\/messages\/\d+\/thumbnail)/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'cover-cache',
              expiration: {
                maxEntries: 600,
                maxAgeSeconds: 60 * 24 * 60 * 60
              },
              cacheableResponse: { statuses: [200] }
            }
          }
        ]
      }
    })
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  }
})
