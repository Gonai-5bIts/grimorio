import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { db } from './db';
import {
  createCampaign, createEntity, createRelationship, createSession, deleteEntity, updateEntity, updateSession,
} from './repo';
import { exportCampaign, importFile, createBackup, restoreBackup } from './io';

describe('dados', () => {
  it('cria, relaciona, exclui com limpeza e faz ida-e-volta de exportação', async () => {
    const c = await createCampaign('Teste');
    const city = await createEntity(c.id, 'location', { name: 'Cidade' });
    const inn = await createEntity(c.id, 'location', { name: 'Taverna', parentId: city.id });
    const ana = await createEntity(c.id, 'character', { name: 'Ana', fields: { locationId: inn.id } });
    const bob = await createEntity(c.id, 'character', { name: 'Bob' });
    const note = await createEntity(c.id, 'note', { name: 'Segredo da Ana', content: 'texto' });
    await createRelationship(c.id, ana.id, bob.id, c.relationTypes[0].id);
    await createRelationship(c.id, note.id, ana.id, null, 'sobre');
    const s = await createSession(c.id);
    await updateSession(s.id, { linkedIds: [ana.id, inn.id] });

    await expect(updateEntity(city.id, { parentId: inn.id })).rejects.toThrow();

    const exp = await exportCampaign(c.id);
    expect(exp.entities).toHaveLength(5);

    // importação gera cópia com ids novos e referências remapeadas
    const { ids: [newId] } = await importFile(JSON.stringify(exp));
    const imported = await db.entities.where('campaignId').equals(newId).toArray();
    const ana2 = imported.find((e) => e.name === 'Ana')!;
    const inn2 = imported.find((e) => e.name === 'Taverna')!;
    const city2 = imported.find((e) => e.name === 'Cidade')!;
    expect(ana2.id).not.toBe(ana.id);
    expect(ana2.fields.locationId).toBe(inn2.id);
    expect(inn2.parentId).toBe(city2.id);
    expect(await db.relationships.where('campaignId').equals(newId).count()).toBe(2);
    const s2 = await db.sessions.where('campaignId').equals(newId).first();
    expect(s2!.linkedIds).toContain(ana2.id);

    // exclusão limpa referências
    await deleteEntity(inn.id);
    expect((await db.entities.get(ana.id))!.fields.locationId).toBe('');
    expect((await db.sessions.get(s.id))!.linkedIds).toEqual([ana.id]);
    await deleteEntity(ana.id);
    expect(await db.relationships.where('campaignId').equals(c.id).count()).toBe(0);

    // backup e restauração como cópia
    await createBackup(c.id, 'Manual');
    const b = await db.backups.where('campaignId').equals(c.id).first();
    const restored = await restoreBackup(b!.id);
    expect(await db.entities.where('campaignId').equals(restored).count()).toBe(3);

    await expect(importFile('{"x":1}')).rejects.toThrow();
    await expect(importFile('não é json')).rejects.toThrow();
  });
});
