import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { resolve } from 'node:path';

/**
 * En-têtes requis par ONNX Runtime Web (WebAssembly multi-thread).
 * `Cross-Origin-Embedder-Policy: credentialless` permet de rester isolé
 * tout en chargeant les ressources cross-origin (poids des modèles).
 */
const isolationHeaders = [
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Embedder-Policy', value: 'credentialless' },
];

/**
 * Préfixe d'URL si l'hébergement se fait dans un sous-dossier (ex. /mon-app/).
 * Défaut '/' — Vercel sert l'application à la racine.
 */
const basePath = process.env.VITE_BASE_PATH || '/';

function crossOriginIsolation() {
  return {
    name: 'cross-origin-isolation',
    configureServer(server) {
      server.middlewares.use((_req, res, next) => {
        for (const h of isolationHeaders) res.setHeader(h.key, h.value);
        next();
      });
    },
    // Vite utilise `configurePreviewServer` pour `vite preview`.
    configurePreviewServer(server) {
      server.middlewares.use((_req, res, next) => {
        for (const h of isolationHeaders) res.setHeader(h.key, h.value);
        next();
      });
    },
  };
}

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    crossOriginIsolation(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*', 'appicon.svg'],
      manifest: {
        name: 'CoursMemo — Transcription de cours',
        short_name: 'CoursMemo',
        description:
          "Enregistrez vos cours, obtenez une transcription locale et exportez-la en PDF.",
        start_url: '.',
        scope: '.',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0b0d12',
        theme_color: '#4f46e5',
        lang: 'fr',
        categories: ['education', 'productivity'],
        icons: [
          { src: './icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: './icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: './icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: `${basePath}index.html`,
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            // Poids des modèles Whisper servis par Hugging Face
            // (indispensable pour la transcription locale hors ligne).
            urlPattern: /^https:\/\/huggingface\.co\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'hf-tools',
              expiration: { maxEntries: 64, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Binaires WebAssembly d'ONNX Runtime.
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'ort-wasm',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      devOptions: { enabled: true, type: 'generateSW' },
    }),
  ],
  resolve: {
    alias: { '@': resolve(__dirname, 'src') },
  },
  worker: {
    format: 'es',
  },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
  server: {
    port: 5173,
    host: true,
  },
});
