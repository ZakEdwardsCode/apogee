import { defineConfig } from 'vite';

import { fileURLToPath } from 'node:url';

/** LAB=1 builds the copy the console tests itself with. It lives in /lab/ beside the real game and uses the same map files. */
const LAB = !!process.env.LAB;
export default defineConfig({
  base: LAB ? '/lab/' : '/', publicDir: LAB ? false : 'public',
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000, rollupOptions: { input: LAB ? { index: 'index.html' } : { index: 'index.html', update: 'update.html' } } },
});
