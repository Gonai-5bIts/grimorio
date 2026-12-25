import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db } from './db';
import { createCampaign, createMap, deleteMap, updateMap } from './repo';
import { exportReadable, importFile, validateExport } from './io';
import { treeOf, MAX_DEPTH, type Branch } from '../lib/tree';
import { linkNames, renameInText } from '../lib/links';
import type { Entity } from './types';

// Arquivos maliciosos ou corrompidos: nada pode travar o app nem entrar pela metade.
const ent = (id: string, o: Record<string, unknown> = {}) => ({ id, kind: 'location', name: id, ...o });
const file = (o: Record<string, unknown> = {}) => ({ format: 'grimorio-campanha', version: 1, campaign: { name: 'Ataque' }, entities: [], relationships: [], sessions: [], ...o });
const count = async () => [await db.campaigns.count(), await db.entities.count(), await db.maps.count()];

describe('importação hostil', () => {
  it('versão absurda é recusada na hora, sem gravar nada', async () => {
    const before = await count();
    for (const version of [-1e308, -1, 0, 0.5, NaN]) expect(() => validateExport(file({ version })), String(version)).toThrow(/versão/);
    await expect(importFile(JSON.stringify(file({ version: -1e308 })))).rejects.toThrow(/versão/);
    expect(await count()).toEqual(before);
  });

  it('posição absurda não trava e ganha um lugar razoável', async () => {
    const { ids } = await importFile(JSON.stringify(file({
      entities: [ent('a', { pos: { x: 1e300, y: 1e300 } }), ent('b', { parentId: 'a' }), ent('c', { pos: { x: 10, y: 20 } }), ent('d', { pos: { x: 'x', y: null } })],
    })));
    const es = await db.entities.where('campaignId').equals(ids[0]).toArray();
    expect(es).toHaveLength(4);
    for (const e of es) expect(Math.abs(e.pos!.x) + Math.abs(e.pos!.y), e.name).toBeLessThan(1e5);
    expect(es.find((e) => e.name === 'c')!.pos).toEqual({ x: 10, y: 20 });
  });

  it('medida de mapa absurda cai no tamanho da própria imagem', () => {
    const size = (imageW: unknown, imageH: unknown) => { const m = validateExport(file({ maps: [{ name: 'M', imageW, imageH }] })).maps![0]; return [m.imageW, m.imageH]; };
    expect(size(1600, 1066)).toEqual([1600, 1066]);
    for (const bad of [1e300, -5, 1e-300, 'x', null]) expect(size(bad, 500), String(bad)).toEqual([0, 0]);
  });

  it('partes aninhadas demais dão um aviso que se entende', async () => {
    const deep = (n: number) => '['.repeat(n) + ']'.repeat(n);
    const text = JSON.stringify(file({ entities: 'AQUI' })).replace('"AQUI"', deep(100_000));
    await expect(importFile(text)).rejects.toThrow(/aninhadas/);
  });

  it('corrente de 4.000 locais importa, aparece na hierarquia e exporta, sem perder ninguém', async () => {
    const n = 4000;
    const entities = Array.from({ length: n }, (_, i) => ent(`e${i}`, { parentId: i ? `e${i - 1}` : null }));
    const { ids } = await importFile(JSON.stringify(file({ entities })));
    const es: Entity[] = await db.entities.where('campaignId').equals(ids[0]).toArray();
    let total = 0; let depth = 0;
    const stack = treeOf(es).map((b): [Branch<Entity>, number] => [b, 1]);
    while (stack.length) { const [b, d] = stack.pop()!; total++; depth = Math.max(depth, d); b.kids.forEach((k) => stack.push([k, d + 1])); }
    expect(total).toBe(n);
    expect(depth).toBeLessThanOrEqual(MAX_DEPTH + 1);
    const again = await importFile(JSON.stringify(await exportReadable(ids[0])));
    expect(again.report.entities).toBe(n);
  }, 40_000);
});

it('milhares de "[[" sem fechar não travam a leitura dos links', () => {
  const t = performance.now();
  for (const text of ['['.repeat(200_000), '[[a '.repeat(50_000), `${'[['.repeat(50_000)}Vila]]`]) { linkNames(text); renameInText(text, 'Vila', 'Porto'); }
  expect(performance.now() - t).toBeLessThan(1500);
  expect(linkNames('[[[Vila]] e [[Porto Velho]]')).toEqual(['vila', 'porto velho']);
});

it('mudar um mapa que já foi excluído avisa, em vez de dizer que deu certo', async () => {
  const c = await createCampaign('X');
  const m = await createMap(c.id, {});
  await deleteMap(m.id);
  await expect(updateMap(m.id, { image: 'data:image/png;base64,AAAA' })).rejects.toThrow(/não existe mais/);
  expect(await db.mapImages.get(m.id)).toBeUndefined();
});
