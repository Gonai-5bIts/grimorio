import type { Id } from '../db/types';

export interface Branch<T> { item: T; kids: Branch<T>[] }

/** Monta a hierarquia. Quem está preso num ciclo (A dentro de B, B dentro de A) entra pela raiz em vez de sumir. */
export function treeOf<T extends { id: Id; parentId: Id | null }>(items: T[]): Branch<T>[] {
  const ids = new Set(items.map((i) => i.id));
  const kids = new Map<Id, T[]>();
  for (const i of items) if (i.parentId && ids.has(i.parentId)) kids.set(i.parentId, [...(kids.get(i.parentId) ?? []), i]);
  const seen = new Set<Id>();
  const build = (item: T): Branch<T> => {
    seen.add(item.id);
    return { item, kids: (kids.get(item.id) ?? []).filter((k) => !seen.has(k.id)).map(build) };
  };
  const roots = items.filter((i) => !i.parentId || !ids.has(i.parentId)).map(build);
  for (const i of items) if (!seen.has(i.id)) roots.push(build(i));
  return roots;
}
