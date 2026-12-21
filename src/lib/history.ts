import { useSyncExternalStore } from 'react';
import { db } from '../db/db';
import type { Id } from '../db/types';

// Desfazer/refazer por campanha. Os ganchos do Dexie registram o estado anterior
// de cada registro tocado; gravações seguidas (ex.: digitação) viram um passo só.
// Assim exclusões em cascata, conexões e sessões voltam juntas.

type TableName = 'entities' | 'images' | 'maps' | 'mapImages' | 'relationships' | 'sessions' | 'campaigns';
interface Change { table: TableName; key: Id; before: any | null; name?: string }
interface Step { campaignId: Id; label: string; changes: Change[] }

const GROUP_MS = 900;
const MAX = 60;
const stacks = new Map<Id, { undo: Step[]; redo: Step[] }>();
let pending: { campaignId: Id; changes: Map<string, Change>; timer: number } | null = null;
let suppress = 0;
let version = 0;
const subs = new Set<() => void>();
const notify = () => { version++; subs.forEach((f) => f()); };
const stackOf = (id: Id) => { let s = stacks.get(id); if (!s) stacks.set(id, s = { undo: [], redo: [] }); return s; };

function labelOf(changes: Change[]): string {
  const ents = changes.filter((c) => c.table === 'entities');
  const deleted = ents.find((c) => c.before && c.before.__deleted);
  if (deleted) return `exclusão de "${deleted.before.name}"`;
  const created = ents.find((c) => c.before === null);
  if (created) return `criação de "${created.name || 'elemento'}"`;
  const edited = ents.find((c) => c.before);
  if (edited) return `edição de "${edited.before.name || 'sem nome'}"`;
  if (changes.some((c) => c.table === 'images')) return 'imagem';
  const mp = changes.find((c) => c.table === 'maps');
  if (mp) return mp.before ? `mapa "${mp.before.name || 'sem nome'}"` : 'criação de mapa';
  if (changes.some((c) => c.table === 'mapImages')) return 'imagem do mapa';
  if (changes.some((c) => c.table === 'relationships')) return 'conexão';
  const s = changes.find((c) => c.table === 'sessions');
  if (s) return s.before ? `sessão ${s.before.number}` : 'criação de sessão';
  return 'configuração da campanha';
}

function flush() {
  if (!pending) return;
  clearTimeout(pending.timer);
  const changes = [...pending.changes.values()];
  const st = stackOf(pending.campaignId);
  // o marcador __deleted só serve para o rótulo
  const label = labelOf(changes);
  changes.forEach((c) => { if (c.before) delete c.before.__deleted; });
  st.undo.push({ campaignId: pending.campaignId, label, changes });
  if (st.undo.length > MAX) st.undo.shift();
  st.redo = [];
  pending = null;
  notify();
}

function record(table: TableName, key: Id, before: any | null, campaignId: Id | undefined, deleted = false, name?: string) {
  if (suppress || !campaignId) return;
  if (pending && pending.campaignId !== campaignId) flush();
  if (!pending) { pending = { campaignId, changes: new Map(), timer: 0 }; queueMicrotask(notify); }
  const k = `${table}:${key}`;
  if (!pending.changes.has(k)) {
    const b = before ? structuredClone(before) : null;
    if (b && deleted) b.__deleted = true;
    pending.changes.set(k, { table, key, before: b, name });
  }
  clearTimeout(pending.timer);
  pending.timer = setTimeout(flush, GROUP_MS) as unknown as number;
}

let installed = false;
/** Liga os ganchos uma vez (chamado em main.tsx). */
export function installHistory() {
  if (installed) return; installed = true;
  for (const t of ['entities', 'images', 'maps', 'mapImages', 'relationships', 'sessions'] as const) {
    const table = db.table(t);
    table.hook('creating', (key, obj) => { record(t, (key ?? obj.id) as Id, null, obj.campaignId, false, obj.name); });
    table.hook('updating', (_m, key, obj) => { record(t, key as Id, obj, (obj as any).campaignId); });
    table.hook('deleting', (key, obj) => { record(t, key as Id, obj, (obj as any)?.campaignId, true); });
  }
  // campanha: só alterações (criar/excluir campanha não entram no histórico)
  db.campaigns.hook('updating', (_m, key, obj) => { record('campaigns', key as Id, obj, key as Id); });
}

/** Executa sem registrar no histórico (importação, exemplo, posições automáticas). */
export async function withoutHistory<T>(fn: () => Promise<T>): Promise<T> {
  suppress++;
  try { return await fn(); } finally { suppress--; }
}

async function apply(step: Step): Promise<Step> {
  return withoutHistory(() => db.transaction('rw', [db.entities, db.images, db.maps, db.mapImages, db.relationships, db.sessions, db.campaigns], async () => {
    const inverse: Change[] = [];
    for (const c of [...step.changes].reverse()) {
      const t = db.table(c.table);
      const cur = await t.get(c.key);
      inverse.push({ table: c.table, key: c.key, before: cur ? structuredClone(cur) : null });
      if (c.before) await t.put(c.before); else await t.delete(c.key);
    }
    return { campaignId: step.campaignId, label: step.label, changes: inverse.reverse() };
  }));
}

export async function undo(campaignId: Id): Promise<string | null> {
  flush();
  const st = stackOf(campaignId);
  const step = st.undo.pop();
  if (!step) return null;
  try { st.redo.push(await apply(step)); } catch (e) { st.undo.push(step); throw e; }
  notify();
  return step.label;
}

export async function redo(campaignId: Id): Promise<string | null> {
  flush();
  const st = stackOf(campaignId);
  const step = st.redo.pop();
  if (!step) return null;
  try { st.undo.push(await apply(step)); } catch (e) { st.redo.push(step); throw e; }
  notify();
  return step.label;
}

export function useHistory(campaignId: Id) {
  useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => version);
  const st = stacks.get(campaignId);
  const hasPending = pending?.campaignId === campaignId;
  return {
    canUndo: hasPending || !!st?.undo.length,
    canRedo: !hasPending && !!st?.redo.length,
    nextUndo: hasPending ? 'última alteração' : st?.undo.at(-1)?.label,
    nextRedo: st?.redo.at(-1)?.label,
  };
}

/** para os testes */
export function _flushHistory() { flush(); }
