import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    // Factory Android 10 WebViews predate optional chaining and module workers.
    target: 'chrome74',
    cssTarget: 'chrome74',
    rollupOptions: { output: { manualChunks: { phaser: ['phaser'] } } }
  },
  worker: { format: 'iife' }
});
