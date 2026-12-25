import { createSample } from '../db/sample';
import { go, href } from './router';
import { save } from './save';
import { motionLevel } from './theme';

type VT = { finished: Promise<void>; ready: Promise<void>; updateCallbackDone: Promise<void> };
type Doc = Document & { startViewTransition?: (fn: () => Promise<void>) => VT };
let busy = false;

/** Abre uma campanha: `from` (o cartão) cresce até virar a página. Com 'fade' (o destaque, que já ocupa a tela)
 *  uma página se dissolve na outra: ampliado, o título sairia cortado. Sem suporte do navegador, ou com menos animação, só abre. */
export function openCampaign(from: HTMLElement | null | 'fade', ...to: Parameters<typeof href>) {
  const doc = document as Doc; const el = from === 'fade' ? null : from;
  if (busy || !from || motionLevel() !== 'full' || !doc.startViewTransition) { go(...to); return; }
  busy = true;
  const root = document.documentElement;
  const end = () => { busy = false; root.classList.remove('is-opening'); if (el) el.style.viewTransitionName = ''; };
  if (el) { el.style.viewTransitionName = 'campanha'; root.classList.add('is-opening'); }
  try {
    const t = doc.startViewTransition(async () => {
      if (el) el.style.viewTransitionName = '';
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
