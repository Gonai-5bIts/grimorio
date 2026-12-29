import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { coverOf } from '../lib/home';
import { db } from './db';
import { createBackup, exportReadable, importFile, restoreBackup } from './io';
import { createCampaign, createMap, deleteCampaign, setCover } from './repo';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const again = async (x: unknown) => { const { ids, report } = await importFile(JSON.stringify(x)); return { c: (await db.campaigns.get(ids[0]))!, notes: report.notes }; };

describe('capa da campanha', () => {
  it('imagem própria vai e volta no arquivo e no backup, sem ficar dentro do registro', async () => {
    const c = await createCampaign('Capa'); await setCover(c.id, { kind: 'image', x: 0.2, y: 0.8, at: 1 }, PNG);
    const { c: n, notes } = await again(await exportReadable(c.id));
    expect(notes).toEqual([]);
    expect(n.cover).toMatchObject({ kind: 'image', x: 0.2, y: 0.8 });
    expect('coverImage' in n).toBe(false);
    expect((await db.images.get(n.id))?.data).toBe(PNG);
    await createBackup(c.id, 'Manual');
    const r = await restoreBackup((await db.backups.where('campaignId').equals(c.id).first())!.id);
    expect((await db.images.get(r))?.data).toBe(PNG);
    await deleteCampaign(n.id); expect(await db.images.get(n.id)).toBeUndefined();
  });
  it('mapa escolhido continua apontando para o mapa certo depois de importar', async () => {
    const c = await createCampaign('Mapa'); await createMap(c.id, { name: 'A', image: PNG }); const b = await createMap(c.id, { name: 'B', image: PNG });
    await setCover(c.id, { kind: 'map', mapId: b.id });
    const { c: n } = await again(await exportReadable(c.id));
    expect((await db.maps.get(n.cover!.mapId!))?.name).toBe('B');
  });
  it('trocar de tipo apaga a imagem antiga, e imagem vazia não é aceita', async () => {
    const c = await createCampaign('Troca'); await setCover(c.id, { kind: 'image' }, PNG);
    await expect(setCover(c.id, { kind: 'image' })).rejects.toThrow();
    expect((await db.images.get(c.id))?.data).toBe(PNG);
    await setCover(c.id, { kind: 'stars' }); expect(await db.images.get(c.id)).toBeUndefined();
    await setCover(c.id, null); expect((await db.campaigns.get(c.id))!.cover).toBeNull();
  });
  it('arquivo estranho cai na automática', async () => {
    const base = await exportReadable((await createCampaign('X')).id);
    for (const bad of [{ cover: 'oi' }, { cover: { kind: 'map', mapId: 'nada' } }, { cover: { kind: 'image' }, coverImage: 'https://fora.com/a.png' }, { cover: { kind: 'image' }, coverImage: 'data:image/svg+xml;base64,AAAA' }]) {
      const { c } = await again({ ...base, campaign: { ...base.campaign, ...bad } });
      expect(c.cover ?? null).toBeNull(); expect(await db.images.get(c.id)).toBeUndefined();
    }
    const { c } = await again({ ...base, campaign: { ...base.campaign, cover: { kind: 'stars', x: 99, y: 'z' } } });
    expect(c.cover).toMatchObject({ kind: 'stars', x: 1, y: 0.5 });
  });
  it('mapa excluído volta para a automática', () => {
    const m = [{ id: 'a', updatedAt: 1 }];
    expect(coverOf('c', { kind: 'map', mapId: 'sumiu' }, m)?.id).toBe('a');
    expect(coverOf('c', { kind: 'stars' }, m)).toBeUndefined();
    expect(coverOf('c', null, [])).toBeUndefined();
  });
});

it('backup automático de campanha excluída em outra aba não vira alarme; o pedido pela pessoa avisa', async () => {
  const c = await createCampaign('Some'); await deleteCampaign(c.id);
  await expect(createBackup(c.id)).resolves.toBeUndefined();
  expect(await db.backups.where('campaignId').equals(c.id).count()).toBe(0);
  await expect(createBackup(c.id, 'Manual')).rejects.toThrow();
});
