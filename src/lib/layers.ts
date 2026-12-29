import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

// O Voltar fecha o que está na frente (ficha, menu, janela) antes de trocar de tela.
// Cada camada aberta ganha um passo no histórico, com o mesmo endereço da tela. Cada passo guarda:
//   i  a posição dele na fila        n  quantas camadas havia sobre a tela
interface Step { i: number; n: number }
interface Layer { close: () => unknown }

const stack: Layer[] = [];
const trail: number[] = [0]; // o `n` de cada passo conhecido
let cur = 0;
let going: number | null = null; // o passo que pedimos ao navegador e ainda não chegou
let after: number | null = null; // navegou enquanto ele não chegava: volta para cá
let carry: string | null = null; // endereço com "?" de um passo pulado (por exemplo, qual marcador estava aberto)
let timer: ReturnType<typeof setTimeout> | undefined; let lost: ReturnType<typeof setTimeout> | undefined;

const depth = () => trail[cur] ?? 0;
/** A tela atual, sem contar as camadas sobre ela. */
const page = () => cur - depth();
const read = (): Step | null => { const s = history.state as Step | null; return s && typeof s.i === 'number' && typeof s.n === 'number' ? s : null; };

// rolagem de cada tela, para o Voltar devolver a pessoa ao ponto onde estava
const tops = new Map<number, number>();
let scroller: HTMLElement | null = null;

function travel(d: number) {
  if (!d) return;
  going = cur + d; history.go(d);
  clearTimeout(lost); lost = setTimeout(() => { going = null; reconcile(); }, 1500); // o navegador ignorou o pedido
}

/** Chamado em toda mudança de endereço ou de passo, antes de a tela ser redesenhada. */
function arrive() {
  const s = read();
  if (s && s.i === cur) return;
  const from = page(); const top = scroller?.scrollTop ?? 0;
  if (!s) { // endereço novo
    cur += 1; trail.length = cur; trail[cur] = 0;
    history.replaceState({ i: cur, n: 0 } satisfies Step, '');
    for (const k of [...tops.keys()]) if (k >= cur) tops.delete(k);
    tops.set(from, top);
    if (going !== null) after = cur;
    schedule(); return;
  }
  const before = cur; cur = s.i; trail[cur] = s.n;
  if (page() !== from) tops.set(from, top);
  if (going !== null) {
    going = null; clearTimeout(lost);
    if (after !== null) { const d = after - cur; after = null; if (d) { travel(d); return; } }
    if (carry && carry.split('?')[0] === location.hash.split('?')[0]) history.replaceState(history.state, '', carry);
    carry = null; schedule(); return;
  }
  if (s.n > stack.length) { // passo de uma camada que já não existe: pula sozinho
    const ahead = cur > before ? trail.findIndex((n, i) => i > cur && n === 0) : -1;
    carry = ahead < 0 && location.hash.includes('?') ? location.hash : null;
    travel(ahead > 0 ? ahead - cur : stack.length - s.n); return;
  }
  while (stack.length > s.n) {
    if (stack[stack.length - 1].close() === false) break; // ocupada (gravando): continua aberta
    stack.pop();
  }
  schedule();
}

/** Deixa o histórico com um passo por camada aberta. */
function reconcile() {
  arrive();
  if (going !== null) return;
  if (stack.length < depth()) { travel(stack.length - depth()); return; }
  try {
    while (stack.length > depth()) {
      const s: Step = { i: cur + 1, n: depth() + 1 };
      history.pushState(s, ''); cur = s.i; trail.length = cur; trail[cur] = s.n;
    }
  } catch { /* o navegador limita quantos passos cabem em pouco tempo: o Voltar só fica como era antes */ }
}
/** Espera a tela assentar: fechar uma camada e abrir outra no mesmo toque não mexe no histórico. */
function schedule() { clearTimeout(timer); timer = setTimeout(reconcile, 0); }

if (typeof history !== 'undefined' && typeof window !== 'undefined') {
  const s = read();
  if (!s) history.replaceState({ i: 0, n: 0 } satisfies Step, '');
  else { cur = s.i; trail[cur] = s.n; if (s.n) travel(-s.n); } // página recarregada com algo aberto: a camada não existe mais
  window.addEventListener('popstate', arrive); window.addEventListener('hashchange', arrive);
}

/** Troca o endereço sem criar um passo. */
export const replaceUrl = (url: string) => history.replaceState(history.state, '', url);

export function addLayer(close: () => unknown): Layer { const l = { close }; stack.push(l); schedule(); return l; }
export function dropLayer(l: Layer) { const i = stack.indexOf(l); if (i >= 0) { stack.splice(i, 1); schedule(); } }

/** `count` camadas abertas por este componente; `close` fecha a de cima e devolve `false` se não puder agora. */
export function useBackLayers(count: number, close: () => unknown) {
  const mine = useRef<Layer[]>([]);
  const latest = useRef(close); latest.current = close;
  useEffect(() => { // a cada desenho: se o Voltar fechou uma camada e ela continua na tela, volta a contar
    mine.current = mine.current.filter((l) => stack.includes(l));
    while (mine.current.length < count) mine.current.push(addLayer(() => latest.current()));
    while (mine.current.length > count) dropLayer(mine.current.pop()!);
  });
  useEffect(() => () => { mine.current.forEach(dropLayer); mine.current = []; }, []);
}
export const useBackLayer = (open: boolean, close: () => unknown) => useBackLayers(open ? 1 : 0, close);

/** Tela nova começa no topo; pelo Voltar, onde a pessoa estava. `route` muda a cada endereço. */
export function useScrollMemory(ref: RefObject<HTMLElement | null>, route: unknown) {
  const last = useRef(-1);
  useLayoutEffect(() => { scroller = ref.current; return () => { scroller = null; }; }, [ref]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || page() === last.current) return;
    last.current = page();
    const top = tops.get(page()) ?? 0;
    el.scrollTop = top;
    if (!top) return;
    // telas pesadas e listas longas chegam aos poucos: insiste por um instante, até a pessoa mexer
    let raf = 0; const t0 = performance.now(); const stop = () => cancelAnimationFrame(raf);
    const step = () => { if (el.scrollTop < top - 1) el.scrollTop = top; if (el.scrollTop < top - 1 && performance.now() - t0 < 1500) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    const acts = ['wheel', 'touchstart', 'pointerdown', 'keydown']; acts.forEach((a) => window.addEventListener(a, stop, { passive: true }));
    return () => { stop(); acts.forEach((a) => window.removeEventListener(a, stop)); };
  }, [ref, route]);
}
