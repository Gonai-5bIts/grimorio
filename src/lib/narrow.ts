import { useCallback, useSyncExternalStore } from 'react';

/** Tela estreita agora (acompanha girar o aparelho). 900 px é onde o menu lateral some; 640, onde só cabe uma coluna. */
export const useNarrow = (max = 900) => useMedia(`(max-width: ${max}px)`);

/** Uma condição da tela, atualizada quando ela muda. */
export function useMedia(q: string) {
  const watch = useCallback((cb: () => void) => { const m = matchMedia(q); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); }, [q]);
  return useSyncExternalStore(watch, () => matchMedia(q).matches);
}
