import { useSyncExternalStore } from 'react';
import Dexie from 'dexie';
import { db } from '../db/db';
import type { Id } from '../db/types';

// Desfazer/refazer por campanha. Os ganchos do Dexie registram o estado anterior
// de cada registro tocado; gravações seguidas (ex.: digitação) viram um passo só.
// Assim exclusões em cascata, conexões e sessões voltam juntas.

type TableName = 'entities' | 'images' | 'maps' | 'mapImages' | 'relationships' | 'sessions' | 'campaigns';
/** `after`: só em edições. Caminho do campo -> valor que a edição gravou. Desfazer mexe só nesses
 *  campos, para não apagar o que outra aba escreveu no mesmo registro. */
interface Change { table: TableName; key: Id; before: any | null; name?: string; after?: Map<string, unknown> }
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

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Volta `cur` de `after` para `before`. Em listas, item por item: o que não é desta edição fica. */
function revert(before: unknown, after: unknown, cur: unknown): unknown {
  if (!Array.isArray(before) || !Array.isArray(after) || !Array.isArray(cur) || same(cur, after)) return before;
  const id = (x: any) => (x && typeof x === 'object' ? x.id : x);
  const was = new Map(before.map((x) => [id(x), x])); const made = new Map(after.map((x) => [id(x), x]));
  const out = cur.filter((x) => was.has(id(x)) || !made.has(id(x))) // tira o que a edição criou
    .map((x) => {
      const b = was.get(id(x)); const a = made.get(id(x));
      if (!b || !a || typeof b !== 'object' || same(a, b)) return x;
      const item = { ...x };
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!same(a[k], b[k])) item[k] = b[k];
      return item;
    });
  before.forEach((x, i) => { // devolve o que a edição tirou
    if (!made.has(id(x)) && !out.some((o) => id(o) === id(x))) out.splice(Math.min(i, out.length), 0, x);
  });
  return out;
}

function record(table: TableName, key: Id, before: any | null, campaignId: Id | undefined, deleted = false, name?: string, mods?: Record<string, unknown>) {
  if (suppress || !campaignId) return;
  if (pending && pending.campaignId !== campaignId) flush();
  if (!pending) { pending = { campaignId, changes: new Map(), timer: 0 }; queueMicrotask(notify); }
  const k = `${table}:${key}`;
  if (!pending.changes.has(k)) {
    const b = before ? structuredClone(before) : null;
    if (b && deleted) b.__deleted = true;
    pending.changes.set(k, { table, key, before: b, name, after: mods ? new Map() : undefined });
  }
  const change = pending.changes.get(k)!;
  if (!mods) change.after = undefined; // criado ou excluído: vale o registro inteiro
  else if (change.after) {
    // o Dexie lista toda lista como alterada; aqui só entra o que mudou mesmo
    for (const [path, v] of Object.entries(mods)) if (!same(Dexie.getByKeyPath(before, path), v)) change.after.set(path, structuredClone(v));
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
    table.hook('updating', (mods, key, obj) => { record(t, key as Id, obj, (obj as any).campaignId, false, undefined, mods as Record<string, unknown>); });
    table.hook('deleting', (key, obj) => { record(t, key as Id, obj, (obj as any)?.campaignId, true); });
  }
  // campanha: só alterações (criar/excluir campanha não entram no histórico)
  db.campaigns.hook('updating', (mods, key, obj) => { record('campaigns', key as Id, obj, key as Id, false, undefined, mods as Record<string, unknown>); });
}

/** Executa sem registrar no histórico (importação, exemplo, posições automáticas). */
export async function withoutHistory<T>(fn: () => Promise<T>): Promise<T> {
  suppress++;
  try { return await fn(); } finally { suppress--; }
}

/** O que este registro precisa que exista para não ficar solto no banco. */
const owners = (c: Change): [TableName, Id][] => {
  const b = c.before;
  if (c.table === 'relationships') return [['entities', b.sourceId], ['entities', b.targetId]];
  if (c.table === 'mapImages') return [['maps', c.key]];
  if (c.table === 'images' && c.key !== b.campaignId) return [['entities', c.key]]; // a capa mora com o id da campanha
  return [['campaigns', b.campaignId]];
};

/** Iniciativa: passar a vez não entra no histórico. Desfazer outra coisa não pode levar a vez de volta, remontar pela
 *  metade uma ordem já encerrada, nem trocar por ela a que foi montada depois. */
function turnMovedOn(path: string, wrote: unknown, before: any, cur: any): boolean {
  if (path === 'turns') return !!before.turns && !same(cur.turns, wrote);
  if (!path.startsWith('turns.')) return false;
  return !cur.turns || (!Array.isArray(wrote) && !same(Dexie.getByKeyPath(cur, path), wrote));
}

const onlyDate = (paths: Map<string, unknown>) => [...paths.keys()].every((k) => k === 'updatedAt');

async function apply(step: Step): Promise<Step> {
  return withoutHistory(() => db.transaction('rw', [db.entities, db.images, db.maps, db.mapImages, db.relationships, db.sessions, db.campaigns], async () => {
    const inverse: Change[] = [];
    for (const c of [...step.changes].reverse()) {
      const t = db.table(c.table);
      const cur = await t.get(c.key);
      if (c.before && c.after) {
        if (!cur) continue; // excluído em outra aba: desfazer uma edição não o traz de volta
        const next = structuredClone(cur);
        const after = new Map<string, unknown>();
        for (const [path, v] of c.after) {
          if (turnMovedOn(path, v, c.before, cur)) continue;
          const back = structuredClone(revert(Dexie.getByKeyPath(c.before, path), v, Dexie.getByKeyPath(cur, path)));
          Dexie.setByKeyPath(next, path, back);
          after.set(path, back);
        }
        if (onlyDate(after)) continue; // nada voltou: a data da edição sozinha não conta
        inverse.push({ table: c.table, key: c.key, before: structuredClone(cur), after });
        await t.put(next);
        continue;
      }
      inverse.push({ table: c.table, key: c.key, before: cur ? structuredClone(cur) : null });
      if (c.before) await t.put(c.before); else await t.delete(c.key);
    }
    // quem era dono pode ter sido excluído depois (no aviso, dá para desfazer fora de ordem): nada volta solto
    for (const c of step.changes) {
      if (!c.before || c.after) continue;
      const found = await Promise.all(owners(c).map(([t, id]) => db.table(t).get(id)));
      if (found.every(Boolean)) continue;
      await db.table(c.table).delete(c.key);
      inverse.splice(inverse.findIndex((x) => x.table === c.table && x.key === c.key), 1);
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

/** Executa `fn` como um passo só dela e devolve quem desfaz exatamente esse passo, mesmo com edições depois.
 *  Quem desfaz responde 'before' se o passo já não estava lá (desfeito pelas setas) e 'gone' se o dono do que
 *  saiu foi excluído depois. `null`: nada mudou. */
export async function undoable(campaignId: Id, fn: () => Promise<unknown>): Promise<(() => Promise<'done' | 'before' | 'gone'>) | null> {
  flush();
  const st = stackOf(campaignId);
  const last = st.undo.at(-1);
  await fn();
  flush();
  const step = st.undo.at(-1);
  if (!step || step === last) return null;
  return async () => {
    flush();
    const i = st.undo.indexOf(step);
    if (i < 0) return 'before';
    st.undo.splice(i, 1);
    let back: Step;
    try { back = await apply(step); } catch (e) { st.undo.splice(i, 0, step); throw e; }
    const did = back.changes.length > 0;
    if (did) st.redo.push(back);
    notify();
    return did ? 'done' : 'gone';
  };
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

/** O conteúdo da campanha foi trocado inteiro: os passos antigos falam de registros que não existem mais. */
export function dropHistory(campaignId: Id) {
  if (pending?.campaignId === campaignId) { clearTimeout(pending.timer); pending = null; }
  stacks.delete(campaignId); notify();
}

/** Fecha o passo atual: o que vier depois (uma exclusão) se desfaz à parte do que foi digitado antes. */
export const newStep = () => flush();

/** para os testes */
export function _flushHistory() { flush(); }
