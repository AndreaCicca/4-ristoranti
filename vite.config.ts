import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@carta': fileURLToPath(new URL('./packages/carta/src', import.meta.url))
    }
  },
  server: {
    port: 5174
  }
});
