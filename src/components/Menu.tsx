import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useBackLayer } from '../lib/layers';
import { Btn } from './ui';

/** Menu que nasce do botão. Fecha com Esc (e devolve o foco), clique fora ou quando um item chama `close`. */
export function Menu({ icon, label, showLabel, className = '', children }: {
  icon: ReactNode; label: string; showLabel?: boolean; className?: string; children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useBackLayer(open, close);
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
      <Btn size="sm" variant="ghost" icon={icon} aria-expanded={open} aria-label={showLabel ? undefined : label} title={showLabel ? undefined : label} onClick={() => setOpen(!open)}>
        {showLabel ? label : null}
      </Btn>
      {open && <div className="menu-pop" role="group" aria-label={label}>{children(close)}</div>}
    </div>
  );
}
