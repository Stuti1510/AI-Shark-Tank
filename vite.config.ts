import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // The static preview is served from an unknown folder, so its links are relative.
  base: process.env.VITE_ROUTER === 'hash' ? './' : '/',
  plugins: [react()],
  build: { outDir: 'dist/client', emptyOutDir: true },
  server: { proxy: { '/api': 'http://localhost:8787', '/live': { target: 'ws://localhost:8787', ws: true } } },
});
