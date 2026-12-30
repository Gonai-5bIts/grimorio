import { useEffect, useRef, useState } from 'react';

// Manter a tela acesa durante o jogo. O navegador solta sozinho quando a pessoa troca de app ou apaga a tela:
// ao voltar, pede de novo.
const KEY = 'grimorio:tela-acesa';
export const canWake = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator;

/** `on` é a escolha da pessoa, lembrada entre sessões. `onRefuse` avisa uma vez se o aparelho não deixar. */
export function useWake(onRefuse: () => void): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(() => { try { return canWake() && localStorage.getItem(KEY) === '1'; } catch { return false; } });
  const refuse = useRef(onRefuse); refuse.current = onRefuse;
  useEffect(() => {
    if (!on) return;
    let lock: WakeLockSentinel | null = null; let alive = true; let asking = false; let told = false;
    const ask = async () => {
      if (asking || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      asking = true;
      const tapped = navigator.userActivation?.isActive ?? true; // sem um toque antes, o iPhone pode recusar o primeiro pedido: não é problema do aparelho
      try {
        const got = await navigator.wakeLock.request('screen');
        if (alive) lock = got; else void got.release().catch(() => {}); // saiu do Modo mesa enquanto o aparelho respondia
      } catch {
        // saiu do app no meio do pedido não é recusa
        if (alive && tapped && !told && document.visibilityState === 'visible') { told = true; refuse.current(); }
      } finally { asking = false; }
    };
    void ask();
    document.addEventListener('visibilitychange', ask); window.addEventListener('pointerup', ask, { passive: true }); // recusado (bateria fraca): tenta de novo a cada toque
    return () => { alive = false; document.removeEventListener('visibilitychange', ask); window.removeEventListener('pointerup', ask); void lock?.release().catch(() => {}); };
  }, [on]);
  return [on, (v) => { setOn(v); try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* vale só nesta tela */ } }];
}
