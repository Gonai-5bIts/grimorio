import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// histórico de mentira com a parte que importa: passos, estado, e go() que só acontece depois
type S = { state: unknown; url: string };
let steps: S[]; let at: number; const hear = new Map<string, Set<() => void>>();
const fire = (t: string) => hear.get(t)?.forEach((f) => f());
const wait = () => new Promise((r) => setTimeout(r, 30));
const visit = (url: string) => { steps.length = ++at; steps[at] = { state: null, url }; fire('popstate'); fire('hashchange'); };
const back = async (d = -1) => { history.go(d); await wait(); };
const shape = () => steps.map((s) => `${s.url}${(s.state as { n: number })?.n || ''}`).join(' ') + ` @${at}`;

let L: typeof import('./layers');
beforeEach(async () => {
  steps = [{ state: null, url: 'a' }]; at = 0; hear.clear();
  const history = {
    get state() { return steps[at].state; },
    pushState(state: unknown) { const { url } = steps[at]; steps.length = ++at; steps[at] = { state, url }; },
    replaceState(state: unknown, _: string, url?: string) { steps[at] = { state, url: url ?? steps[at].url }; },
    go(d: number) { setTimeout(() => { const to = at + d; if (!steps[to]) return; const moved = steps[to].url !== steps[at].url; at = to; fire('popstate'); if (moved) fire('hashchange'); }, 3); },
  };
  vi.stubGlobal('history', history); vi.stubGlobal('location', { get hash() { return steps[at].url; } });
  vi.stubGlobal('window', { addEventListener: (t: string, f: () => void) => { if (!hear.has(t)) hear.set(t, new Set()); hear.get(t)!.add(f); } });
  vi.resetModules(); L = await import('./layers');
});
afterEach(() => { vi.unstubAllGlobals(); });

it('Voltar fecha uma camada por vez e só depois troca de tela', async () => {
  visit('b'); await wait();
  const closed: string[] = [];
  L.addLayer(() => closed.push('ficha')); L.addLayer(() => closed.push('janela')); await wait();
  expect(shape()).toBe('a b b1 b2 @3');
  await back(); expect(closed).toEqual(['janela']); expect(at).toBe(2);
  await back(); expect(closed).toEqual(['janela', 'ficha']); expect(shape()).toBe('a b b1 b2 @1');
  await back(); expect(at).toBe(0);
});

it('fechar pelo X tira o passo; trocar uma camada por outra no mesmo toque não mexe em nada', async () => {
  const l = L.addLayer(() => {}); await wait(); expect(shape()).toBe('a a1 @1');
  L.dropLayer(l); const m = L.addLayer(() => {}); await wait(); expect(shape()).toBe('a a1 @1');
  L.dropLayer(m); await wait(); expect(at).toBe(0);
});

it('fechar e ir para outra tela: o passo que sobrou é pulado nos dois sentidos', async () => {
  const l = L.addLayer(() => {}); await wait();
  L.dropLayer(l); visit('b'); await wait(); expect(shape()).toBe('a a1 b @2');
  await back(); expect(at).toBe(0);
  await back(1); expect(steps[at].url).toBe('b');
});

it('navegar enquanto o navegador ainda desfaz o passo não perde a tela nova', async () => {
  const l = L.addLayer(() => {}); await wait();
  L.dropLayer(l); await new Promise((r) => setTimeout(r, 1)); visit('b'); await wait(); await wait();
  expect(steps[at].url).toBe('b'); await back(); expect(at).toBe(0);
});

it('camada ocupada não fecha e o passo dela volta', async () => {
  L.addLayer(() => false); await wait(); await back();
  expect(shape()).toBe('a a1 @1');
});

it('ficha que segue aberta ao trocar de tela ganha o passo na tela nova', async () => {
  const close = vi.fn(); L.addLayer(close); await wait(); visit('b'); await wait();
  expect(shape()).toBe('a a1 b b1 @3');
  await back(); expect(close).toHaveBeenCalledOnce(); expect(at).toBe(2);
  await back(); expect(at).toBe(0);
});

it('o endereço com o marcador sobrevive ao passo pulado', async () => {
  const l = L.addLayer(() => {}); await wait(); L.replaceUrl('a?marcador=1');
  L.dropLayer(l); visit('b'); await wait(); await back();
  expect(at).toBe(0); expect(steps[0].url).toBe('a?marcador=1');
});

it('recarregar com algo aberto descarta o passo da camada', async () => {
  L.addLayer(() => {}); await wait(); expect(at).toBe(1);
  hear.clear(); vi.resetModules(); await import('./layers'); await wait(); expect(at).toBe(0);
});
