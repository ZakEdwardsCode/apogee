import { mergeConfig } from 'vite';
import base from '../vite.config';
/** Own dependency cache, so this harness can run beside the other dev servers. */
export default mergeConfig(base, { cacheDir: '.asset-cache/vite-ui-build' });
