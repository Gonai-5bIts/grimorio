import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { expect, it } from 'vitest';
import config from '../vite.config';

const BASE = 'https://x.io/grimorio/';
type Res = { ok: boolean; body: string; clone: () => Res };
const res = (body: string, ok = true): Res => ({ ok, body, clone: () => res(body, ok) });

/** Roda o service worker com cache e rede de mentira. */
function worker(net: { reply: (url: string) => Res }) {
  const store = new Map<string, Map<string, unknown>>();
  const handlers: Record<string, (e: any) => void> = {};
  const key = (r: any) => new URL(typeof r === 'string' ? r : r.url, BASE).href;
  const installed: { url: string; cache?: string }[] = [];
  const caches = {
    open: async (n: string) => {
      const m = store.get(n) ?? new Map(); store.set(n, m);
      return { addAll: async (l: any[]) => l.forEach((f) => { installed.push(typeof f === 'string' ? { url: f } : f); m.set(key(f), 'instalado'); }), put: async (k: any, v: Res) => { m.set(key(k), v.body); } };
    },
    keys: async () => [...store.keys()], delete: async (k: string) => store.delete(k),
    match: async (r: any) => { for (const m of store.values()) if (m.has(key(r))) return m.get(key(r)); return undefined; },
  };
  const self = { addEventListener: (n: string, f: any) => { handlers[n] = f; }, skipWaiting() {}, clients: { claim() {} }, location: { href: `${BASE}sw.js`, origin: 'https://x.io' } };
  const src = readFileSync('pwa/sw-template.js', 'utf8').replace('__VERSION__', '1').replace('__FILES__', JSON.stringify(['./', 'icon.svg', './assets/a-1.js']));
  vm.runInNewContext(src, { self, caches, URL, fetch: async (r: any) => net.reply(r.url), Request: class { cache: string; constructor(public url: string, o: any) { this.cache = o.cache; } } });
  const fire = async (name: string, ev: object = {}) => {
    const waits: unknown[] = []; let out: unknown;
    handlers[name]({ ...ev, waitUntil: (p: unknown) => waits.push(p), respondWith: (p: unknown) => { out = p; } });
    const r = await out; await Promise.all(waits); return r;
  };
  return { fire, installed, open: (path: string) => fire('fetch', { request: { method: 'GET', mode: 'navigate', url: BASE + path } }) };
}

it('404 ou ícone aberto não vira a tela inicial offline; a página certa vira', async () => {
  const net = { reply: (_: string) => res('ÍCONE') };
  const w = worker(net);
  await w.fire('install');
  const offline = async () => { const was = net.reply; net.reply = () => { throw new Error('sem rede'); }; const r = await w.open(''); net.reply = was; return r; };
  await w.open('icon.svg'); expect(await offline()).toBe('instalado');
  net.reply = () => res('404', false); await w.open(''); expect(await offline()).toBe('instalado');
  net.reply = () => res('PÁGINA NOVA'); await w.open(''); expect(await offline()).toBe('PÁGINA NOVA');
});

it('ao instalar, busca de novo o que não tem hash no nome', async () => {
  const w = worker({ reply: () => res('') });
  await w.fire('install');
  expect(w.installed.map((x) => x.cache)).toEqual(['reload', 'reload', undefined]);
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
