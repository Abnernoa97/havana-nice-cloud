import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), cloudflare()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Keep the opt-in offline engine independently cached as it was before
          // the Android bridge made Rollup merge it into the initial gallery.
          if (id.endsWith('/src/features/offline/engine.ts')) return 'offline-engine';
        },
      },
    },
  },
});
