import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import Dexie from 'dexie';
import { db, GrimorioDB } from './db';
import { createCampaign, createEntity, deleteEntity, updateEntity } from './repo';
import { createBackup, exportCampaign, importFile, MAX_BACKUP_CHARS, validateExport } from './io';
import { isQuotaError } from '../lib/save';
import { searchAll } from '../lib/search';

const IMG = 'data:image/webp;base64,AAAA';

describe('robustez', () => {
  it('migra a v1: imagens saem da tabela de elementos', async () => {
    const old = new Dexie('mig');
    old.version(1).stores({
      campaigns: 'id, updatedAt', entities: 'id, campaignId, [campaignId+kind], parentId, updatedAt',
      relationships: 'id, campaignId, sourceId, targetId', sessions: 'id, campaignId, [campaignId+number]', backups: 'id, campaignId, createdAt',
    });
    await old.table('entities').bulkAdd([
      { id: 'a', campaignId: 'c', kind: 'character', image: IMG, updatedAt: 1 },
      { id: 'b', campaignId: 'c', kind: 'character', image: '', updatedAt: 1 },
    ]);
    old.close();
    const neu = new GrimorioDB('mig');
    expect((await neu.entities.get('a'))!.image).toBe('');
    expect((await neu.images.get('a'))!.data).toBe(IMG);
    expect(await neu.images.count()).toBe(1);
    neu.close();
  });

  it('imagem fica à parte, sai na exportação, volta na importação e some ao excluir', async () => {
    const c = await createCampaign('Img');
    const e = await createEntity(c.id, 'character', { name: 'Ana' });
    await updateEntity(e.id, { image: IMG });
    expect((await db.entities.get(e.id))!.image).toBe('');
    expect((await db.images.get(e.id))!.data).toBe(IMG);
    const exp = await exportCampaign(c.id);
    expect(exp.entities[0].image).toBe(IMG);
    const { ids: [nid] } = await importFile(JSON.stringify(exp));
    expect(await db.images.where('campaignId').equals(nid).count()).toBe(1);
    await deleteEntity(e.id);
    expect(await db.images.get(e.id)).toBeUndefined();
  });

  it('importação normaliza tipos errados e recusa link externo de imagem e id repetido', () => {
    const base = { format: 'grimorio-campanha', version: 1, campaign: { name: 'X', relationTypes: [{ id: 't', color: 'red;}' }] }, relationships: [{ id: 'r' }], sessions: [{ items: 'x' }] };
    const v = validateExport({ ...base, entities: [{ id: 'a', kind: 'note', tags: 'oops', fields: [1], image: 'https://exemplo.com/p.png', customFields: null }] });
    const e = v.entities[0];
    expect(e.tags).toEqual([]);
    expect(e.fields).toEqual({});
    expect(e.image).toBe('');
    expect(e.customFields).toEqual([]);
    expect(v.relationships).toHaveLength(0); // sem origem/destino: descartada
    expect(v.sessions[0].items).toEqual([]);
    expect(v.campaign.relationTypes[0].color).toBe('#a8a296');
    expect(() => validateExport({ ...base, entities: [{ id: 'a', kind: 'note' }, { id: 'a', kind: 'note' }] })).toThrow(/mesmo id/);
    // a busca não quebra com o elemento normalizado
    expect(searchAll('x', v.entities, v.sessions)).toBeInstanceOf(Array);
  });

  it('backup não repete sem mudança e respeita o teto de espaço', async () => {
    const c = await createCampaign('Bk');
    await createEntity(c.id, 'note', { name: 'n' });
    await createBackup(c.id);
    await createBackup(c.id);
    expect(await db.backups.where('campaignId').equals(c.id).count()).toBe(1);
    // simula backups antigos enormes: os mais velhos saem, o mais novo fica
    const big = 'x'.repeat(Math.ceil(MAX_BACKUP_CHARS / 2));
    await db.backups.bulkAdd([1, 2, 3].map((i) => ({ id: `old${i}`, campaignId: c.id, createdAt: i, label: 'Automático', data: big })));
    await createEntity(c.id, 'note', { name: 'm' });
    await createBackup(c.id);
    const left = await db.backups.where('campaignId').equals(c.id).toArray();
    expect(left.reduce((s, b) => s + b.data.length, 0)).toBeLessThanOrEqual(MAX_BACKUP_CHARS);
    expect(left.some((b) => b.id === 'old3')).toBe(true);
    expect(left.some((b) => b.id === 'old1')).toBe(false);
  });

  it('reconhece erro de cota', () => {
    expect(isQuotaError({ name: 'QuotaExceededError' })).toBe(true);
    expect(isQuotaError({ name: 'AbortError', inner: { name: 'QuotaExceededError' } })).toBe(true);
    expect(isQuotaError(new Error('outra coisa'))).toBe(false);
  });
});
