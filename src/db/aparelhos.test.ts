import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { installHistory, undo, _flushHistory } from '../lib/history';
import { db } from './db';
import { commitImport, createBackup, exportCampaign, exportReadable, importFile, readImport, restoreBackup, swapBack, validateExport } from './io';
import { coreOf, layoutOf } from './lineage';
import { createCampaign, createEntity, createMap, createRelationship, createSession, deleteCampaign, updateCampaign, updateEntity, updateSession } from './repo';
import { createSample } from './sample';

beforeAll(installHistory);
const file = async (id: string) => JSON.stringify(await exportReadable(id));
const print = async (id: string) => coreOf(validateExport(await exportCampaign(id)));
const names = async (id: string) => (await db.entities.where('campaignId').equals(id).toArray()).map((e) => e.name).sort().join();
/** O outro aparelho é outra campanha no mesmo banco: `rel` olha só para a que interessa. */
const send = async (from: string) => (await importFile(await file(from))).ids[0];
const rel = async (text: string, here: string) => (await readImport(text)).items[0].twins.find((t) => t.id === here)?.relation;
const start = async (name: string) => {
  const c = await createCampaign(name); const a = await createEntity(c.id, 'character', { name: 'Ana' }); const l = await createEntity(c.id, 'location', { name: 'Porto' });
  await updateEntity(a.id, { fields: { locationId: l.id }, secrets: [{ id: 's', text: 'x', clueIds: [l.id], revealed: false, revealedIn: null }] });
  await createRelationship(c.id, a.id, l.id, c.relationTypes[0].id); const s = await createSession(c.id); await updateSession(s.id, { linkedIds: [a.id, 'sumiu'] });
  const m = await createMap(c.id, { name: 'M', image: 'data:image/png;base64,iVBORw0KGgo=', imageW: 10, imageH: 10, pins: [{ id: 'p', x: 0.5, y: 0.5, label: '', note: '', entityId: a.id, mapId: null, color: '#112233' }] });
  await updateCampaign(c.id, { party: { mapId: m.id, x: 0.2, y: 0.2 }, cover: { kind: 'map', mapId: m.id, x: 0.5, y: 0.5 } });
  return c.id;
};

describe('impressão digital', () => {
  it('é a mesma depois de viajar, com ids novos e referências quebradas pelo caminho', async () => {
    const pc = await start('Viagem'); const cel = await send(pc); const pc2 = await send(cel);
    expect(await print(cel)).toBe(await print(pc)); expect(await print(pc2)).toBe(await print(pc));
  });
  it('vale para a campanha de exemplo inteira', async () => {
    const pc = await createSample(); const cel = await send(pc);
    expect(await print(cel)).toBe(await print(pc)); expect(await rel(await file(pc), cel)).toBe('same');
  });
  it('percebe texto, ligação, marcador, imagem e sessão mudados', async () => {
    const id = await start('Sensível'); const seen = new Set([await print(id)]); const n = async () => { seen.add(await print(id)); return seen.size; };
    const es = await db.entities.where('campaignId').equals(id).toArray(); const ana = es.find((e) => e.name === 'Ana')!;
    await updateEntity(ana.id, { summary: 'oi' }); expect(await n()).toBe(2);
    await updateEntity(ana.id, { fields: {} }); expect(await n()).toBe(3);
    await updateEntity(ana.id, { image: 'data:image/png;base64,AAAA' }); expect(await n()).toBe(4);
    await db.relationships.where('campaignId').equals(id).delete(); expect(await n()).toBe(5);
    await db.maps.where('campaignId').equals(id).modify((m) => { m.pins[0].x = 0.6; }); expect(await n()).toBe(6);
    await db.sessions.where('campaignId').equals(id).modify({ notes: 'z' }); expect(await n()).toBe(7);
    const before = layoutOf(validateExport(await exportCampaign(id))); await updateEntity(ana.id, { pos: { x: 900, y: 1 } });
    expect(await n()).toBe(7); expect(layoutOf(validateExport(await exportCampaign(id)))).not.toEqual(before);
  });
});

describe('levar e trazer', () => {
  it('sabe qual é a continuação, em várias idas e voltas', async () => {
    const pc = await start('Ida e volta'); const v1 = await file(pc); const cel = (await importFile(v1)).ids[0];
    expect(await rel(await file(cel), pc)).toBe('same');
    await createEntity(cel, 'character', { name: 'Bia' }); const v2 = await file(cel); expect(await rel(v2, pc)).toBe('newer');
    await createEntity(cel, 'character', { name: 'Caio' }); const v3 = await file(cel);
    const r = await readImport(v2); await commitImport({ ...r }, [{ how: 'swap', id: pc }]);
    expect(await names(pc)).toBe('Ana,Bia,Porto'); expect(await rel(v3, pc)).toBe('newer'); expect(await rel(v1, pc)).toBe('older');
    await createEntity(pc, 'character', { name: 'Dora' }); expect(await rel(v3, pc)).toBe('both'); expect(await rel(await file(pc), cel)).toBe('both');
  });
  it('reconhece cópias feitas antes desta versão e não confunde campanhas diferentes', async () => {
    const pc = await start('Antiga'); const old = JSON.parse(await file(pc)); delete old.campaign.origin; delete old.campaign.versions; old.campaign.id = crypto.randomUUID();
    await db.campaigns.where('id').equals(pc).modify((c) => { delete c.origin; delete c.versions; });
    expect(await rel(JSON.stringify(old), pc)).toBe('same');
    old.campaign.createdAt += 1; expect(await rel(JSON.stringify(old), pc)).toBeUndefined();
    const ia = { ...old, campaign: { name: 'Antiga', id: 'campanha' } }; expect((await readImport(JSON.stringify(ia))).items[0].twins).toEqual([]);
  });
  it('arquivo editado por uma IA não passa por igual', async () => {
    const pc = await start('IA'); const f = JSON.parse(await file(pc)); f.entities[0].summary = 'novo texto'; expect(await rel(JSON.stringify(f), pc)).toBe('newer');
  });
});

describe('trocar', () => {
  const ready = async (nome: string) => {
    const pc = await start(nome); const cel = await send(pc); await createEntity(cel, 'character', { name: 'Bia' });
    return { pc, r: await readImport(await file(cel)) };
  };
  it('mantém o endereço, guarda backup, não deixa sobra e dá para voltar', async () => {
    const { pc, r } = await ready('Troca'); const before = await print(pc);
    const { ids, swapped } = await commitImport(r, [{ how: 'swap', id: pc }]);
    expect(ids).toEqual([pc]); expect(await names(pc)).toBe('Ana,Bia,Porto');
    const ents = new Set((await db.entities.where('campaignId').equals(pc).toArray()).map((e) => e.id));
    expect((await db.images.where('campaignId').equals(pc).toArray()).every((i) => ents.has(i.id) || i.id === pc)).toBe(true);
    expect(await db.maps.where('campaignId').equals(pc).count()).toBe(1); expect(await db.sessions.where('campaignId').equals(pc).count()).toBe(1);
    await swapBack(pc, swapped[0].backupId); expect(await print(pc)).toBe(before); expect(await names(pc)).toBe('Ana,Porto');
    const copy = await restoreBackup((await db.backups.where('campaignId').equals(pc).last())!.id); expect(await names(copy)).toContain('Ana');
  });
  it('desfazer depois da troca não traz pedaços da versão antiga', async () => {
    const { pc, r } = await ready('Desfazer'); await createEntity(pc, 'character', { name: 'Só aqui' }); _flushHistory();
    await commitImport(r, [{ how: 'swap', id: pc }]); expect(await undo(pc)).toBeNull(); expect(await names(pc)).toBe('Ana,Bia,Porto');
  });
  it('falha no meio da gravação: a campanha fica como estava', async () => {
    const { pc, r } = await ready('Falha'); const before = await print(pc);
    r.items[0].data.sessions.push({ ...r.items[0].data.sessions[0] }); const put = db.sessions.bulkAdd; db.sessions.bulkAdd = (() => Promise.reject(new Error('caiu'))) as never;
    await expect(commitImport(r, [{ how: 'swap', id: pc }])).rejects.toThrow('caiu'); db.sessions.bulkAdd = put;
    expect(await print(pc)).toBe(before);
  });
  it('backup que não coube: nada é trocado', async () => {
    const { pc, r } = await ready('Sem espaço'); const before = await print(pc); const add = db.backups.add; db.backups.add = (() => Promise.reject(new DOMException('cheio', 'QuotaExceededError'))) as never;
    await expect(commitImport(r, [{ how: 'swap', id: pc }])).rejects.toThrow(); db.backups.add = add; expect(await print(pc)).toBe(before);
  });
  it('mudou em outra aba entre o backup e a troca: não troca', async () => {
    const { pc, r } = await ready('Corrida'); const add = db.backups.add.bind(db.backups);
    db.backups.add = (async (b: never) => { const k = await add(b); await createEntity(pc, 'note', { name: 'Da outra aba' }); return k; }) as never;
    await expect(commitImport(r, [{ how: 'swap', id: pc }])).rejects.toThrow('mudou'); db.backups.add = add as never; expect(await names(pc)).toContain('Da outra aba');
  });
  it('excluída antes de confirmar, não trazer, e duas do arquivo na mesma daqui', async () => {
    const { pc, r } = await ready('Bordas'); const n = await db.campaigns.count();
    expect((await commitImport(r, [{ how: 'skip' }])).ids).toEqual([]); expect(await db.campaigns.count()).toBe(n);
    const two = { ...r, items: [r.items[0], r.items[0]] }; const { ids } = await commitImport(two, [{ how: 'swap', id: pc }, { how: 'swap', id: pc }]);
    expect(ids[0]).toBe(pc); expect(ids[1]).not.toBe(pc); expect(await db.campaigns.count()).toBe(n + 1);
    await deleteCampaign(pc); await expect(commitImport(r, [{ how: 'swap', id: pc }])).rejects.toThrow('não existe');
  });
  it('o backup de antes da troca não é expulso pelos automáticos', async () => {
    const { pc, r } = await ready('Fila'); const { swapped } = await commitImport(r, [{ how: 'swap', id: pc }]);
    for (let i = 0; i < 14; i++) { await updateCampaign(pc, { description: String(i) }); await createBackup(pc); }
    expect(await db.backups.get(swapped[0].backupId)).toBeTruthy();
  });
  it('dois backups automáticos ao mesmo tempo gravam um só', async () => {
    const id = await start('Dobro'); await Promise.all([createBackup(id), createBackup(id), createBackup(id)]); expect(await db.backups.where('campaignId').equals(id).count()).toBe(1);
  });
  it('versões adulteradas no arquivo são descartadas', () => {
    const base = { format: 'grimorio-campanha', version: 1, entities: [], relationships: [], sessions: [], campaign: { name: 'x', origin: '<img>', versions: [1, null, '<b>', 'abc', 'x'.repeat(999)] } };
    const c = validateExport(base).campaign; expect(c.origin).toBeUndefined(); expect(c.versions).toEqual(['abc']);
  });
});
