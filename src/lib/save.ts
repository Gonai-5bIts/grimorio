import { useUI } from './store';

// Toda gravação passa por aqui: mostra "Salvando…/Salvo" e trata erros.
let inflight = 0;
export async function save<T>(fn: () => Promise<T>): Promise<T | undefined> {
  const ui = useUI.getState();
  inflight++;
  ui.setSaveState('saving');
  try {
    const r = await fn();
    return r;
  } catch (err) {
    console.error(err);
    useUI.getState().setSaveState('error');
    useUI.getState().toast(err instanceof Error ? err.message : 'Falha ao salvar.', 'error');
    return undefined;
  } finally {
    inflight--;
    if (inflight === 0 && useUI.getState().saveState !== 'error') useUI.getState().setSaveState('saved');
  }
}

// Gravações com atraso (digitação). Ficam registradas para serem descarregadas
// ao trocar de aba, esconder a página ou fechar — evita perder o último trecho.
const pending = new Map<string, { timer: number; run: () => void }>();

export function debounced(key: string, run: () => void, ms = 450) {
  const old = pending.get(key);
  if (old) clearTimeout(old.timer);
  const timer = window.setTimeout(() => { pending.delete(key); run(); }, ms);
  pending.set(key, { timer, run });
  useUI.getState().setSaveState('saving');
}

export function flushPending() {
  pending.forEach(({ timer, run }) => { clearTimeout(timer); run(); });
  pending.clear();
}

export const hasPending = () => pending.size > 0 || inflight > 0;

window.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushPending(); });
window.addEventListener('pagehide', flushPending);
window.addEventListener('beforeunload', (e) => {
  if (hasPending()) { flushPending(); e.preventDefault(); }
});
