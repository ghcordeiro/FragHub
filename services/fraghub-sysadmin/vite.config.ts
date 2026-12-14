import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src/client'),
    },
  },
  build: {
    outDir: 'dist/public',
    emptyOutDir: true,
  },
  server: {
    port: 5174,
    proxy: {
      '/api': {
        // Node server default (PORT=8081, binds 127.0.0.1); 8080 is the Nginx port in production.
        target: 'http://127.0.0.1:8081',
        changeOrigin: true,
      },
    },
  },
});
