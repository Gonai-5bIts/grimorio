import type { Id } from '../db/types';

export interface Branch<T> { item: T; kids: Branch<T>[] }

/** Mais fundo que isso ninguém lê, e a tela não aguenta milhares de níveis: o resto fica no último nível. */
export const MAX_DEPTH = 60;

/** Monta a hierarquia. Quem está preso num ciclo (A dentro de B, B dentro de A) entra pela raiz em vez de sumir. */
export function treeOf<T extends { id: Id; parentId: Id | null }>(items: T[]): Branch<T>[] {
  const ids = new Set(items.map((i) => i.id));
  const kids = new Map<Id, T[]>();
  for (const i of items) if (i.parentId && ids.has(i.parentId)) { const l = kids.get(i.parentId); if (l) l.push(i); else kids.set(i.parentId, [i]); }
  const seen = new Set<Id>();
  const build = (item: T): Branch<T> => { // com fila, não recursivo: uma corrente longa estouraria a pilha
    seen.add(item.id);
    const root: Branch<T> = { item, kids: [] };
    const queue = [{ id: item.id, host: root, depth: 1 }];
    for (let at = 0; at < queue.length; at++) {
      const { id, host, depth } = queue[at];
      for (const k of kids.get(id) ?? []) {
        if (seen.has(k.id)) continue;
        seen.add(k.id);
        const b: Branch<T> = { item: k, kids: [] };
        host.kids.push(b);
        queue.push(depth < MAX_DEPTH ? { id: k.id, host: b, depth: depth + 1 } : { id: k.id, host, depth });
      }
    }
    return root;
  };
  const roots = items.filter((i) => !i.parentId || !ids.has(i.parentId)).map(build);
  for (const i of items) if (!seen.has(i.id)) roots.push(build(i));
  return roots;
}
