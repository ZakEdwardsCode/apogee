import { defineConfig, mergeConfig } from 'vite';
import base from '../vite.config';
// own dependency cache, and no reload storms from other people's files
export default mergeConfig(base, defineConfig({ cacheDir: '.asset-cache/vite-world', server: { hmr: false, watch: { ignored: ['**/.asset-cache/**', '**/public/**'] } }, optimizeDeps: { entries: ['dev/world.html'] } }));
