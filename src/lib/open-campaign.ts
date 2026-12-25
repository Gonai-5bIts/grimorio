import { go, href } from './router';
import { motionLevel } from './theme';

type VT = { finished: Promise<void>; ready: Promise<void>; updateCallbackDone: Promise<void> };
type Doc = Document & { startViewTransition?: (fn: () => Promise<void>) => VT };
let busy = false;

/** Abre uma campanha: `from` (o cartão ou o destaque) cresce até virar a página.
 *  Sem suporte do navegador, ou com menos animação, só abre. */
export function openCampaign(from: Element | null | undefined, ...to: Parameters<typeof href>) {
  const doc = document as Doc; const el = from as HTMLElement | null | undefined;
  if (busy || !el || motionLevel() !== 'full' || !doc.startViewTransition) { go(...to); return; }
  busy = true;
  const root = document.documentElement;
  const end = () => { busy = false; root.classList.remove('is-opening'); el.style.viewTransitionName = ''; };
  el.style.viewTransitionName = 'campanha';
  root.classList.add('is-opening');
  try {
    const t = doc.startViewTransition(async () => {
      el.style.viewTransitionName = '';
      go(...to);
      // a tela fica congelada enquanto espera: no máximo meio segundo
      const t0 = Date.now();
      while (!document.querySelector('.shell, .center-page') && Date.now() - t0 < 500) await new Promise((r) => setTimeout(r, 16));
    });
    t.ready.catch(() => {}); t.updateCallbackDone.catch(() => {});
    t.finished.then(end, end);
  } catch { end(); go(...to); }
}

/** Clique simples: anima. Ctrl, Shift, botão do meio: o navegador abre outra aba como sempre. */
export const plainClick = (e: React.MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
