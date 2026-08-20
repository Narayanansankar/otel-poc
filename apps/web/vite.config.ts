import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@otel-poc/contracts': path.resolve(
        __dirname,
        '../../libs/contracts/src/browser.ts',
      ),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/checkout': 'http://127.0.0.1:3000',
      '/checkouts': 'http://127.0.0.1:3000',
      '/traces': 'http://127.0.0.1:3000',
      '/infra': 'http://127.0.0.1:3000',
      '/admin': 'http://127.0.0.1:3000',
      '/logs': 'http://127.0.0.1:3000',
      '/seed': 'http://127.0.0.1:3000',
      '/health': 'http://127.0.0.1:3000',
    },
  },
  build: {
    outDir: path.resolve(__dirname, '../main-service/public'),
    emptyOutDir: true,
  },
});
