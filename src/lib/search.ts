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

function snippetOf(text: string, nq: string) {
  const i = norm(text).indexOf(nq);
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
    const tag = e.tags.find((t) => norm(t).includes(nq));
    if (tagOnly) { if (tag) hits.push({ type: 'entity', entity: e, score: 50, snippet: '', matchedTag: tag }); continue; }
    const name = norm(e.name);
    let score = 0;
    if (name === nq) score = 100; else if (name.startsWith(nq)) score = 80; else if (name.includes(nq)) score = 60;
    if (tag) score = Math.max(score, 50);
    if (norm(e.category).includes(nq)) score = Math.max(score, 30);
    const bodies = [e.summary, e.content, e.secret, ...Object.entries(e.fields).filter(([k]) => !KINDS[e.kind].fields.find((f) => f.key === k)?.ref).map(([, v]) => v), ...e.customFields.map((f) => `${f.label}: ${f.value}`)];
    let snippet = '';
    for (const b of bodies) { if (b && norm(b).includes(nq)) { snippet = snippetOf(b, nq); score = Math.max(score, 20); break; } }
    if (score) hits.push({ type: 'entity', entity: e, score: score + (e.favorite ? 5 : 0), snippet, matchedTag: tag });
  }
  if (!tagOnly) {
    for (const s of sessions) {
      const t = norm(`${s.number} ${s.title}`);
      let score = t.includes(nq) ? 60 : 0;
      let snippet = '';
      for (const b of [s.summary, s.prep, s.notes, s.highlights, ...s.items.map((i) => i.text)]) {
        if (b && norm(b).includes(nq)) { snippet = snippetOf(b, nq); score = Math.max(score, 20); break; }
      }
      if (score) hits.push({ type: 'session', session: s, score, snippet });
    }
  }
  return hits.sort((a, b) => b.score - a.score);
}
