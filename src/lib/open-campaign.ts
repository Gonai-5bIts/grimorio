import { createSample } from '../db/sample';
import { go, href } from './router';
import { save } from './save';
import { motionLevel } from './theme';

type VT = { finished: Promise<void>; ready: Promise<void>; updateCallbackDone: Promise<void> };
type Doc = Document & { startViewTransition?: (fn: () => Promise<void>) => VT };
let busy = false;

/** De onde a campanha cresce: o que foi clicado, ou um ponto da tela (as estrelas são um desenho, não um elemento). */
export type From = HTMLElement | { x: number; y: number } | null | undefined;

function spark({ x, y }: { x: number; y: number }): HTMLElement {
  const el = document.createElement('i');
  el.className = 'open-spark'; el.style.left = `${x}px`; el.style.top = `${y}px`;
  document.body.append(el);
  return el;
}

/** Abre uma campanha crescendo a partir do que foi clicado até preencher a tela; a tela inicial fica parada atrás.
 *  Sem suporte do navegador, ou com menos animação, só abre. O visual está em home.css. */
export function openCampaign(from: From, ...to: Parameters<typeof href>) {
  const doc = document as Doc;
  if (busy) return;
  if (!from || motionLevel() !== 'full' || !doc.startViewTransition) { go(...to); return; }
  busy = true;
  const root = document.documentElement;
  const made = from instanceof HTMLElement ? null : spark(from);
  const el = made ?? (from as HTMLElement);
  const end = () => { busy = false; root.classList.remove('is-opening', 'is-opened'); el.style.viewTransitionName = ''; made?.remove(); };
  el.style.viewTransitionName = 'campanha';
  root.classList.add('is-opening');
  try {
    const t = doc.startViewTransition(async () => {
      el.style.viewTransitionName = ''; made?.remove();
      root.classList.add('is-opened'); // daqui em diante, quem se chama "campanha" é a página nova inteira
      go(...to);
      // a tela fica congelada enquanto espera: no máximo meio segundo
      const t0 = Date.now();
      while (!document.querySelector('.shell, .center-page') && Date.now() - t0 < 500) await new Promise((r) => setTimeout(r, 16));
    });
    t.ready.catch(() => {}); t.updateCallbackDone.catch(() => {});
    t.finished.then(end, end);
  } catch { end(); go(...to); }
}

let making = false;
/** Cria a campanha de exemplo e abre. Clicar de novo enquanto ela é criada não faz outra. */
export async function openSample() {
  if (making) return;
  making = true;
  try { const id = await save(createSample); if (id) go(id, 'visao'); } finally { making = false; }
}

/** Clique simples: anima. Ctrl, Shift, botão do meio: o navegador abre outra aba como sempre. */
export const plainClick = (e: React.MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
