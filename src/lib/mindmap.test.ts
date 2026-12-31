import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { db } from '../db/db';
import { blankEntity, createCampaign, createEntity, createRelationship } from '../db/repo';
import { exportReadable, importFile } from '../db/io';
import type { Entity, EntityKind, Relationship } from '../db/types';
import { aiExample, aiGuideText } from './ai-guide';
import { isColumnTable, layoutMindMap, linksOf, NODE_H, NODE_W, placeMissing, startPoint, type Point } from './mindmap';

const KIN: EntityKind[] = ['character', 'location', 'organization', 'event', 'item', 'quest', 'note'];
const rel = (a: string, b: string): Relationship => ({ id: `${a}-${b}`, campaignId: 'c', sourceId: a, targetId: b, typeId: null, label: '', createdAt: 0, updatedAt: 0 });
/** campanha do tamanho da do print: ~95 elementos, muitas ligações (sorteio fixo) */
function big(n = 95) {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const es: Entity[] = Array.from({ length: n }, (_, i) => ({ ...blankEntity('c', KIN[i % 7], { name: `E${i}` }), id: `e${i}` }));
  const rs = es.slice(1, n - 6).flatMap((e, i) => [rel(e.id, `e${Math.floor(rnd() * Math.min(i + 1, 25))}`), ...(rnd() < 0.5 ? [rel(e.id, `e${Math.floor(rnd() * (i + 1))}`)] : [])]);
  return { es, rs };
}
const overlaps = (ps: Point[]) => ps.some((a, i) => ps.some((b, j) => j > i && Math.abs(a.x - b.x) < NODE_W && Math.abs(a.y - b.y) < NODE_H));
const table = (es: Entity[]) => es.map((e, i) => ({ ...e, pos: { x: KIN.indexOf(e.kind) * 268, y: i * 92 } }));

describe('desenho do mapa mental', () => {
  it('campanha grande: sem sobreposição, sem colunas por tipo, ligados ficam mais perto', () => {
    const { es, rs } = big();
    const pos = layoutMindMap(es, rs);
    expect(pos.size).toBe(es.length);
    expect(overlaps([...pos.values()])).toBe(false);
    expect(isColumnTable(es.map((e) => ({ ...e, pos: pos.get(e.id)! })))).toBe(false);
    const dist = (a: string, b: string) => Math.hypot(pos.get(a)!.x - pos.get(b)!.x, pos.get(a)!.y - pos.get(b)!.y);
    const avg = (xs: number[]) => xs.reduce((t, x) => t + x, 0) / xs.length;
    const linked = es.slice(0, 89);
    expect(avg(rs.map((r) => dist(r.sourceId, r.targetId)))).toBeLessThan(0.75 * avg(linked.flatMap((a) => linked.map((b) => dist(a.id, b.id)))));
    // sempre igual, mesmo com outra ordem de leitura do banco
    const again = layoutMindMap([...es].reverse(), [...rs].reverse());
    expect(es.map((e) => again.get(e.id))).toEqual(es.map((e) => pos.get(e.id)));
  });

  it('elemento novo entra perto de quem está ligado a ele, sem mexer nos outros', () => {
    const { es, rs } = big(40);
    const pos = layoutMindMap(es, rs);
    const placed = es.map((e) => ({ ...e, pos: e.id === 'e20' ? null : pos.get(e.id)! }));
    const out = placeMissing(placed, rs);
    expect([...out.keys()]).toEqual(['e20']);
    expect(overlaps([...placed.flatMap((e) => (e.pos ? [e.pos] : [])), out.get('e20')!])).toBe(false);
  });

  it('reconhece a planilha, mas não um mapa desenhado à mão', () => {
    const { es } = big(40);
    expect(isColumnTable(table(es))).toBe(true);
    expect(isColumnTable(table(es).map((e, i) => (i === 3 ? { ...e, pos: { x: 999, y: 5 } } : e)))).toBe(false);
  });
});

describe('arquivo', () => {
  it('o modelo do guia importa e vira mapa mental, com as linhas da árvore', async () => {
    const { ids: [id], redrawn } = await importFile(JSON.stringify(aiExample()));
    expect(redrawn).toBe(1);
    const es = await db.entities.where('campaignId').equals(id).toArray();
    const rs = await db.relationships.where('campaignId').equals(id).toArray();
    const name = new Map(es.map((e) => [e.id, e.name]));
    const lines = rs.map((r) => `${name.get(r.sourceId)} ${r.label} ${name.get(r.targetId)}`);
    expect(lines).toContain('Doran lidera Chama Silente');
    expect(lines).toContain('O Eclipse ameaça Valmora');
    expect(lines.some((l) => l.includes('mora em'))).toBe(false); // já existia pelo campo da ficha
    const at = (n: string) => es.find((e) => e.name === n)!.pos!;
    expect(overlaps(es.map((e) => e.pos!))).toBe(false);
    const d = (a: string, b: string) => Math.hypot(at(a).x - at(b).x, at(a).y - at(b).y);
    expect(d('Doran', 'Chama Silente')).toBeLessThan(d('Doran', 'Miko'));
    expect(aiGuideText()).toContain('"kind"');
  });

  it('exportar e importar: guia no começo, árvore legível, nada muda de lugar nem se duplica', async () => {
    const c = await createCampaign('X');
    const a = await createEntity(c.id, 'character', { name: 'A', pos: { x: 5, y: 7 } });
    const b = await createEntity(c.id, 'location', { name: 'B', pos: { x: 900, y: 40 }, content: '[[S]]' });
    await createEntity(c.id, 'note', { name: 'S', pos: { x: 1, y: 700 } });
    await createRelationship(c.id, a.id, b.id, null, 'vigia');
    const file = await exportReadable(c.id);
    expect(Object.keys(file).slice(3, 5)).toEqual(['guiaParaIA', 'mapaMental']);
    expect(file.mapaMental).toMatchObject({ posicoes: 'manter', centro: a.id, ramos: [{ nome: 'B', ligacao: '→ vigia' }], soltos: [{ nome: 'S' }] });
    const { ids: [id], redrawn } = await importFile(JSON.stringify(file));
    expect(redrawn).toBe(0);
    const es = await db.entities.where('campaignId').equals(id).toArray();
    expect(es.map((e) => [e.name, e.pos!.x, e.pos!.y]).sort()).toEqual([['A', 5, 7], ['B', 900, 40], ['S', 1, 700]]);
    expect(await db.relationships.where('campaignId').equals(id).count()).toBe(1);
  });

  it('árvore estranha não derruba a importação; planilha é redesenhada', async () => {
    const base = aiExample();
    const loop: any = { id: 'culto', ligacao: 'x', filhos: [{ id: 'eclipse', ligacao: 'y', filhos: ['valmora', { id: 'naoexiste', filhos: [{ id: 'miko' }] }, 7] }] };
    const { ids: [id] } = await importFile(JSON.stringify({ ...base, mapaMental: { centro: { id: 'eclipse' }, ramos: [loop, loop], soltos: 'oi', posicoes: 'automaticas' } }));
    expect((await db.entities.where('campaignId').equals(id).toArray()).every((e) => e.pos)).toBe(true);
    const { es, rs } = big(40);
    const r = await importFile(JSON.stringify({ ...base, mapaMental: undefined, entities: table(es), relationships: rs }));
    expect(r.redrawn).toBe(1);
    expect(isColumnTable(await db.entities.where('campaignId').equals(r.ids[0]).toArray())).toBe(false);
  });

  it('mil elementos em tempo aceitável', () => {
    const { es, rs } = big(1000);
    const t = performance.now(); const pos = layoutMindMap(es, rs); const ms = performance.now() - t;
    console.log(`1000 elementos: ${Math.round(ms)} ms; sobreposição: ${overlaps([...pos.values()])}; linhas ${linksOf(es, rs).length}`);
    expect(ms).toBeLessThan(8000);
  });
});

describe('por onde o mapa mental começa no celular', () => {
  const e = (id: string, x: Partial<Entity> = {}): Entity => ({ ...blankEntity('c', 'character'), id, name: id, ...x });
  const r = rel;
  it('no elemento com mais ligações, contando a hierarquia', () => {
    expect(startPoint([e('a'), e('b'), e('c', { parentId: 'b' }), e('d')], [r('a', 'b'), r('b', 'd')])).toBe('b');
  });
  it('sem ligações, no primeiro; vazio, em nenhum; ligação com quem está escondido não conta', () => {
    expect(startPoint([e('a'), e('b')], [])).toBe('a');
    expect(startPoint([], [])).toBeUndefined();
    expect(startPoint([e('a'), e('b'), e('c')], [r('a', 'x'), r('b', 'c')])).toBe('b');
  });
});
