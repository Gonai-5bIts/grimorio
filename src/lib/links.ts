import type { Entity, Id, Session, SecretItem } from '../db/types';
import { KINDS } from './kinds';
import { norm } from './search';

// Links [[Nome]] entre textos. Resolvidos pelo nome (sem acento/maiúsculas),
// então renomear um elemento exige atualizar os textos que o citam (renameInText).

export const secretsOf = (e: Entity): SecretItem[] => e.secrets ?? [];

/** Colchetes no nome fechariam o link antes da hora: dentro de [[ ]] eles viram parênteses. */
export const linkName = (name: string) => name.replace(/\[/g, '(').replace(/\]/g, ')');
/** Forma usada para comparar o nome de um elemento com o texto de um link. */
export const linkKey = (name: string) => norm(linkName(name).trim());

/** Sem "[" no meio: um texto com milhares de "[[" nunca fechados travaria a busca. (Nomes já trocam colchete por parêntese.) */
export const LINK_BODY = '\\[\\[([^\\[\\]\\n]+)\\]\\]';
const LINK = new RegExp(LINK_BODY, 'g');

export function linkNames(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(LINK)) out.push(norm(m[1].trim()));
  return out;
}

/** Todos os textos livres de um elemento (onde um [[link]] pode aparecer). */
export function entityTexts(e: Entity): string[] {
  const refs = new Set(KINDS[e.kind].fields.filter((f) => f.ref).map((f) => f.key));
  return [
    e.summary, e.content, e.secret,
    ...Object.entries(e.fields).filter(([k]) => !refs.has(k)).map(([, v]) => v),
    ...e.customFields.map((f) => f.value),
    ...secretsOf(e).map((x) => x.text),
  ];
}

export const sessionTexts = (s: Session): string[] => [s.prep, s.notes, s.summary, s.highlights, ...s.items.map((i) => i.text)];

export interface Mentions { entities: Entity[]; sessions: Session[] }

/** "Citado em": para cada elemento, quem tem um [[link]] para ele. Uma passada por mudança nos dados. */
export function buildMentions(entities: Entity[], sessions: Session[]): Map<Id, Mentions> {
  const byName = new Map<string, Id>();
  for (const e of entities) { const n = linkKey(e.name); if (!byName.has(n)) byName.set(n, e.id); }
  const out = new Map<Id, Mentions>();
  const get = (id: Id) => { let m = out.get(id); if (!m) out.set(id, m = { entities: [], sessions: [] }); return m; };
  const targets = (texts: string[]) => {
    const ids = new Set<Id>();
    for (const t of texts) if (t && t.includes('[[')) for (const n of linkNames(t)) { const id = byName.get(n); if (id) ids.add(id); }
    return ids;
  };
  for (const e of entities) for (const id of targets(entityTexts(e))) if (id !== e.id) get(id).entities.push(e);
  for (const s of sessions) for (const id of targets(sessionTexts(s))) get(id).sessions.push(s);
  return out;
}

/** Troca [[antigo]] por [[novo]] (casando sem acento/maiúsculas).  */
export function renameInText(text: string, oldName: string, newName: string): string {
  if (!text || !text.includes('[[')) return text;
  const target = linkKey(oldName);
  return text.replace(LINK, (whole, inner: string) => (norm(inner.trim()) === target ? `[[${linkName(newName)}]]` : whole));
}

/** Nome digitado depois de "[[" ainda sem "]]", antes do cursor. */
export function pendingLink(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const i = before.lastIndexOf('[[');
  if (i < 0) return null;
  const q = before.slice(i + 2);
  if (q.includes(']') || q.includes('\n') || q.length > 60) return null;
  return { start: i + 2, query: q };
}
