import { useCallback, useSyncExternalStore } from 'react';

/** Tela estreita agora (acompanha girar o aparelho). 900 px é onde o menu lateral some; 640, onde só cabe uma coluna. */
export function useNarrow(max = 900) {
  const q = `(max-width: ${max}px)`;
  const watch = useCallback((cb: () => void) => { const m = matchMedia(q); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); }, [q]);
  return useSyncExternalStore(watch, () => matchMedia(q).matches);
}
