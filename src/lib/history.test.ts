import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { db } from '../db/db';
import { createCampaign, createEntity, createRelationship, deleteEntity, updateEntity } from '../db/repo';
import { importCampaign, exportCampaign } from '../db/io';
import { installHistory, undo, redo, _flushHistory } from './history';

installHistory();

describe('desfazer/refazer', () => {
  it('desfaz edição, exclusão em cascata e criação; refaz', async () => {
    const c = await createCampaign('H');
    const a = await createEntity(c.id, 'character', { name: 'Ana' });
    const b = await createEntity(c.id, 'location', { name: 'Forte' });
    await createRelationship(c.id, a.id, b.id, null, 'mora em');
    _flushHistory();

    await updateEntity(a.id, { name: 'Ana Maria' });
    _flushHistory();
    expect(await undo(c.id)).toContain('edição');
    expect((await db.entities.get(a.id))!.name).toBe('Ana');
    await redo(c.id);
    expect((await db.entities.get(a.id))!.name).toBe('Ana Maria');

    // exclusão leva a conexão junto; desfazer traz os dois de volta
    await deleteEntity(b.id);
    _flushHistory();
    expect(await db.relationships.where('campaignId').equals(c.id).count()).toBe(0);
    expect(await undo(c.id)).toContain('exclusão');
    expect((await db.entities.get(b.id))!.name).toBe('Forte');
    expect(await db.relationships.where('campaignId').equals(c.id).count()).toBe(1);

    // nova alteração limpa o refazer
    await updateEntity(a.id, { summary: 'x' });
    _flushHistory();
    expect(await redo(c.id)).toBeNull();
  });

  it('importação não entra no histórico', async () => {
    const c = await createCampaign('Origem');
    await createEntity(c.id, 'character', { name: 'Kael' });
    _flushHistory();
    const id = await importCampaign(await exportCampaign(c.id));
    _flushHistory();
    expect(await undo(id)).toBeNull();
    expect(await db.entities.where('campaignId').equals(id).count()).toBe(1);
  });
});
