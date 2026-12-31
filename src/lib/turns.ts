import type { Entity, Fighter, Id, Turns } from '../db/types';
import { norm } from './search';

// Ordem de iniciativa, sem regra de sistema: um número por participante e quem age agora.
// A lista guarda a ordem de verdade. O número só escolhe o lugar ao ser digitado; depois, dá para mover à mão.

export const MAX_FIGHTERS = 100;
const MAX_NAME = 120;
const MAX_NUM = 9999;

/** Nome na tela: o da ficha, se ainda existir, mais o número de quem entrou repetido ("Goblin 2"). */
export const baseName = (f: Fighter, e?: Pick<Entity, 'name'>) => e?.name || f.name || 'Sem nome';
export const fighterName = (f: Fighter, e?: Pick<Entity, 'name'>) => `${baseName(f, e)}${f.copy ? ` ${f.copy}` : ''}`;

/** "15", "-2", "12,5". Texto que não é número vira vazio. */
export function readNumber(t: string): number | null {
  const s = t.trim().replace(',', '.').replace(/^[−–]/, '-');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  return Math.max(-MAX_NUM, Math.min(MAX_NUM, Math.round(Number(s) * 100) / 100)) || 0;
}
export const showNumber = (n: number | null) => (n === null ? '' : String(n).replace('.', ','));

export const newTurns = (list: Fighter[] = []): Turns => ({ round: 1, at: null, list });

/** `a` age antes de `b`? Quem não tem número fica depois. */
const before = (a: number | null, b: number | null, low = false) => (a === null ? false : b === null ? true : low ? a < b : a > b);

/** Põe um participante no lugar do número dele. No empate, fica depois de quem já estava. */
export function place(t: Turns, id: Id, init: number | null): Turns {
  const f = t.list.find((x) => x.id === id); if (!f) return t;
  const rest = t.list.filter((x) => x !== f);
  const i = init === null ? -1 : rest.findIndex((x) => before(init, x.init, t.low));
  const { loose: _, ...rested } = f;
  rest.splice(i < 0 ? rest.length : i, 0, { ...rested, init });
  return { ...t, list: rest };
}

/** Muda entre "maior primeiro" e "menor primeiro" e refaz a ordem. */
export function flip(t: Turns): Turns {
  const low = !t.low;
  const list = [...t.list].sort((a, b) => (before(a.init, b.init, low) ? -1 : before(b.init, a.init, low) ? 1 : 0));
  return { ...t, low, list };
}

export function add(t: Turns, f: Pick<Fighter, 'id' | 'name' | 'entityId' | 'init'>): Turns {
  if (t.list.length >= MAX_FIGHTERS) return t;
  const same = t.list.filter((x) => (f.entityId ? x.entityId === f.entityId : false) || norm(x.name) === norm(f.name));
  const copy = same.length ? Math.max(...same.map((x) => x.copy ?? 1)) + 1 : undefined;
  return place({ ...t, list: [...t.list, { ...f, name: f.name.slice(0, MAX_NAME), note: '', ...(copy ? { copy } : {}) }] }, f.id, f.init);
}

/** Passa a vez. Quem está fora é pulado; depois do último, começa outra rodada. */
export function step(t: Turns, dir: 1 | -1 = 1): Turns {
  const n = t.list.length; const i = t.list.findIndex((f) => f.id === t.at);
  if (i < 0) { const first = t.list.find((f) => !f.out); return first && dir > 0 ? { ...t, at: first.id } : t; }
  for (let k = 1; k <= n; k++) {
    const raw = i + dir * k; const j = (raw + n) % n;
    if (t.list[j].out) continue;
    const round = t.round + (raw >= n ? 1 : raw < 0 ? -1 : 0);
    return round < 1 ? t : { ...t, at: t.list[j].id, round };
  }
  return t;
}
/** Há turno anterior para onde voltar? */
export const canGoBack = (t: Turns) => step(t, -1) !== t;

/** Tira alguém. Se era a vez dele, ela passa para o próximo. */
export function remove(t: Turns, id: Id): Turns {
  const next = t.at === id ? step(t) : t;
  return { ...next, at: next.at === id ? null : next.at, list: t.list.filter((f) => f.id !== id) };
}

export function shift(t: Turns, id: Id, dir: 1 | -1): Turns {
  const i = t.list.findIndex((f) => f.id === id); const j = i + dir;
  if (i < 0 || j < 0 || j >= t.list.length) return t;
  const list = [...t.list]; [list[i], list[j]] = [list[j], list[i]];
  return { ...t, list };
}

/** Para jogos que sorteiam de novo a cada rodada: limpa os números e espera o próximo "Começar". */
export const freshNumbers = (t: Turns): Turns => ({ ...t, at: null, round: t.at ? t.round + 1 : t.round, list: t.list.map((f) => ({ ...f, init: null })) });

/** Termina o que uma página fechada no meio da digitação deixou por fazer. */
export const settleLoose = (t: Turns): Turns => t.list.filter((f) => f.loose).reduce((acc, f) => place(acc, f.id, f.init), t);

export const patchFighter = (t: Turns, id: Id, p: Partial<Fighter>): Turns => ({ ...t, list: t.list.map((f) => (f.id === id ? { ...f, ...p } : f)) });

/** Confere o que veio de um arquivo. Sem uma lista de verdade, não há ordem nenhuma. */
export function cleanTurns(v: unknown, uid: () => Id): Turns | undefined {
  const obj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
  if (!obj(v) || !Array.isArray(v.list)) return undefined;
  const text = (x: unknown) => (typeof x === 'string' ? x : '');
  const whole = (x: unknown, max: number) => (typeof x === 'number' && Number.isInteger(x) && x >= 1 && x <= max ? x : undefined);
  const seen = new Set<Id>();
  const list = v.list.filter(obj).slice(0, MAX_FIGHTERS).map((f): Fighter => {
    let id = text(f.id); if (!id || seen.has(id)) id = uid(); seen.add(id);
    const copy = whole(f.copy, 9999);
    return {
      id, name: text(f.name).slice(0, MAX_NAME), entityId: text(f.entityId) || null,
      init: typeof f.init === 'number' && Number.isFinite(f.init) ? readNumber(String(f.init)) : null,
      note: text(f.note).slice(0, 500), ...(f.out === true ? { out: true } : {}), ...(copy ? { copy } : {}),
    };
  });
  return { round: whole(v.round, 99999) ?? 1, at: seen.has(text(v.at)) ? text(v.at) : null, list, ...(v.low === true ? { low: true } : {}) };
}
