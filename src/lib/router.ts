import { useSyncExternalStore } from 'react';
import { replaceUrl } from './layers'; // primeiro: ele guarda a rolagem antes de a tela trocar

// Rotas em hash (funciona aberto de qualquer pasta / hospedagem estática):
//   #/                      campanhas
//   #/c/<id>/<secao>[/<sub>][?q=...]
export interface Route { campaignId: string | null; section: string; sub: string | null; query: URLSearchParams }

/** Endereço copiado pela metade ("100%") não pode impedir o app de abrir. */
const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

function parse(hash = location.hash): Route {
  const raw = hash.replace(/^#\/?/, '');
  const [path, qs = ''] = raw.split('?');
  const parts = path.split('/').filter(Boolean).map(decode);
  const query = new URLSearchParams(qs);
  if (parts[0] !== 'c' || !parts[1]) return { campaignId: null, section: '', sub: null, query };
  return { campaignId: parts[1], section: parts[2] || 'visao', sub: parts[3] ?? null, query };
}

let current = parse();
const subs = new Set<() => void>();
window.addEventListener('hashchange', () => { current = parse(); subs.forEach((f) => f()); });

/** Tira o que vem depois do "?" sem criar um passo no histórico. */
export const dropQuery = () => swap(location.hash.split('?')[0]);

/** Troca o endereço sem criar um passo no histórico, e a tela acompanha mesmo se o navegador recusar a troca. */
export function swap(url: string) {
  replaceUrl(url);
  current = parse(url); subs.forEach((f) => f());
}

export const useRoute = () =>
  useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => current);

export const href = (campaignId: string | null, section = '', sub?: string | null, q?: Record<string, string>) => {
  if (!campaignId) return '#/';
  let h = `#/c/${encodeURIComponent(campaignId)}/${section || 'visao'}`;
  if (sub) h += `/${encodeURIComponent(sub)}`;
  if (q) { const s = new URLSearchParams(q).toString(); if (s) h += `?${s}`; }
  return h;
};

/** Ir para onde já se está avisa mesmo assim: pedir de novo "ver no mapa mental" centraliza outra vez. */
export const go = (...args: Parameters<typeof href>) => {
  const h = href(...args);
  if (location.hash === h) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = h;
};
