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
let here = ''; // o último endereço visto
// O Chrome do Android ignora passos criados sem um toque depois do último Voltar, e pularia o site inteiro.
let touched = false;
let timer: ReturnType<typeof setTimeout> | undefined; let lost: ReturnType<typeof setTimeout> | undefined;

const depth = () => trail[cur] ?? 0;
/** A tela atual, sem contar as camadas sobre ela. */
const page = () => cur - depth();
const whole = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 1e6;
const read = (): Step | null => { const s = history.state as Step | null; return s && whole(s.i) && whole(s.n) && s.n <= s.i ? s : null; };
/** O navegador pode recusar: o Safari limita quantas mudanças cabem em pouco tempo. Sem a marca, o Voltar só fica como era antes. */
const mark = (s: Step) => { try { history.replaceState(s, ''); return true; } catch { return false; } };

// rolagem de cada tela, para o Voltar devolver a pessoa ao ponto onde estava
const tops = new Map<number, number>();
let scroller: HTMLElement | null = null;

function travel(d: number) {
  if (!d) return;
  going = cur + d; history.go(d);
  clearTimeout(lost); lost = setTimeout(() => { going = null; reconcile(); }, 1500); // o navegador ignorou o pedido
}

/** A fila de passos sobrevive a recarregar a página. */
const TRAIL = 'grimorio:passos';
const keep = () => { here = location.hash; try { sessionStorage.setItem(TRAIL, JSON.stringify(trail)); } catch { /* sem espaço: só o Avançar depois de recarregar perde */ } };

/** Chamado em toda mudança de endereço ou de passo, antes de a tela ser redesenhada. */
function arrive() {
  const s = read();
  if (s && s.i === cur) return;
  const from = page(); const top = scroller?.scrollTop ?? 0;
  if (!s && location.hash === here) { // tocou no link da própria tela: o navegador troca o passo atual, não cria outro
    if (mark({ i: cur, n: depth() })) schedule(); // recusado: não insiste agora, a próxima mudança tenta de novo
    return;
  }
  if (!s) { // endereço novo
    cur += 1; trail.length = cur; trail[cur] = 0;
    mark({ i: cur, n: 0 });
    for (const k of [...tops.keys()]) if (k >= cur) tops.delete(k);
    tops.set(from, top); keep();
    if (going !== null) after = cur;
    schedule(); return;
  }
  const before = cur; cur = s.i; trail[cur] = s.n; keep(); touched = false;
  if (page() !== from) tops.set(from, top);
  if (going !== null) {
    going = null; clearTimeout(lost);
    if (after !== null) { const d = after - cur; after = null; if (d) { travel(d); return; } }
    if (carry && carry.split('?')[0] === location.hash.split('?')[0]) replaceUrl(carry);
    carry = null; schedule(); return;
  }
  if (s.n > stack.length) { // passo de uma camada que já não existe: pula sozinho
    const ahead = cur > before ? trail.findIndex((n, i) => i > cur && n === 0) : -1;
    carry = ahead < 0 && location.hash.includes('?') ? location.hash : null;
    travel(ahead > 0 ? ahead - cur : stack.length - s.n); return;
  }
  if (stack.length > s.n && typeof document !== 'undefined') (document.activeElement as HTMLElement | null)?.blur(); // o campo grava o que faltava ao perder o foco
  while (stack.length > s.n) {
    if (stack[stack.length - 1].close() === false) break; // ocupada (gravando): continua aberta
    stack.pop();
  }
  schedule();
}

/** Deixa o histórico com um passo por camada aberta. */
function reconcile(waited = false) {
  arrive();
  if (going !== null) return;
  // pode ser só a troca de uma camada por outra que espera a gravação: dá um instante antes de tirar o passo
  if (stack.length < depth() && !waited) { clearTimeout(timer); timer = setTimeout(() => reconcile(true), 120); return; }
  if (stack.length < depth()) { travel(stack.length - depth()); return; }
  if (!touched) return; // o próximo toque chama de novo
  try {
    while (stack.length > depth()) {
      const s: Step = { i: cur + 1, n: depth() + 1 };
      history.pushState(s, ''); cur = s.i; trail.length = cur; trail[cur] = s.n;
    }
    keep();
  } catch { /* o navegador limita quantos passos cabem em pouco tempo: o Voltar só fica como era antes */ }
}
/** Espera a tela assentar: fechar uma camada e abrir outra no mesmo toque não mexe no histórico. */
function schedule() { clearTimeout(timer); timer = setTimeout(() => reconcile(), 0); }
const touch = () => { touched = true; if (stack.length > depth()) schedule(); };

if (typeof history !== 'undefined' && typeof window !== 'undefined') {
  const s = read();
  if (!s) mark({ i: 0, n: 0 });
  else { try { trail.push(...(JSON.parse(sessionStorage.getItem(TRAIL) ?? '[0]') as unknown[]).slice(1).map((n) => (whole(n) ? n : 0))); } catch { /* fila guardada de outro jeito */ } cur = s.i; trail[cur] = s.n; if (s.n) travel(-s.n); } // página recarregada com algo aberto: a camada não existe mais
  window.addEventListener('popstate', arrive); window.addEventListener('hashchange', arrive);
  keep();
  for (const e of ['pointerup', 'touchend', 'keydown']) window.addEventListener(e, touch, { capture: true, passive: true });
}

/** Troca o endereço sem criar um passo. */
export function replaceUrl(url: string) { try { history.replaceState(history.state, '', url); } catch { /* recusado: fica o endereço antigo */ } here = location.hash; }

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
