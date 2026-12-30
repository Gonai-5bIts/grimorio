import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useBackLayer } from '../lib/layers';
import { Btn } from './ui';

/** Menu que nasce do botão. Fecha com Esc (e devolve o foco), clique fora ou quando um item chama `close`. */
export function Menu({ icon, label, showLabel, variant = 'ghost', size = 'sm', reveal, className = '', children }: {
  icon: ReactNode; label: string; showLabel?: boolean; variant?: 'ghost' | 'primary'; size?: 'sm' | 'md'; /** rola a página até o menu caber na tela */ reveal?: boolean; className?: string; children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null); const pop = useRef<HTMLDivElement>(null);

  useBackLayer(open, () => setOpen(false));
  // o item some junto com o menu: o foco volta ao botão antes, para a janela que abrir saber a quem devolvê-lo
  const close = () => { box.current?.querySelector('button')?.focus({ preventScroll: true }); setOpen(false); };
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { const t = e.target as Element; if (!box.current?.contains(t) && !t.closest('.modal-scrim')) setOpen(false); };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.modal-scrim')) return;
      e.stopImmediatePropagation(); setOpen(false); box.current?.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', out, true); window.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', out, true); window.removeEventListener('keydown', esc, true); };
  }, [open]);
  return (
    <div className={`menu ${className}`} ref={box}>
      <Btn size={size} variant={variant} icon={icon} aria-expanded={open} aria-label={showLabel ? undefined : label} title={showLabel ? undefined : label} onClick={() => setOpen(!open)}>
        {showLabel ? label : null}
      </Btn>
      {open && <div ref={pop} onAnimationEnd={() => { if (reveal) pop.current?.scrollIntoView({ block: 'nearest' }); }} className="menu-pop" role="group" aria-label={label}>{children(close)}</div>}
    </div>
  );
}
