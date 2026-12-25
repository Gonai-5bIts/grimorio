import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db } from './db';
import { createCampaign, createEntity, createMap, renameLinks, updateCampaign, updateEntity, updateMap } from './repo';
import { createBackup, exportReadable, importFile, restoreBackup, validateExport } from './io';
import { installHistory, undo, _flushHistory } from '../lib/history';
import { cleanLook, cleanStyles, ICONS, inkFor, nextText, PIN_COLORS, PRESETS } from '../lib/pins';
import type { MapPin, PinLook } from './types';

installHistory();
const pin = (id: string, look?: PinLook, o: Partial<MapPin> = {}): MapPin => ({ id, x: 0.5, y: 0.5, label: id, note: '', entityId: null, mapId: null, color: '#123456', ...(look ? { look } : {}), ...o });
const FULL: PinLook = { shape: 'escudo', icon: 'castelo', text: '12', photo: true, size: 'g' };

describe('aparência do marcador', () => {
  it('sobrevive a exportar, importar e restaurar backup, com os modelos salvos; o antigo continua sem aparência', async () => {
    const c = await createCampaign('A');
    await updateCampaign(c.id, { pinStyles: [{ id: 's', name: 'Covil', color: '#aa0000', look: { shape: 'losango', icon: 'caveira' } }] });
    await createMap(c.id, { name: 'Reino', pins: [pin('novo', FULL), pin('antigo')] });
    const look = async (cid: string) => (await db.maps.where('campaignId').equals(cid).first())!.pins.map((p) => [p.label, p.color, p.look]);
    const want = [['novo', '#123456', FULL], ['antigo', '#123456', undefined]];
    const { ids: [imported], report } = await importFile(JSON.stringify(await exportReadable(c.id)));
    expect(report.notes).toEqual([]);
    await createBackup(c.id, 'Manual');
    const restored = (await restoreBackup((await db.backups.where('campaignId').equals(c.id).first())!.id))!;
    for (const id of [imported, restored]) {
      expect(await look(id)).toEqual(want);
      expect((await db.campaigns.get(id))!.pinStyles).toEqual([{ id: 's', name: 'Covil', color: '#aa0000', look: { shape: 'losango', icon: 'caveira' } }]);
    }
  });

  it('valor desconhecido ou malicioso cai no padrão, sem quebrar', () => {
    expect(cleanLook({ shape: 'estrela', icon: 'constructor', text: '  ', size: 'x', photo: 'sim', extra: 1 })).toBeUndefined();
    expect(cleanLook({ shape: 'bandeira', icon: '__proto__', text: 'ABCDE' })).toEqual({ shape: 'bandeira', text: 'ABC' });
    for (const v of [null, 'x', 3, []]) expect(cleanLook(v)).toBeUndefined();
    expect(cleanStyles([{ id: 'a', name: 'X', color: 'red' }, { id: 'a', name: '', color: '#ffffff' }, null, 7, { id: 'a', name: 'ok', color: '#ffffff', look: 1 }, { id: 'a', name: 'dois', color: '#000000' }], () => 'novo'))
      .toEqual([{ id: 'a', name: 'ok', color: '#ffffff', look: {} }, { id: 'novo', name: 'dois', color: '#000000', look: {} }]);
    const base = { format: 'grimorio-campanha', version: 1, campaign: { name: 'X', pinStyles: 'oops' }, entities: [], relationships: [], sessions: [], maps: [{ pins: [{ look: { shape: '<img>' } }] }] };
    const v = validateExport(base);
    expect(v.campaign.pinStyles).toBeUndefined();
    expect(v.maps![0].pins[0].look).toBeUndefined();
  });

  it('desfazer devolve a aparência anterior sem mexer no resto', async () => {
    const c = await createCampaign('U');
    const m = await createMap(c.id, { pins: [pin('a', { shape: 'circulo' }), pin('b')] });
    _flushHistory();
    await updateMap(m.id, (x) => ({ pins: x.pins.map((p) => (p.id === 'a' ? { ...p, look: FULL } : p)) }));
    await undo(c.id);
    expect((await db.maps.get(m.id))!.pins.map((p) => p.look)).toEqual([{ shape: 'circulo' }, undefined]);
  });

  it('a tinta contrasta com a cor escolhida', () => {
    const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const x = parseInt(h.slice(i, i + 2), 16) / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    for (const { hex } of PIN_COLORS) expect(ratio(hex, inkFor(hex)), hex).toBeGreaterThanOrEqual(4.5);
    // cor livre: no pior cinza possível nenhuma das duas tintas chega a 4,5; ícone precisa de 3
    for (const hex of ['#000000', '#ffffff', '#777777', '#ff0000', '#808080']) expect(ratio(hex, inkFor(hex)), hex).toBeGreaterThanOrEqual(4.2);
  });

  it('modelos prontos usam ícones que existem; a série continua ao duplicar', () => {
    for (const p of PRESETS) expect(p.look.icon! in ICONS, p.name).toBe(true);
    expect(Object.keys(ICONS).length).toBeGreaterThanOrEqual(40);
    expect(['3', '9', 'A', 'z', 'B2', '999'].map(nextText)).toEqual(['4', '10', 'B', 'z', 'B2', '999']);
  });
});

it('renomear um elemento atualiza os [[links]] da descrição do mapa e das notas dos marcadores', async () => {
  const c = await createCampaign('L');
  const v = await createEntity(c.id, 'location', { name: 'Vila' });
  const m = await createMap(c.id, { description: 'Perto de [[Vila]]', pins: [pin('a', undefined, { note: 'ver [[vila]]' })] });
  await updateEntity(v.id, { name: 'Porto' });
  expect(await renameLinks(v.id, 'Vila', 'Porto')).toBe(1);
  const now = (await db.maps.get(m.id))!;
  expect([now.description, now.pins[0].note]).toEqual(['Perto de [[Porto]]', 'ver [[Porto]]']);
});
