import { describe, expect, it } from 'vitest';
import type { EntityKind } from '../db/types';
import { buildSky, drawOrder, seed } from './stars';

const dot = (id: string, o: Partial<{ kind: EntityKind; fields: Record<string, string>; parentId: string | null; favorite: boolean }> = {}) =>
  ({ id, name: id, kind: 'character' as EntityKind, fields: {}, parentId: null, favorite: false, ...o });
const inside = (v: number) => Number.isFinite(v) && v >= -1e-9 && v <= 1 + 1e-9;

describe('constelação da campanha', () => {
  it('aguenta campanha vazia, com um ponto e com pontos soltos', () => {
    expect(buildSky([], [])).toEqual({ stars: [], links: [] });
    expect(buildSky([dot('a')], []).stars[0]).toMatchObject({ x: 0.5, y: 0.5 });
    const s = buildSky([dot('a'), dot('b')], []);
    expect(s.links).toEqual([]);
    expect(s.stars.every((x) => inside(x.x) && inside(x.y))).toBe(true);
    expect(Math.hypot(s.stars[0].x - s.stars[1].x, s.stars[0].y - s.stars[1].y)).toBeGreaterThan(0.2);
  });
  it('junta relacionamento, referência e hierarquia sem repetir par', () => {
    const s = buildSky(
      [dot('ana', { fields: { locationId: 'vila' } }), dot('vila', { kind: 'location', parentId: 'reino' }), dot('reino', { kind: 'location', parentId: 'reino' })],
      [{ sourceId: 'vila', targetId: 'ana' }, { sourceId: 'ana', targetId: 'apagado' }],
    );
    expect(s.links).toHaveLength(2);
  });
  it('é sempre a mesma, e fica com os mais ligados quando passa do limite', () => {
    const dots = Array.from({ length: 300 }, (_, i) => dot(`e${i}`));
    const rels = Array.from({ length: 40 }, (_, i) => ({ sourceId: 'e7', targetId: `e${i + 50}` }));
    const a = buildSky(dots, rels, 60);
    expect(a.stars).toHaveLength(60);
    expect(a.stars[0].id).toBe('e7');
    expect(a.stars.every((x) => inside(x.x) && inside(x.y))).toBe(true);
    expect(buildSky([...dots].reverse(), rels, 60).stars.map((x) => x.id)).toEqual(a.stars.map((x) => x.id));
  });
  it('desenha do centro para fora, com tudo entre 0 e 1', () => {
    const o = drawOrder(buildSky([dot('a'), dot('b'), dot('c'), dot('solto')], [{ sourceId: 'a', targetId: 'b' }, { sourceId: 'a', targetId: 'c' }]));
    expect(o[0]).toBe(0);
    expect(o.every(inside)).toBe(true);
    expect(drawOrder({ stars: [], links: [] })).toEqual([]);
  });
  it('tipo desconhecido num arquivo antigo não derruba', () => {
    expect(buildSky([dot('x', { kind: 'monstro' as EntityKind })], []).stars).toHaveLength(1);
    expect(seed('')).toBeGreaterThanOrEqual(0);
  });
});
