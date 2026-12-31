import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, Info, X } from 'lucide-react';
import { useBackLayer } from '../lib/layers';
import { useUI } from '../lib/store';
import { Btn } from './ui';

const FOCUSABLE = 'summary, a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** Mantém o Tab circulando dentro de `root` (janelas modais). */
export function trapTab(e: KeyboardEvent, root: HTMLElement) {
  // num grupo de rádios, o Tab só para no marcado
  const skipped = (x: HTMLElement) => x instanceof HTMLInputElement && x.type === 'radio' && !x.checked && !!root.querySelector(`input[name="${CSS.escape(x.name)}"]:checked`);
  const els = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => !skipped(x) && (x.checkVisibility ? x.checkVisibility() : x.getClientRects().length > 0));
  if (!els.length) return;
  const first = els[0]; const last = els[els.length - 1];
  const inside = root.contains(document.activeElement);
  if (e.shiftKey && (document.activeElement === first || document.activeElement === root || !inside)) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (document.activeElement === last || !inside)) { e.preventDefault(); first.focus(); }
}

export function ConfirmDialog() {
  const req = useUI((s) => s.confirmReq);
  const ok = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useBackLayer(!!req, () => req?.resolve(false));
  useEffect(() => {
    if (!req) return;
    const prev = document.activeElement as HTMLElement | null;
    setTimeout(() => ok.current?.focus(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); req.resolve(false); }
      else if (e.key === 'Tab' && box.current) trapTab(e, box.current);
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (prev && document.contains(prev)) prev.focus(); // devolve o foco a quem abriu
    };
  }, [req]);
  if (!req) return null;
  return (
    <div className="modal-scrim" onMouseDown={() => req.resolve(false)}>
      <div ref={box} className="modal" role="alertdialog" aria-modal="true" aria-labelledby="cf-t" aria-describedby="cf-m" onMouseDown={(e) => e.stopPropagation()}>
        <h2 id="cf-t">{req.danger && <AlertTriangle size={18} />} {req.title}</h2>
        <p id="cf-m">{req.message}</p>
        <div className="modal-actions">
          <Btn variant="ghost" onClick={() => req.resolve(false)}>Cancelar</Btn>
          <Btn ref={ok} variant={req.danger ? 'danger' : 'primary'} onClick={() => req.resolve(true)}>{req.confirmLabel}</Btn>
        </div>
      </div>
    </div>
  );
}

export function Toasts() {
  const { toasts, dismissToast } = useUI();
  // com um mapa em tela cheia só ele aparece: o aviso (e o Desfazer) vai para dentro dele
  const [host, setHost] = useState<Element>(() => document.fullscreenElement ?? document.body);
  useEffect(() => { const f = () => setHost(document.fullscreenElement ?? document.body); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  return createPortal(
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.tone}`}>
          {t.tone === 'error' ? <AlertTriangle size={16} /> : t.tone === 'info' ? <Info size={16} /> : <Check size={16} />}
          <span className="grow">{t.text}</span>
          {t.action && <button type="button" className="toast-action" onClick={() => { t.action!.run(); dismissToast(t.id); }}>{t.action.label}</button>}
          <button type="button" className="toast-x" aria-label="Fechar aviso" onClick={() => dismissToast(t.id)}><X size={14} /></button>
        </div>
      ))}
    </div>, host,
  );
}
