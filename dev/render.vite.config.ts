import { mergeConfig } from 'vite';
import base from '../vite.config';
import { fileURLToPath } from 'node:url';
// own dependency cache, so several dev servers can run at once
export default mergeConfig(base, { root: fileURLToPath(new URL('..', import.meta.url)), cacheDir: fileURLToPath(new URL('../.asset-cache/vite-render', import.meta.url)), server: { hmr: false } });
