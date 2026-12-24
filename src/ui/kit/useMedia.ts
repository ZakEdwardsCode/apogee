import { useEffect, useState } from 'react';
export function useMedia(q: string): boolean {
  const [m, s] = useState(() => matchMedia(q).matches);
  useEffect(() => { const l = matchMedia(q); const f = (): void => s(l.matches); f(); l.addEventListener('change', f); return () => l.removeEventListener('change', f); }, [q]);
  return m;
}

/** a phone, whichever way up it is held */
export const PHONE = '(max-width: 720px), (max-height: 500px)';
/** a phone on its side */
export const SIDEWAYS = '(max-height: 500px) and (orientation: landscape)';
