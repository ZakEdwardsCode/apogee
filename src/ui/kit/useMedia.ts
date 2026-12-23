import { useEffect, useState } from 'react';
export function useMedia(q: string): boolean {
  const [m, s] = useState(() => matchMedia(q).matches);
  useEffect(() => { const l = matchMedia(q); const f = (): void => s(l.matches); f(); l.addEventListener('change', f); return () => l.removeEventListener('change', f); }, [q]);
  return m;
}
