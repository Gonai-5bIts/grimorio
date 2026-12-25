import { useEffect, useRef } from 'react';
import { useLook } from '../../lib/theme';

/** Luz de vela que segue o mouse com um pequeno atraso. Só calcula enquanto há movimento. */
export function Candle() {
  const ref = useRef<HTMLDivElement>(null);
  const motion = useLook((s) => s.motion);
  useEffect(() => {
    if (motion !== 'full' || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const el = ref.current!; let raf = 0; let last = 0;
    let x = innerWidth * 0.3; let y = innerHeight * 0.25; let tx = x; let ty = y;
    const place = () => { el.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`; };
    const tick = (now: number) => {
      const k = 1 - Math.exp(-Math.min(60, last ? now - last : 16) / 170); last = now;
      x += (tx - x) * k; y += (ty - y) * k; place();
      if (Math.hypot(tx - x, ty - y) > 0.4) raf = requestAnimationFrame(tick); else { raf = 0; last = 0; }
    };
    const move = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; tx = e.clientX; ty = e.clientY; el.classList.add('is-lit'); if (!raf) raf = requestAnimationFrame(tick); };
    const out = () => el.classList.remove('is-lit');
    const rest = () => el.classList.toggle('is-resting', document.hidden || !document.hasFocus()); // sem foco, a chama não treme
    place(); rest();
    window.addEventListener('pointermove', move, { passive: true }); document.documentElement.addEventListener('pointerleave', out);
    window.addEventListener('focus', rest); window.addEventListener('blur', rest); document.addEventListener('visibilitychange', rest);
    return () => {
      cancelAnimationFrame(raf); window.removeEventListener('pointermove', move); document.documentElement.removeEventListener('pointerleave', out);
      window.removeEventListener('focus', rest); window.removeEventListener('blur', rest); document.removeEventListener('visibilitychange', rest);
    };
  }, [motion]);
  if (motion !== 'full') return null;
  return <div className="candle-box" aria-hidden><div ref={ref} className="candle"><i /></div></div>;
}
