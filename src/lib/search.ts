import type { Entity, Session } from '../db/types';
import { KINDS } from './kinds';

export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export interface Hit {
  type: 'entity' | 'session';
  entity?: Entity;
  session?: Session;
  score: number;
  snippet: string;
  matchedTag?: string;
}

/** Textos já normalizados de um elemento. Ficam guardados até o elemento mudar,
 *  assim cada letra digitada na busca não renormaliza a campanha inteira. */
export interface Normed {
  u: number;
  name: string;
  tags: string[];
  category: string;
  bodies: { raw: string; n: string }[];
  /** nome + descrição + texto + etiquetas (filtro da biblioteca) */
  all: string;
}
const cache = new Map<string, Normed>();

export function normed(e: Entity): Normed {
  const raws = [
    e.summary, e.content, e.secret,
    ...Object.entries(e.fields).filter(([k]) => !KINDS[e.kind].fields.find((f) => f.key === k)?.ref).map(([, v]) => v),
    ...e.customFields.map((f) => `${f.label}: ${f.value}`),
    ...(e.secrets ?? []).map((x) => x.text),
  ].filter(Boolean);
  // confere também os textos: renomear um elemento muda os [[links]] dos outros sem contar como edição deles
  const c = cache.get(e.id);
  if (c && c.u === e.updatedAt && c.bodies.length === raws.length && raws.every((r, i) => r === c.bodies[i].raw)) return c;
  const n: Normed = {
    u: e.updatedAt,
    name: norm(e.name),
    tags: e.tags.map(norm),
    category: norm(e.category),
    bodies: raws.map((raw) => ({ raw, n: norm(raw) })),
    all: norm(`${e.name} ${e.summary} ${e.content} ${e.tags.join(' ')}`),
  };
  cache.set(e.id, n);
  return n;
}

function snippetOf(text: string, ntext: string, nq: string) {
  const i = ntext.indexOf(nq);
  if (i < 0) return '';
  const start = Math.max(0, i - 40);
  return (start ? '…' : '') + text.slice(start, i + nq.length + 70).replace(/\s+/g, ' ') + '…';
}

/** Busca em nome, etiquetas, categoria, descrições, campos, texto e sessões.
 *  Pontuação simples: nome > etiqueta > resto. "#etiqueta" busca só etiquetas. */
export function searchAll(q: string, entities: Entity[], sessions: Session[]): Hit[] {
  const raw = q.trim();
  if (!raw) return [];
  const tagOnly = raw.startsWith('#');
  const nq = norm(tagOnly ? raw.slice(1) : raw);
  if (!nq) return [];
  const hits: Hit[] = [];
  for (const e of entities) {
    const x = normed(e);
    const ti = x.tags.findIndex((t) => t.includes(nq));
    const tag = ti >= 0 ? e.tags[ti] : undefined;
    if (tagOnly) { if (tag) hits.push({ type: 'entity', entity: e, score: 50, snippet: '', matchedTag: tag }); continue; }
    let score = 0;
    if (x.name === nq) score = 100; else if (x.name.startsWith(nq)) score = 80; else if (x.name.includes(nq)) score = 60;
    if (tag) score = Math.max(score, 50);
    if (x.category.includes(nq)) score = Math.max(score, 30);
    let snippet = '';
    for (const b of x.bodies) { if (b.n.includes(nq)) { snippet = snippetOf(b.raw, b.n, nq); score = Math.max(score, 20); break; } }
    if (score) hits.push({ type: 'entity', entity: e, score: score + (e.favorite ? 5 : 0), snippet, matchedTag: tag });
  }
  if (!tagOnly) {
    for (const s of sessions) {
      const t = norm(`${s.number} ${s.title}`);
      let score = t.includes(nq) ? 60 : 0;
      let snippet = '';
      for (const b of [s.summary, s.prep, s.notes, s.highlights, ...s.items.map((i) => i.text)]) {
        if (!b) continue;
        const nb = norm(b);
        if (nb.includes(nq)) { snippet = snippetOf(b, nb, nq); score = Math.max(score, 20); break; }
      }
      if (score) hits.push({ type: 'session', session: s, score, snippet });
    }
  }
  return hits.sort((a, b) => b.score - a.score);
}
