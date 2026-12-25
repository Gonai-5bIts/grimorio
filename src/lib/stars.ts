import type { Entity, EntityKind, Id, Relationship } from '../db/types';
import { KINDS } from './kinds';

/** A campanha vista de longe: cada elemento é um ponto, cada ligação é uma linha. */
export interface Star { id: Id; name: string; kind: EntityKind; x: number; y: number; weight: number }
export interface Sky { stars: Star[]; links: [number, number][] }

type Dot = Pick<Entity, 'id' | 'name' | 'kind' | 'fields' | 'parentId' | 'favorite'>;
type Rel = Pick<Relationship, 'sourceId' | 'targetId'>;

/** Número estável de 0 a 1 tirado do texto: o céu de uma campanha é sempre o mesmo. */
export function seed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** As mesmas ligações da ficha: relacionamentos, campos de referência e "fica em". Uma linha por par. */
function pairs(dots: Dot[], rels: Rel[]): [Id, Id][] {
  const known = new Set(dots.map((d) => d.id));
  const seen = new Set<string>(); const out: [Id, Id][] = [];
  const add = (a: Id, b: Id | null | undefined) => {
    if (!b || a === b || !known.has(a) || !known.has(b)) return;
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (!seen.has(k)) { seen.add(k); out.push([a, b]); }
  };
  rels.forEach((r) => add(r.sourceId, r.targetId));
  for (const d of dots) {
    for (const f of KINDS[d.kind]?.fields ?? []) if (f.ref) add(d.id, d.fields?.[f.key]);
    add(d.id, d.parentId);
  }
  return out;
}

/** Campanhas grandes mostram os elementos mais ligados: mais que isso vira mancha, não desenho. */
export function buildSky(dots: Dot[], rels: Rel[], max = 90): Sky {
  const all = pairs(dots, rels);
  const degree = new Map<Id, number>();
  for (const [a, b] of all) { degree.set(a, (degree.get(a) ?? 0) + 1); degree.set(b, (degree.get(b) ?? 0) + 1); }
  const rank = (d: Dot) => (degree.get(d.id) ?? 0) + (d.favorite ? 1.5 : 0);
  const chosen = [...dots].sort((a, b) => rank(b) - rank(a) || seed(a.id) - seed(b.id)).slice(0, max);
  const at = new Map(chosen.map((d, i) => [d.id, i]));
  const links = all.filter(([a, b]) => at.has(a) && at.has(b)).map(([a, b]) => [at.get(a)!, at.get(b)!] as [number, number]);
  const top = Math.max(1, ...chosen.map(rank));
  const xy = arrange(chosen.map((d) => d.id), links);
  return { stars: chosen.map((d, i) => ({ id: d.id, name: d.name, kind: d.kind, weight: Math.sqrt(rank(d) / top), ...xy[i] })), links };
}

/** Molas nas ligações, repulsão entre os pontos. Devolve posições de 0 a 1 nos dois eixos. */
function arrange(ids: Id[], links: [number, number][]): { x: number; y: number }[] {
  const n = ids.length;
  if (!n) return [];
  if (n === 1) return [{ x: 0.5, y: 0.5 }];
  const p = ids.map((id, i) => {
    const a = i * 2.39996 + seed(id) * 0.9; const r = Math.sqrt((i + 0.6) / n);
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  });
  const k = 1.1 / Math.sqrt(n);
  const steps = n > 60 ? 90 : 160;
  for (let s = 0; s < steps; s++) {
    const heat = 0.09 * (1 - s / steps) + 0.002;
    const f = p.map((q) => ({ x: -q.x * 0.35, y: -q.y * 0.35 })); // puxa de leve para o centro: grupos soltos não fogem
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = p[i].x - p[j].x || 1e-4; const dy = p[i].y - p[j].y || 1e-4;
      const d2 = Math.max(dx * dx + dy * dy, 1e-4); const push = (k * k) / d2;
      f[i].x += dx * push; f[i].y += dy * push; f[j].x -= dx * push; f[j].y -= dy * push;
    }
    for (const [a, b] of links) {
      const dx = p[a].x - p[b].x; const dy = p[a].y - p[b].y; const pull = Math.hypot(dx, dy) / k;
      f[a].x -= dx * pull; f[a].y -= dy * pull; f[b].x += dx * pull; f[b].y += dy * pull;
    }
    for (let i = 0; i < n; i++) {
      const len = Math.hypot(f[i].x, f[i].y) || 1; const go = Math.min(len, heat) / len;
      p[i].x += f[i].x * go; p[i].y += f[i].y * go;
    }
  }
  // poucos pontos: ficam juntos no meio, em vez de um em cada canto
  const near = n < 7 ? 0.45 + n * 0.08 : 1;
  const xs = p.map((q) => q.x); const ys = p.map((q) => q.y);
  const x0 = Math.min(...xs); const y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0; const h = Math.max(...ys) - y0;
  const side = Math.max(w, h, 1e-6); // campanha em fila não estica até as bordas
  const fx = Math.max(w, side * 0.55); const fy = Math.max(h, side * 0.55);
  const mid = (v: number) => 0.5 + (v - 0.5) * near;
  return p.map((q) => ({ x: mid((q.x - x0 + (fx - w) / 2) / fx), y: mid((q.y - y0 + (fy - h) / 2) / fy) }));
}

/** Ordem em que o desenho aparece: do ponto mais ligado para fora; os soltos por último. De 0 a 1. */
export function drawOrder(sky: Sky): number[] {
  const n = sky.stars.length;
  const near: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of sky.links) { near[a].push(b); near[b].push(a); }
  const step = new Array<number>(n).fill(-1); let last = 0;
  for (let root = 0; root < n; root++) {
    if (step[root] >= 0) continue;
    step[root] = near[root].length ? (root === 0 ? 0 : 1) : 2;
    const queue = [root];
    for (let q = 0; q < queue.length; q++) for (const m of near[queue[q]]) if (step[m] < 0) { step[m] = step[queue[q]] + 1; queue.push(m); }
  }
  last = Math.max(1, ...step);
  return step.map((s) => s / last);
}
