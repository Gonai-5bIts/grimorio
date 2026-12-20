import { useEffect, useRef } from 'react';
import { AlertTriangle, Check, Info, X } from 'lucide-react';
import { useUI } from '../lib/store';
import { Btn } from './ui';

export function ConfirmDialog() {
  const req = useUI((s) => s.confirmReq);
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (req) setTimeout(() => ok.current?.focus(), 0); }, [req]);
  if (!req) return null;
  return (
    <div className="modal-scrim" onMouseDown={() => req.resolve(false)} onKeyDown={(e) => e.key === 'Escape' && req.resolve(false)}>
      <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="cf-t" aria-describedby="cf-m" onMouseDown={(e) => e.stopPropagation()}>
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
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.tone}`}>
          {t.tone === 'error' ? <AlertTriangle size={16} /> : t.tone === 'info' ? <Info size={16} /> : <Check size={16} />}
          <span className="grow">{t.text}</span>
          {t.action && <button type="button" className="toast-action" onClick={() => { t.action!.run(); dismissToast(t.id); }}>{t.action.label}</button>}
          <button type="button" className="toast-x" aria-label="Fechar aviso" onClick={() => dismissToast(t.id)}><X size={14} /></button>
        </div>
      ))}
    </div>
  );
}
