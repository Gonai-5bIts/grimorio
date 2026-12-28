import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { expect, it } from 'vitest';
import config from '../vite.config';

const BASE = 'https://x.io/grimorio/';
const PAGE = (v: number) => `<script src="./assets/a-${v}.js"></script>`;
type Res = { ok: boolean; body: string; clone: () => Res; text: () => Promise<string>; arrayBuffer: () => Promise<unknown> };
const res = (body: string, ok = true): Res => ({ ok, body, clone: () => res(body, ok), text: async () => body, arrayBuffer: async () => body });
type Net = { reply: (url: string) => Res | Promise<Res> };
type Store = Map<string, Map<string, Res>>;

/** Roda o service worker da versão `v` com cache e rede de mentira. `store` pode ser o de uma versão anterior. */
function worker(net: Net, v = 1, store: Store = new Map()) {
  const handlers: Record<string, (e: any) => void> = {};
  const key = (r: any) => new URL(typeof r === 'string' ? r : r.url, BASE).href;
  const asked: { url: string; cache?: string }[] = [];
  const get = async (r: any, o?: { cache?: string }) => { asked.push(typeof r === 'string' ? { url: r, cache: o?.cache } : { url: r.url, cache: r.cache }); return net.reply(key(r)); };
  const caches = {
    open: async (n: string) => {
      const m = store.get(n) ?? new Map<string, Res>(); store.set(n, m);
      const fill = async (r: any) => { const x = await get(r); if (!x.ok) throw new Error('falhou'); return [key(r), x] as const; };
      return {
        addAll: async (l: any[]) => { for (const [k, x] of await Promise.all(l.map(fill))) m.set(k, x); },
        add: async (r: any) => { const [k, x] = await fill(r); m.set(k, x); },
        put: async (r: any, x: Res) => { m.set(key(r), x); }, match: async (r: any) => m.get(key(r)),
      };
    },
    keys: async () => [...store.keys()], delete: async (k: string) => store.delete(k),
    match: async (r: any) => { for (const m of store.values()) if (m.has(key(r))) return m.get(key(r)); return undefined; },
  };
  const self = { addEventListener: (n: string, f: any) => { handlers[n] = f; }, skipWaiting() {}, clients: { claim() {} }, location: { href: `${BASE}sw.js`, origin: 'https://x.io' } };
  const src = readFileSync('pwa/sw-template.js', 'utf8').replace('__VERSION__', String(v)).replace('const WAIT = 2000', 'const WAIT = 40')
    .replace('__FILES__', JSON.stringify(['./icon.svg', `./assets/a-${v}.js`])).replace('__EXTRAS__', JSON.stringify(['./assets/foto.webp']));
  vm.runInNewContext(src, { self, caches, URL, setTimeout, clearTimeout, fetch: get, Request: class { cache: string; constructor(public url: string, o: any) { this.cache = o.cache; } } });
  const fire = async (name: string, ev: object = {}) => {
    const waits: unknown[] = []; let out: unknown;
    handlers[name]({ ...ev, waitUntil: (p: unknown) => waits.push(p), respondWith: (p: unknown) => { out = p; } });
    const r = await out; await Promise.all(waits); return r as Res | undefined;
  };
  const start = async () => { await fire('install'); await fire('activate'); };
  return { start, fire, asked, store, open: (path = '') => fire('fetch', { request: { method: 'GET', mode: 'navigate', url: BASE + path } }), get: (path: string) => fire('fetch', { request: { method: 'GET', mode: 'cors', url: BASE + path } }) };
}
/** Servidor com a versão `v` no ar: os arquivos de outras versões dão 404. */
const site = (v: number) => (url: string) => (url === BASE ? res(PAGE(v)) : /a-\d/.test(url) && !url.endsWith(`a-${v}.js`) ? res('404', false) : res(`${url.slice(BASE.length)} v${v}`));
const down = () => { throw new Error('sem rede'); };

it('sem internet no meio de uma atualização, abre a versão anterior inteira', async () => {
  const net: Net = { reply: site(1) };
  const old = worker(net); await old.start();
  net.reply = site(2);
  expect((await old.open())!.body).toBe(PAGE(2)); // com rede, já mostra a nova
  expect(old.asked).toContainEqual({ url: BASE, cache: 'no-cache' }); // nunca a que o navegador guardou por conta própria
  net.reply = (u) => (u.endsWith('a-2.js') ? down() : site(2)(u));
  expect((await old.open())!.body).toBe(PAGE(1)); // página nova sem o código dela: fica na anterior
  const next = worker({ reply: (u) => (u.endsWith('a-2.js') ? down() : site(2)(u)) }, 2, old.store); // o sinal cai antes de a nova terminar
  await expect(next.start()).rejects.toThrow('sem rede');
  expect([...old.store.keys()]).toEqual(['grimorio-1']);
  net.reply = down;
  expect((await old.open())!.body).toBe(PAGE(1));
  expect((await old.get('assets/a-1.js'))!.body).toContain('v1');
});

it('atualização completa troca página e arquivos juntos e guarda só a versão anterior', async () => {
  const store: Store = new Map(); const net: Net = { reply: site(1) };
  for (const v of [1, 2, 3]) { net.reply = site(v); await worker(net, v, store).start(); }
  expect([...store.keys()]).toEqual(['grimorio-2', 'grimorio-3']);
  const now = worker({ reply: down }, 3, store);
  expect((await now.open())!.body).toBe(PAGE(3));
  expect((await now.get('icon.svg'))!.body).toBe('icon.svg v3');
  expect((await now.get('assets/a-2.js'))!.body).toContain('v2'); // aba que ficou aberta na anterior
});

it('página de outra versão no meio da publicação não é guardada', async () => {
  const w = worker({ reply: (u) => (u === BASE ? res(PAGE(2)) : site(1)(u)) });
  await expect(w.start()).rejects.toThrow('outra versão'); expect(w.store.size).toBe(0);
});

it('com sinal fraco, abre a cópia em vez de esperar; sem cópia, espera', async () => {
  const net: Net = { reply: site(1) }; const w = worker(net); await w.start();
  const late = (ms: number) => () => new Promise<Res>((r) => { setTimeout(() => r(res('TARDE')), ms); });
  net.reply = late(400); const t = Date.now();
  expect((await w.open())!.body).toBe(PAGE(1)); expect(Date.now() - t).toBeLessThan(300);
  expect((await worker({ reply: late(80) }).open())!.body).toBe('TARDE');
});

it('404 ou ícone aberto não vira a tela inicial offline, e imagem do exemplo que falha não impede a instalação', async () => {
  const net: Net = { reply: (u) => (u.endsWith('.webp') ? down() : site(1)(u)) };
  const w = worker(net); await w.start();
  net.reply = () => res('ÍCONE'); expect((await w.open('icon.svg'))!.body).toBe('ÍCONE');
  net.reply = () => res('404', false); await w.open();
  net.reply = down; expect((await w.open())!.body).toBe(PAGE(1));
});

it('ao instalar, busca de novo o que não tem hash no nome', async () => {
  const w = worker({ reply: site(1) }); await w.start();
  expect(Object.fromEntries(w.asked.map((x) => [x.url, x.cache]))).toEqual({ './': 'reload', './icon.svg': 'reload', './assets/a-1.js': undefined, './assets/foto.webp': undefined });
});

it('trocar só o ícone muda a versão', () => {
  const plugin = (config as any)({ mode: 'production' }).plugins.flat().find((p: any) => p.name === 'grimorio-sw');
  const version = () => { let out = ''; plugin.generateBundle.call({ emitFile: (f: any) => { out = f.source; } }, {}, { 'index.html': {}, 'assets/a-1.js': {} }); return /const CACHE = '(.*)'/.exec(out)![1]; };
  const home = process.cwd();
  const copy = mkdtempSync(join(tmpdir(), 'grimorio-')); // cópia: o teste não mexe nos arquivos do projeto
  try {
    for (const f of ['pwa', 'public', 'index.html']) cpSync(f, join(copy, f), { recursive: true });
    process.chdir(copy);
    const a = version(); expect(version()).toBe(a);
    appendFileSync('public/icon.svg', ' ');
    expect(version()).not.toBe(a);
  } finally { process.chdir(home); rmSync(copy, { recursive: true, force: true }); }
});

it('a lista obrigatória tem o código e as letras latinas; fontes antigas e de outros alfabetos ficam de fora', () => {
  const plugin = (config as any)({ mode: 'production' }).plugins.flat().find((p: any) => p.name === 'grimorio-sw');
  let out = '';
  const names = ['index-1.js', 'Maps-1.js', 'index-1.css', 'x-latin-400-normal-1.woff2', 'x-latin-ext-400-normal-1.woff2', 'x-latin-400-normal-1.woff', 'x-greek-400-normal-1.woff2', 'x-cyrillic-ext-wght-normal-1.woff2', 'x-vietnamese-400-normal-1.woff2', 'odila-1.webp'];
  plugin.generateBundle.call({ emitFile: (f: any) => { out = f.source; } }, {}, Object.fromEntries(['index.html', ...names.map((n) => `assets/${n}`)].map((n) => [n, {}])));
  const list = (n: string) => (JSON.parse(new RegExp(`const ${n} = (\\[.*?\\]);`).exec(out)![1]) as string[]).filter((f) => f.includes('assets/')).map((f) => f.slice(9)).sort();
  expect(list('FILES')).toEqual(['Maps-1.js', 'index-1.css', 'index-1.js', 'x-latin-400-normal-1.woff2', 'x-latin-ext-400-normal-1.woff2']);
  expect(list('EXTRAS')).toEqual(['odila-1.webp']);
});
