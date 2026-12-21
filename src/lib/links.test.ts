import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db } from '../db/db';
import { createCampaign, createEntity, createSession, deleteEntity, deleteSession, renameLinks, updateEntity } from '../db/repo';
import { exportCampaign, importCampaign } from '../db/io';
import { buildMentions, pendingLink, renameInText } from './links';

describe('links [[Nome]]', () => {
  it('acha o nome pendente antes do cursor', () => {
    expect(pendingLink('fala com [[Li', 13)).toEqual({ start: 11, query: 'Li' });
    expect(pendingLink('[[Lira]] e', 10)).toBeNull();
  });
  it('troca só o link certo, sem ligar para acento', () => {
    expect(renameInText('[[ação]] e [[Outro]] e ação', 'Acao', 'Fuga')).toBe('[[Fuga]] e [[Outro]] e ação');
  });
  it('citado em, renomear e excluir', async () => {
    const c = await createCampaign('L');
    const lira = await createEntity(c.id, 'character', { name: 'Lira' });
    const doran = await createEntity(c.id, 'character', { name: 'Doran', content: 'Irmão de [[lira]].' });
    const s = await createSession(c.id, { notes: 'Encontraram [[Lira]]' });
    let ents = await db.entities.where('campaignId').equals(c.id).toArray();
    const m = buildMentions(ents, await db.sessions.where('campaignId').equals(c.id).toArray());
    expect(m.get(lira.id)!.entities.map((e) => e.id)).toEqual([doran.id]);
    expect(m.get(lira.id)!.sessions.map((x) => x.id)).toEqual([s.id]);
    await updateEntity(lira.id, { name: 'Lira Vensk' });
    expect(await renameLinks(lira.id, 'Lira', 'Lira Vensk')).toBe(2);
    expect((await db.entities.get(doran.id))!.content).toBe('Irmão de [[Lira Vensk]].');
    expect((await db.sessions.get(s.id))!.notes).toBe('Encontraram [[Lira Vensk]]');
    // segredo com pista e sessão de revelação
    await updateEntity(lira.id, { secrets: [{ id: 'x', text: 'É irmã', clueIds: [doran.id], revealed: true, revealedIn: s.id }] });
    const exp = await exportCampaign(c.id);
    const nc = await importCampaign(exp);
    ents = await db.entities.where('campaignId').equals(nc).toArray();
    const nl = ents.find((e) => e.name === 'Lira Vensk')!; const nd = ents.find((e) => e.name === 'Doran')!;
    const ns = (await db.sessions.where('campaignId').equals(nc).toArray())[0];
    expect(nl.secrets![0].clueIds).toEqual([nd.id]);
    expect(nl.secrets![0].revealedIn).toBe(ns.id);
    await deleteEntity(doran.id);
    await deleteSession(s.id);
    const after = (await db.entities.get(lira.id))!.secrets![0];
    expect(after.clueIds).toEqual([]);
    expect(after).toMatchObject({ revealed: true, revealedIn: null });
  });
});
