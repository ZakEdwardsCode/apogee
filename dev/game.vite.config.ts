import { mergeConfig } from 'vite';
import base from '../vite.config';
// no file watching: other people are editing at the same time
export default mergeConfig(base, { cacheDir: 'node_modules/.vite-game', server: { port: 5208, strictPort: true, host: '127.0.0.1', hmr: false, watch: null } });
