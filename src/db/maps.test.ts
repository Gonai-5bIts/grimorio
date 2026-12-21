import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { db } from './db';
import { createCampaign, createEntity, createMap, deleteCampaign, deleteEntity, deleteMap, updateMap } from './repo';
import { exportCampaign, importCampaign, validateExport } from './io';
import { installHistory, undo, _flushHistory } from '../lib/history';

installHistory();
const IMG = 'data:image/webp;base64,AAAA';
const pin = (o: Record<string, unknown>) => ({ id: 'p' + Math.random(), x: 0.5, y: 0.5, label: '', note: '', entityId: null, mapId: null, color: '#d9a648', ...o });

describe('mapas', () => {
  it('exporta e importa com ids remapeados, imagem e validação', async () => {
    const c = await createCampaign('M');
    const loc = await createEntity(c.id, 'location', { name: 'Vila' });
    const m2 = await createMap(c.id, { name: 'Cidade' });
    const m1 = await createMap(c.id, {
      name: 'Reino', image: IMG, imageW: 100, imageH: 50, locationId: loc.id,
      scale: { units: 5, label: 'km', px: 100 },
      links: [{ id: 'l1', label: 'ok', url: 'https://exemplo.com/mapa' }],
      pins: [pin({ entityId: loc.id, mapId: m2.id })],
    });
    expect((await db.maps.get(m1.id))!.image).toBe('');
    const exp = await exportCampaign(c.id);
    expect(exp.maps!.find((m) => m.id === m1.id)!.image).toBe(IMG);

    const bad = JSON.parse(JSON.stringify(exp));
    const bm = bad.maps.find((m: any) => m.id === m1.id);
    bm.links.push({ id: 'l2', label: 'x', url: 'javascript:alert(1)' });
    bm.pins.push(pin({ x: 7, y: -3, color: 'red', entityId: 'inexistente' }));
    const v = validateExport(bad);
    const vm = v.maps!.find((m) => m.id === m1.id)!;
    expect(vm.links.map((l) => l.url)).toEqual(['https://exemplo.com/mapa']);
    expect(vm.pins[1]).toMatchObject({ x: 1, y: 0, color: '#d9a648' });

    const nid = await importCampaign(bad);
    const maps = await db.maps.where('campaignId').equals(nid).toArray();
    expect(maps).toHaveLength(2);
    const n1 = maps.find((m) => m.name === 'Reino')!;
    const n2 = maps.find((m) => m.name === 'Cidade')!;
    expect(n1.id).not.toBe(m1.id);
    const nloc = (await db.entities.where('campaignId').equals(nid).toArray())[0];
    expect(n1.locationId).toBe(nloc.id);
    expect(n1.pins[0]).toMatchObject({ entityId: nloc.id, mapId: n2.id });
    expect(n1.pins[1].entityId).toBeNull();
    expect((await db.mapImages.get(n1.id))!.data).toBe(IMG);
    expect(n1.image).toBe('');
  });

  it('exclusões limpam referências', async () => {
    const c = await createCampaign('D');
    const e = await createEntity(c.id, 'location', { name: 'Torre' });
    const b = await createMap(c.id, { name: 'B' });
    const a = await createMap(c.id, { name: 'A', image: IMG, locationId: e.id, pins: [pin({ entityId: e.id }), pin({ mapId: b.id })] });
    await deleteEntity(e.id);
    let ra = (await db.maps.get(a.id))!;
    expect(ra.pins[0].entityId).toBeNull();
    expect(ra.locationId).toBeNull();
    await deleteMap(b.id);
    ra = (await db.maps.get(a.id))!;
    expect(ra.pins[1].mapId).toBeNull();
    await deleteCampaign(c.id);
    expect(await db.maps.where('campaignId').equals(c.id).count()).toBe(0);
    expect(await db.mapImages.where('campaignId').equals(c.id).count()).toBe(0);
  });

  it('desfazer restaura o mapa anterior', async () => {
    const c = await createCampaign('U');
    const m = await createMap(c.id, { name: 'Antes' });
    _flushHistory();
    await updateMap(m.id, { name: 'Depois', image: IMG });
    _flushHistory();
    expect((await db.maps.get(m.id))!.name).toBe('Depois');
    expect(await undo(c.id)).toContain('mapa');
    expect((await db.maps.get(m.id))!.name).toBe('Antes');
    expect(await db.mapImages.get(m.id)).toBeUndefined();
  });
});
