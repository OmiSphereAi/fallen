import { defineConfig } from 'vite';
import { resolve } from 'path';

// Base path: use './' so the game works on GitHub Pages subpaths and Render Static Sites.
export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    target: 'es2022',
  },
  server: {
    port: 5173,
    open: false,
  },
});
