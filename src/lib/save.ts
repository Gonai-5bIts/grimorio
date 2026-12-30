import { useUI } from './store';

/** O navegador recusou gravar por falta de espaço (o Dexie às vezes embrulha o erro). */
export function isQuotaError(err: unknown): boolean {
  const e = err as { name?: string; message?: string; inner?: { name?: string } } | null;
  return !!e && (e.name === 'QuotaExceededError' || e.inner?.name === 'QuotaExceededError' || /quota/i.test(e.message ?? ''));
}

/** Mensagem em português para mostrar ao usuário. */
export function errorMessage(err: unknown, fallback = 'Falha ao salvar.'): string {
  if (isQuotaError(err)) {
    return 'O espaço do navegador para este site acabou e a última alteração não foi salva. Exporte a campanha (Configurações) e remova imagens grandes ou campanhas antigas.';
  }
  return err instanceof Error && err.message ? err.message : fallback;
}

// Toda gravação passa por aqui: mostra "Salvando…/Salvo" e trata erros.
let inflight = 0;
const running = new Set<Promise<unknown>>();
let creating = false;
/** Com `once` (botões que criam algo), o segundo toque de um toque duplo não cria outro: vale até gravar e mais um instante. */
export function save<T>(fn: () => Promise<T>, once = false): Promise<T | undefined> {
  if (once && creating) return Promise.resolve(undefined);
  if (once) creating = true;
  const p = write(fn); // nunca rejeita: em erro avisa e devolve undefined
  running.add(p); void p.finally(() => { running.delete(p); if (once) setTimeout(() => { creating = false; }, 400); });
  return p;
}
/** Como `save`, mas diz se gravou mesmo: use antes de avisar que deu certo. */
export const saved = async (fn: () => Promise<unknown>): Promise<boolean> => (await save(async () => { await fn(); return true; })) === true;

async function write<T>(fn: () => Promise<T>): Promise<T | undefined> {
  const ui = useUI.getState();
  inflight++;
  ui.setSaveState('saving');
  try {
    const r = await fn();
    if (useUI.getState().saveState === 'error') useUI.getState().setSaveState('saving'); // gravou de novo: sai do erro
    return r;
  } catch (err) {
    console.error(err);
    useUI.getState().setSaveState('error');
    useUI.getState().toast(errorMessage(err), 'error');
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

/** Grava já o que está esperando. Com `prefix`, só as chaves que começam por ele (ex.: uma ficha). */
export function flushPending(prefix = '') {
  for (const [key, { timer, run }] of [...pending]) {
    if (!key.startsWith(prefix)) continue;
    clearTimeout(timer); pending.delete(key); run();
  }
}

/** Descarrega o que está esperando e aguarda as gravações terminarem. Não chame de dentro de um `save`. */
export async function settled() {
  flushPending();
  while (running.size) await Promise.all([...running]);
}

export const hasPending = () => pending.size > 0 || inflight > 0;

if (typeof window !== 'undefined') { // (testes rodam sem navegador)
  window.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushPending(); });
  window.addEventListener('pagehide', () => flushPending());
  window.addEventListener('beforeunload', (e) => {
    // também avisa se a última gravação falhou: fechar agora perderia a alteração
    if (hasPending() || useUI.getState().saveState === 'error') { flushPending(); e.preventDefault(); }
  });
}
