import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

function getLocalImageManifestEntries() {
  const imagesDir = path.resolve(__dirname, 'src/assets/images');
  if (!fs.existsSync(imagesDir)) return [];
  const seen = new Set<string>();
  return fs
    .readdirSync(imagesDir)
    .filter((file) => /\.(png|jpe?g|webp|svg)$/i.test(file))
    .sort()
    .flatMap((file) => {
      const url = `src/assets/images/${file}`;
      if (seen.has(url)) return [];
      seen.add(url);
      const fullPath = path.join(imagesDir, file);
      const buf = fs.readFileSync(fullPath);
      // Full MD5 hash matches Workbox's own revision format so entries stay consistent
      const revision = crypto.createHash('md5').update(buf).digest('hex');
      return [{ url, revision }];
    });
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        // Registered explicitly in src/main.tsx with immediate: true so SW
        // activation does not wait on external fonts / window.load
        injectRegister: null,
        includeManifestIcons: false,
        includeAssets: [],
        manifest: {
          id: '/',
          name: 'MindMoves',
          short_name: 'MindMoves',
          description: 'Master Chess and Rubik\'s Cube step by step with lessons, puzzles, computer opponents, and a 3D cube trainer.',
          theme_color: '#060919',
          background_color: '#060919',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/mindmoves-icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/mindmoves-icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/mindmoves-maskable-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/mindmoves-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cacheId: 'mindmoves-v9',
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/stockfish\//, /^\/data\//],
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,jpeg,svg,woff,woff2,wasm,json}'],
          // Prevent Workbox from colliding with additionalManifestEntries (src/assets/**)
          // and exclude large unused screenshots / superseded legacy assets
          globIgnores: [
            'assets/aistudio/**',
            '**/aistudio/**',
            'favicon.ico',
            'src/assets/**',
            'images/avatar_player.png',
            'images/char_leo.png',
            'images/char_magnus.png',
            'images/char_raven.png',
            'images/hint_wizard.png',
            'sw.js',
            'workbox-*.js',
            'registerSW.js',
          ],
          additionalManifestEntries: getLocalImageManifestEntries(),
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          runtimeCaching: [
            {
              urlPattern: /\/src\/assets\/images\/.*\.(png|jpe?g|webp|svg)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'mindmoves-hd-images-cache',
                expiration: {
                  maxEntries: 64,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/stockfish\/.*\.(js|wasm)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'mindmoves-stockfish-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/data\/.*\.json$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'mindmoves-data-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 15,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
          navigateFallback: 'index.html',
          navigateFallbackAllowlist: [/^\/(?!api\/).*/],
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
