import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// histórico de mentira com a parte que importa: passos, estado, e go() que só acontece depois
type S = { state: unknown; url: string };
let steps: S[]; let at: number; let asked = false; const hear = new Map<string, Set<() => void>>();
const fire = (t: string) => hear.get(t)?.forEach((f) => f());
// relógio de mentira: com o computador ocupado, esperar de verdade falhava à toa
const wait = () => vi.advanceTimersByTimeAsync(80);
const settle = () => vi.advanceTimersByTimeAsync(260); // o passo de uma camada fechada espera um instante antes de sair
const tap = () => fire('pointerup');
const visit = (url: string) => { steps.length = ++at; steps[at] = { state: null, url }; fire('popstate'); fire('hashchange'); };
const back = async (d = -1) => { history.go(d); await wait(); };
const shape = () => steps.map((s) => `${s.url}${(s.state as { n: number })?.n || ''}`).join(' ') + ` @${at}`;

let L: typeof import('./layers');
beforeEach(async () => {
  vi.useFakeTimers();
  steps = [{ state: null, url: 'a' }]; at = 0; asked = false; hear.clear();
  const history = {
    get state() { return steps[at].state; },
    pushState(state: unknown) { const { url } = steps[at]; steps.length = ++at; steps[at] = { state, url }; },
    replaceState(state: unknown, _: string, url?: string) { steps[at] = { state, url: url ?? steps[at].url }; },
    go(d: number) { asked = true; setTimeout(() => { const to = at + d; if (!steps[to]) return; const moved = steps[to].url !== steps[at].url; at = to; fire('popstate'); if (moved) fire('hashchange'); }, 3); },
  };
  vi.stubGlobal('history', history); vi.stubGlobal('location', { get hash() { return steps[at].url; } });
  vi.stubGlobal('window', { addEventListener: (t: string, f: () => void) => { if (!hear.has(t)) hear.set(t, new Set()); hear.get(t)!.add(f); } });
  const box = new Map<string, string>(); vi.stubGlobal('sessionStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) });
  vi.resetModules(); L = await import('./layers'); tap();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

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
  L.dropLayer(m); await settle(); expect(at).toBe(0);
});

it('fechar e ir para outra tela: o passo que sobrou é pulado nos dois sentidos', async () => {
  const l = L.addLayer(() => {}); await wait();
  L.dropLayer(l); visit('b'); await wait(); expect(shape()).toBe('a a1 b @2');
  await back(); expect(at).toBe(0);
  await back(1); expect(steps[at].url).toBe('b');
});

it('navegar enquanto o navegador ainda desfaz o passo não perde a tela nova', async () => {
  const l = L.addLayer(() => {}); await wait();
  L.dropLayer(l); while (!asked) await vi.advanceTimersByTimeAsync(1); visit('b'); await wait(); await wait();
  expect(steps[at].url).toBe('b'); await back(); expect(at).toBe(0);
});

it('camada ocupada não fecha e o passo dela volta', async () => {
  L.addLayer(() => false); await wait(); await back(); expect(at).toBe(0);
  tap(); await wait(); expect(shape()).toBe('a a1 @1');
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

it('sem um toque depois do Voltar não cria passo: o Chrome pularia o site inteiro', async () => {
  visit('b'); await wait(); await back();
  L.addLayer(() => {}); await wait(); expect(at).toBe(0);
  tap(); await wait(); expect(shape()).toBe('a a1 @1');
});

it('trocar uma camada por outra que espera a gravação mantém o passo', async () => {
  const l = L.addLayer(() => {}); await wait(); L.dropLayer(l); await wait(); L.addLayer(() => {}); await settle();
  expect(shape()).toBe('a a1 @1');
});

it('tocar no link da própria tela com o menu aberto não deixa um Voltar sem efeito', async () => {
  visit('b'); await wait(); const l = L.addLayer(() => {}); await wait();
  steps[at] = { state: null, url: 'b' }; fire('popstate'); // o navegador troca o passo atual
  L.dropLayer(l); await settle(); expect(at).toBe(1);
  await back(); expect(at).toBe(0);
});

it('Avançar depois de recarregar passa por cima do passo de uma camada antiga', async () => {
  const l = L.addLayer(() => {}); await wait(); L.dropLayer(l); visit('b'); await wait(); await back(); expect(at).toBe(0);
  hear.clear(); vi.resetModules(); await import('./layers'); await back(1); await wait();
  expect(steps[at].url).toBe('b');
});

it('navegador que recusa mexer no histórico: nada quebra nem fica tentando sem parar', async () => {
  const h = history as unknown as { replaceState: (...a: unknown[]) => void; pushState: (...a: unknown[]) => void }; const { replaceState, pushState } = h; let tries = 0;
  h.replaceState = h.pushState = () => { tries += 1; throw new Error('limite'); };
  expect(() => { visit('b'); L.replaceUrl('b?q=x'); }).not.toThrow(); L.addLayer(() => {}); tap(); await settle();
  expect(tries).toBeLessThan(10);
  h.replaceState = replaceState; h.pushState = pushState; tap(); await settle(); expect(shape()).toBe('a b b1 @2');
  await back(); await back(); expect(at).toBe(0);
});

it('estado estragado no histórico: o site abre e começa do zero', async () => {
  for (const state of [{ i: NaN, n: Infinity }, { i: -4, n: -9 }, { i: 1e9, n: 0 }, { i: 1, n: 5 }, 'oi']) {
    steps = [{ state, url: 'a' }]; at = 0; asked = false; hear.clear(); vi.resetModules(); await import('./layers');
    expect(steps[0].state).toEqual({ i: 0, n: 0 }); expect(asked).toBe(false);
  }
});

it('fila guardada com lixo não atrapalha o Voltar', async () => {
  sessionStorage.setItem('grimorio:passos', '[0,"a",null,{}]'); steps = [{ state: { i: 0, n: 0 }, url: 'a' }]; at = 0; hear.clear(); vi.resetModules(); L = await import('./layers'); tap();
  visit('b'); L.addLayer(() => {}); await settle(); expect(shape()).toBe('a b b1 @2'); await back(); await back(); expect(at).toBe(0);
});
