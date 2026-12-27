import { expect, it } from 'vitest';
import { plan } from './install';
it('fetches only what changed and clears out what is old', () => { const p = plan({ '/a': ['1', 10], '/b': ['2', 20], '/c': ['3', 5] }, ['/a?v=1', '/b?v=0', '/z?v=9']); expect(p).toEqual({ get: ['/b', '/c'], drop: ['/b?v=0', '/z?v=9'], bytes: 25 }); });
