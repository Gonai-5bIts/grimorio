import type { Entity, Id, MindTree, MindTreeNode, Relationship } from '../db/types';
import { KINDS } from './kinds';
import { entityTexts, linkKey, linkNames, secretsOf } from './links';
import { MAX_DEPTH } from './tree';

// O mapa mental como árvore (tema central › ramos › sub-ramos) e o cálculo das posições a partir dela.

export const NODE_W = 188;
export const NODE_H = 64; // nome em duas linhas
const GAP_X = 56; // espaço para o rótulo da linha
const GAP_Y = 34;
export type Point = { x: number; y: number };

/** Ligação entre dois elementos. `line`: aparece como linha no mapa; sem isso, é só citação em texto. */
interface Link { a: Id; b: Id; label: string; line: boolean }

export function linksOf(entities: Entity[], relationships: Relationship[], typeLabel: (id: Id | null) => string | undefined = () => undefined): Link[] {
  const ids = new Set(entities.map((e) => e.id));
  const out: Link[] = [];
  const add = (a: Id, b: Id | null | undefined, label: string, line: boolean) => { if (b && a !== b && ids.has(a) && ids.has(b)) out.push({ a, b, label, line }); };
  for (const r of relationships) add(r.sourceId, r.targetId, r.label || typeLabel(r.typeId) || 'relacionado a', true);
  const byName = new Map<string, Id>();
  for (const e of entities) { const n = linkKey(e.name); if (!byName.has(n)) byName.set(n, e.id); }
  for (const e of entities) {
    add(e.id, e.parentId, 'fica em', true);
    for (const f of KINDS[e.kind].fields) if (f.ref) add(e.id, e.fields[f.key], f.label.toLowerCase(), true);
    for (const x of secretsOf(e)) for (const c of x.clueIds) add(e.id, c, 'pista', false);
    for (const t of entityTexts(e)) if (t && t.includes('[[')) for (const n of linkNames(t)) add(e.id, byName.get(n), 'cita', false);
  }
  return out;
}

/** Ordem que não depende dos ids (são sorteados): a mesma campanha dá sempre o mesmo desenho. */
function inOrder(entities: Entity[], relationships: Relationship[]): [Entity[], Relationship[]] {
  const es = [...entities].sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name, 'pt-BR'));
  const at = new Map(es.map((e, i) => [e.id, i]));
  const rank = (id: Id) => at.get(id) ?? -1;
  return [es, [...relationships].sort((a, b) => rank(a.sourceId) - rank(b.sourceId) || rank(a.targetId) - rank(b.targetId))];
}

interface Tree { roots: Id[]; kids: Map<Id, Id[]>; via: Map<Id, Link> }

/** Árvore que alcança tudo a partir do elemento mais ligado: cada um pende de quem está mais perto do centro.
 *  Grupos sem ligação entre si viram raízes separadas (o maior primeiro). `fixed` é a árvore vinda do arquivo. */
function buildTree(ids: Id[], links: Link[], fixed?: MindTree | null): Tree {
  const near = new Map<Id, { id: Id; link: Link }[]>(ids.map((id) => [id, []]));
  for (const l of links) { near.get(l.a)?.push({ id: l.b, link: l }); near.get(l.b)?.push({ id: l.a, link: l }); }
  const degree = (id: Id) => near.get(id)!.reduce((s, n) => s + (n.link.line ? 1 : 0.2), 0);
  const kids = new Map<Id, Id[]>(ids.map((id) => [id, []]));
  const via = new Map<Id, Link>();
  const seen = new Set<Id>();
  const roots: Id[] = [];

  /** Leva a árvore adiante a partir de `from`: linhas do mapa primeiro, citações só para quem sobrar. */
  const grow = (from: Id[]) => {
    const reached = [...from];
    for (const line of [true, false]) {
      const queue = [...reached];
      while (queue.length) {
        const cur = queue.shift()!;
        for (const n of near.get(cur)!) {
          if (seen.has(n.id) || (line && !n.link.line)) continue;
          seen.add(n.id); kids.get(cur)!.push(n.id); via.set(n.id, n.link); queue.push(n.id); reached.push(n.id);
        }
      }
    }
    return reached.length;
  };

  if (fixed) {
    const walk = (list: MindTreeNode[], parent: Id | null) => {
      for (const n of list) {
        const mine = near.has(n.id) && !seen.has(n.id);
        if (mine) { seen.add(n.id); if (parent) kids.get(parent)!.push(n.id); else roots.push(n.id); }
        walk(n.filhos, mine ? n.id : parent);
      }
    };
    if (fixed.centro) walk([{ id: fixed.centro, ligacao: '', filhos: fixed.ramos }], null); else walk(fixed.ramos, null);
    walk(fixed.soltos, null);
    grow([...seen]); // elementos que o arquivo esqueceu de pôr na árvore
  }
  const sizes = new Map<Id, number>();
  const order = new Map(ids.map((id) => [id, degree(id)]));
  const rest: Id[] = [];
  for (const id of [...ids].sort((a, b) => order.get(b)! - order.get(a)!)) {
    if (seen.has(id)) continue;
    seen.add(id); rest.push(id); sizes.set(id, grow([id]));
  }
  roots.push(...rest.sort((a, b) => sizes.get(b)! - sizes.get(a)!));
  return { roots, kids, via };
}

/** Afasta cartões que se sobrepõem, sempre pelo lado mais curto. Altera `ps`. */
function separate(ps: Point[], passes: number, gapX = GAP_X, gapY = GAP_Y): boolean {
  const w = NODE_W + gapX; const h = NODE_H + gapY;
  for (let k = 0; k < passes; k++) {
    let hit = false;
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i]; const b = ps[j];
      const dx = b.x - a.x; const dy = b.y - a.y;
      const ox = w - Math.abs(dx); const oy = h - Math.abs(dy);
      if (ox <= 0.5 || oy <= 0.5) continue;
      hit = true;
      if (ox / w < oy / h) { const s = (dx < 0 ? -1 : 1) * (ox / 2 + 0.5); a.x -= s; b.x += s; }
      else { const s = (dy < 0 ? -1 : 1) * (oy / 2 + 0.5); a.y -= s; b.y += s; }
    }
    if (!hit) return true;
  }
  return false;
}

/** Um grupo ligado: tema no meio, ramos em volta. Devolve centros dos cartões, com a raiz em 0,0. */
function radial(root: Id, kids: Map<Id, Id[]>, links: Link[]): Map<Id, Point> {
  const order: { id: Id; depth: number; parent: number }[] = [{ id: root, depth: 0, parent: -1 }];
  for (let i = 0; i < order.length; i++) for (const c of kids.get(order[i].id)!) order.push({ id: c, depth: order[i].depth + 1, parent: i });
  const n = order.length;
  const leaves = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { leaves[i] = Math.max(1, leaves[i]); if (i) leaves[order[i].parent] += leaves[i]; }
  // cada anel tem raio suficiente para os cartões dele
  const count: number[] = [];
  for (const o of order) count[o.depth] = (count[o.depth] ?? 0) + 1;
  const radius = [0];
  for (let d = 1; d < count.length; d++) radius[d] = Math.max(radius[d - 1] + 170, (count[d] * 120) / (2 * Math.PI));
  // cada ramo recebe uma fatia do círculo do tamanho do que carrega
  const from = new Array<number>(n).fill(0); const next = new Array<number>(n).fill(0); const span = new Array<number>(n).fill(0);
  from[0] = next[0] = -Math.PI / 2; span[0] = Math.PI * 2;
  const ps: Point[] = [{ x: 0, y: 0 }];
  for (let i = 1; i < n; i++) {
    const p = order[i].parent;
    span[i] = (span[p] * leaves[i]) / leaves[p];
    from[i] = next[i] = next[p]; next[p] += span[i];
    const ang = from[i] + span[i] / 2; const r = radius[order[i].depth];
    ps.push({ x: Math.cos(ang) * r * 1.5, y: Math.sin(ang) * r });
  }
  // acomoda: puxa cada um para perto do seu ramo e, de leve, das outras ligações
  const at = new Map(order.map((o, i) => [o.id, i]));
  const cross = links.flatMap((l) => {
    const a = at.get(l.a); const b = at.get(l.b);
    return a == null || b == null || order[a].parent === b || order[b].parent === a ? [] : [[a, b] as const];
  });
  const steps = n > 2000 ? 12 : n > 600 ? 40 : 160;
  for (let k = 0; k < steps; k++) {
    const heat = 1 - k / steps;
    const pull = (a: number, b: number, ideal: number, force: number) => {
      const dx = ps[b].x - ps[a].x; const dy = (ps[b].y - ps[a].y) * 1.5;
      const len = Math.hypot(dx, dy) || 1;
      const f = ((len - ideal) / len) * force * heat;
      ps[a].x += dx * f; ps[a].y += (dy / 1.5) * f; ps[b].x -= dx * f; ps[b].y -= (dy / 1.5) * f;
    };
    for (let i = 1; i < n; i++) pull(order[i].parent, i, 300, 0.06);
    for (const [a, b] of cross) pull(a, b, 480, Math.min(0.004, 1 / (cross.length + 1)));
    separate(ps, 1);
  }
  separate(ps, Math.max(4, Math.min(400, Math.round(2.4e8 / (n * n))))); // com milhares, poucas passadas: cada uma compara todos com todos
  const o = { ...ps[0] };
  return new Map(order.map((x, i) => [x.id, { x: ps[i].x - o.x, y: ps[i].y - o.y }]));
}

const topLeft = (p: Point): Point => ({ x: Math.round(p.x - NODE_W / 2), y: Math.round(p.y - NODE_H / 2) });

/** Posição de todos: o grupo principal no meio e os grupos sem ligação com ele logo abaixo. */
export function layoutMindMap(all: Entity[], rels: Relationship[], fixed?: MindTree | null): Map<Id, Point> {
  const [entities, relationships] = inOrder(all, rels);
  const out = new Map<Id, Point>();
  if (!entities.length) return out;
  const links = linksOf(entities, relationships);
  const { roots, kids } = buildTree(entities.map((e) => e.id), links, fixed);
  const boxes = roots.map((r) => {
    const pos = radial(r, kids, links);
    const xs = [...pos.values()].map((p) => p.x); const ys = [...pos.values()].map((p) => p.y);
    const x0 = Math.min(...xs) - NODE_W / 2; const y0 = Math.min(...ys) - NODE_H / 2;
    return { pos, x0, y0, w: Math.max(...xs) + NODE_W / 2 - x0, h: Math.max(...ys) + NODE_H / 2 - y0 };
  });
  const main = boxes[0];
  main.pos.forEach((p, id) => out.set(id, topLeft(p)));
  const width = Math.max(main.w, 5 * (NODE_W + GAP_X));
  let y = main.y0 + main.h + 120;
  for (let i = 1; i < boxes.length;) {
    const row: typeof boxes = []; let w = 0;
    while (i < boxes.length && (!row.length || w + GAP_X + boxes[i].w <= width)) { w += (row.length ? GAP_X : 0) + boxes[i].w; row.push(boxes[i++]); }
    let x = main.x0 + main.w / 2 - w / 2;
    for (const b of row) { b.pos.forEach((p, id) => out.set(id, topLeft({ x: p.x - b.x0 + x, y: p.y - b.y0 + y }))); x += b.w + GAP_X; }
    y += Math.max(...row.map((b) => b.h)) + GAP_Y * 2;
  }
  return out;
}

/** Lugar para quem ainda não tem posição, sem mexer nos outros: perto de algo ligado a ele. */
export function placeMissing(entities: Entity[], relationships: Relationship[]): Map<Id, Point> {
  const fresh = entities.filter((e) => !e.pos);
  if (!fresh.length) return new Map();
  if (fresh.length === entities.length) return layoutMindMap(entities, relationships);
  const out = new Map<Id, Point>();
  const at = new Map<Id, Point>(entities.filter((e) => e.pos).map((e) => [e.id, e.pos!]));
  const near = new Map<Id, Id[]>();
  const push = (a: Id, b: Id) => { const l = near.get(a); if (l) l.push(b); else near.set(a, [b]); };
  for (const l of linksOf(entities, relationships)) { push(l.a, l.b); push(l.b, l.a); }
  const all = [...at.values()];
  const mid = { x: all.reduce((s, p) => s + p.x, 0) / all.length, y: all.reduce((s, p) => s + p.y, 0) / all.length };
  const free = (p: Point) => [...at.values()].every((q) => Math.abs(p.x - q.x) >= NODE_W + GAP_X / 2 || Math.abs(p.y - q.y) >= NODE_H + GAP_Y / 2);
  const settle = (id: Id, p: Point) => { const r = { x: Math.round(p.x), y: Math.round(p.y) }; at.set(id, r); out.set(id, r); };
  let todo = fresh.map((e) => e.id);
  while (todo.length) {
    const linked = todo.filter((id) => near.get(id)?.some((n) => at.has(n)));
    if (!linked.length) break;
    for (const id of linked) {
      const a = at.get(near.get(id)!.find((n) => at.has(n))!)!;
      const out0 = Math.atan2(a.y - mid.y, a.x - mid.x); // para fora do mapa
      let spot: Point | null = null;
      for (let r = 1; !spot && r < 60; r += 0.5) for (let k = 0; k < 16 && !spot; k++) {
        const ang = out0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
        const p = { x: a.x + Math.cos(ang) * 290 * r, y: a.y + Math.sin(ang) * 150 * r };
        if (free(p)) spot = p;
      }
      settle(id, spot ?? { x: a.x, y: a.y + 150 }); // sem lugar livre por perto: melhor sobrepor do que procurar para sempre
    }
    todo = todo.filter((id) => !at.has(id));
  }
  // o que não se liga a nada já posicionado vai junto, abaixo
  const rest = entities.filter((e) => !at.has(e.id));
  if (rest.length) {
    const xs = [...at.values()].map((p) => p.x); const ys = [...at.values()].map((p) => p.y);
    const block = layoutMindMap(rest, relationships);
    const bx = Math.min(...[...block.values()].map((p) => p.x)); const by = Math.min(...[...block.values()].map((p) => p.y));
    const x0 = Math.min(...xs); const y0 = Math.max(...ys) + NODE_H + 100;
    block.forEach((p, id) => settle(id, { x: p.x - bx + x0, y: p.y - by + y0 }));
  }
  return out;
}

/** Posições em "planilha": cada tipo empilhado na própria coluna. Era o arranjo automático antigo
 *  e é o que uma IA costuma copiar; não é um mapa que alguém tenha desenhado. */
export function isColumnTable(entities: Entity[]): boolean {
  const cols = new Map<string, Set<number>>();
  const owner = new Map<number, Set<string>>();
  let n = 0;
  for (const e of entities) {
    if (!e.pos) continue;
    n++;
    const x = Math.round(e.pos.x / 10);
    if (!cols.has(e.kind)) cols.set(e.kind, new Set());
    cols.get(e.kind)!.add(x);
    if (!owner.has(x)) owner.set(x, new Set());
    owner.get(x)!.add(e.kind);
  }
  return n >= 8 && cols.size >= 3 && n >= cols.size * 2 && [...cols.values()].every((s) => s.size === 1) && [...owner.values()].every((s) => s.size === 1);
}

/** A árvore de uma campanha pronta, para o arquivo exportado: mostra o mapa mental como mapa mental. */
export function describeMindMap(all: Entity[], rels: Relationship[], typeLabel: (id: Id | null) => string | undefined): MindTree {
  const [entities, relationships] = inOrder(all, rels);
  const byId = new Map(entities.map((e) => [e.id, e]));
  const { roots, kids, via } = buildTree(entities.map((e) => e.id), linksOf(entities, relationships, typeLabel).filter((l) => l.line));
  // a leitura do arquivo também para nesse nível; quem fica mais fundo segue em entities e nas ligações
  const node = (id: Id, depth = 0): MindTreeNode => {
    const l = via.get(id);
    return { id, nome: byId.get(id)!.name, ligacao: l ? `${l.b === id ? '→' : '←'} ${l.label}` : '', filhos: depth < MAX_DEPTH ? kids.get(id)!.map((k) => node(k, depth + 1)) : [] };
  };
  const [first, ...others] = roots.map((r) => node(r));
  return { posicoes: 'manter', centro: first?.id ?? null, ramos: first?.filhos ?? [], soltos: others };
}

/** O elemento com mais ligações: por onde começar quando o mapa inteiro não cabe legível. */
export function startPoint(entities: Entity[], relationships: Relationship[]): Id | undefined {
  const n = new Map<Id, number>(entities.map((e) => [e.id, 0]));
  for (const l of linksOf(entities, relationships)) if (l.line) for (const id of [l.a, l.b]) n.set(id, n.get(id)! + 1);
  let best: Id | undefined; for (const [id, c] of n) if (best === undefined || c > n.get(best)!) best = id;
  return best;
}

export const pairKey = (a: Id, b: Id) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** As ligações que formam os ramos do desenho: as mais curtas que mantêm tudo conectado. As outras
 *  cruzam o mapa e podem ficar mais claras. Olha as posições, então vale também para mapa feito à mão. */
export function branchPairs(entities: Entity[], relationships: Relationship[]): Set<string> {
  const at = new Map(entities.map((e) => [e.id, e.pos]));
  const len = (l: Link) => { const a = at.get(l.a); const b = at.get(l.b); return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity; };
  const group = new Map<Id, Id>(entities.map((e) => [e.id, e.id]));
  const top = (id: Id): Id => { let r = id; while (group.get(r) !== r) r = group.get(r)!; for (let k = id; k !== r;) { const n = group.get(k)!; group.set(k, r); k = n; } return r; };
  const out = new Set<string>();
  for (const { l } of linksOf(entities, relationships).filter((l) => l.line).map((l) => ({ l, d: len(l) })).sort((x, y) => x.d - y.d)) {
    const a = top(l.a); const b = top(l.b);
    if (a !== b) { group.set(a, b); out.add(pairKey(l.a, l.b)); }
  }
  return out;
}
