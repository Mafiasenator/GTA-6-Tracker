
/*
 * ============================================================================
 * FILE: vite.config.ts — Build Tool Settings
 * ============================================================================
 * In plain English:
 *   Tells Vite (the tool that packages our source files into a fast website)
 *   that this app is hosted at the root "/" on Cloudflare Pages, enables
 *   React and Tailwind CSS support, and splits heavy vendor chunks.
 * ============================================================================
 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: '/',
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    host: true,
  },
  build: {
    chunkSizeWarningLimit: 550,
    rolldownOptions: {
      output: {
        // Split heavy libraries into dedicated cacheable chunks for faster initial mobile loads.
        manualChunks(id) {
          if (id.includes('node_modules/firebase')) return 'vendor-firebase';
          if (id.includes('node_modules/leaflet')) return 'vendor-leaflet';
          if (id.includes('node_modules/react') || id.includes('node_modules/lucide-react')) {
            return 'vendor-react';
          }
          if (id.includes('/src/data/gta6helpPins')) return 'map-pins-gta6help';
          // Core pin subset: only lazy Search/Fast import it — keep it out
          // of the preloaded game-data chunk (was ~26 kB gzip of initial JS).
          if (id.includes('/src/data/defaultMapPins') || id.includes('/src/data/verifiedGtadbPins') || id.includes('/src/data/pinRepository')) return 'map-pins-default';
          if (id.includes('/src/data/challenges')) return 'challenges-data';
          if (id.includes('/src/data/')) return 'game-data';
        },
      },
    },
  },
});
