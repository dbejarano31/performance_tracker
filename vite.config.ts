import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

const functionProxy = { '/functions/v1': { target: 'http://127.0.0.1:54321', changeOrigin: false } }

export default defineConfig({
  server: { proxy: functionProxy },
  preview: { proxy: functionProxy },
  publicDir: 'apps/web/public',
  plugins: [react(), VitePWA({
    registerType: 'autoUpdate',
    manifest: {
      name: 'Performance Tracker', short_name: 'Performance', description: 'Private training records and source context.',
      theme_color: '#174e3c', background_color: '#f7f8f5', display: 'standalone', start_url: '/', scope: '/',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
      ],
    },
    workbox: {
      // Only build-produced shell assets are cached. No API runtime caching.
      globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
      runtimeCaching: [], cleanupOutdatedCaches: true, clientsClaim: true,
      navigateFallbackDenylist: [/^\/auth\//, /^\/v1\//, /^\/functions\//, /^\/rest\//],
    },
  })],
})
