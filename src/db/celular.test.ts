import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { db } from './db';
import { createCampaign, createEntity, createRelationship, createSession, deleteCampaign, deleteEntity, deleteRelationship, deleteSession, setCover, updateEntity, updateSession } from './repo';
import { encode } from '../lib/image';
import { installHistory, undo, undoable } from '../lib/history';
import { searchAll } from '../lib/search';

installHistory();
afterEach(() => vi.unstubAllGlobals());
const ent = async (id: string) => (await db.entities.get(id))!;

it('desfazer uma remoção devolve só ela, mesmo com edições depois', async () => {
  const c = await createCampaign('C');
  const a = await createEntity(c.id, 'character', { name: 'Ana', tags: ['x', 'y', 'z'], image: 'data:image/webp;base64,AA==' });
  const back = await undoable(c.id, () => updateEntity(a.id, (e) => ({ tags: e.tags.filter((t) => t !== 'y') })));
  await updateEntity(a.id, (e) => ({ summary: 'nova', tags: [...e.tags, 'w'] }));
  const photo = await undoable(c.id, () => updateEntity(a.id, { image: '' }));
  expect((await db.images.get(a.id))).toBeUndefined();
  expect(await back!()).toBe('done');
  expect((await ent(a.id)).tags).toEqual(['x', 'y', 'z', 'w']);
  expect((await ent(a.id)).summary).toBe('nova');
  expect(await photo!()).toBe('done');
  expect((await db.images.get(a.id))!.data).toContain('webp');
  expect(await back!()).toBe('before'); // segundo toque não faz nada
});

it('segredo, conexão e item do roteiro também voltam; o que foi desfeito pelas setas não volta em dobro', async () => {
  const c = await createCampaign('C');
  const a = await createEntity(c.id, 'character', { name: 'Ana', secrets: [{ id: '1', text: 's1', clueIds: [], revealed: false, revealedIn: null }, { id: '2', text: 's2', clueIds: [], revealed: false, revealedIn: null }] });
  const b = await createEntity(c.id, 'location', { name: 'Forte' });
  const r = await createRelationship(c.id, a.id, b.id, null, 'mora em');
  const s = await createSession(c.id);
  await updateSession(s.id, { items: ['um', 'dois'].map((text) => ({ id: text, kind: 'event' as const, text, status: 'planned' as const })) });
  const secret = await undoable(c.id, () => updateEntity(a.id, (e) => ({ secrets: e.secrets!.filter((x) => x.id !== '1') })));
  const rel = await undoable(c.id, () => deleteRelationship(r!.id));
  const item = await undoable(c.id, () => updateSession(s.id, (x) => ({ items: x.items.filter((i) => i.id !== 'um') })));
  await secret!(); await rel!();
  expect((await ent(a.id)).secrets!.map((x) => x.text)).toEqual(['s1', 's2']);
  expect(await db.relationships.get(r!.id)).toBeTruthy();
  await undo(c.id);
  expect(await item!()).toBe('before');
  expect((await db.sessions.get(s.id))!.items.map((i) => i.text)).toEqual(['um', 'dois']);
  expect(await undoable(c.id, async () => {})).toBeNull();
});

it('a busca acha pelo segredo sem mostrar o texto; prefere o trecho comum; revelado aparece', async () => {
  const c = await createCampaign('C');
  const sec = (text: string, revealed: boolean) => [{ id: text, text, clueIds: [], revealed, revealedIn: null }];
  await createEntity(c.id, 'character', { name: 'A', secret: 'é um dragão disfarçado' });
  await createEntity(c.id, 'character', { name: 'B', secrets: sec('teme o dragão', false), summary: 'caçou um dragão' });
  await createEntity(c.id, 'character', { name: 'C', secrets: sec('vendeu o dragão', true) });
  await createEntity(c.id, 'character', { name: 'D', customFields: [{ id: 'f', label: 'Pai', value: 'dragão velho', secret: true }] });
  const hits = Object.fromEntries(searchAll('dragao', await db.entities.where('campaignId').equals(c.id).toArray(), []).map((h) => [h.entity!.name, h]));
  expect(Object.keys(hits).sort()).toEqual(['A', 'B', 'C', 'D']);
  for (const n of ['A', 'D']) expect(hits[n]).toMatchObject({ secret: true, snippet: '' });
  expect(hits.B).toMatchObject({ secret: false }); expect(hits.B.snippet).toContain('caçou');
  expect(hits.C.snippet).toContain('vendeu');
});

it('navegador que não grava WebP: foto vira JPEG, imagem transparente fica PNG', () => {
  const canvas = (alpha: number) => ({ width: 100, height: 50, toDataURL: (t: string) => (t === 'image/jpeg' ? 'data:image/jpeg;base64,J' : 'data:image/png;base64,P'), getContext: () => ({ drawImage() {}, getImageData: () => ({ data: [0, 0, 0, 255, 0, 0, 0, alpha] }) }) });
  let alpha = 255; vi.stubGlobal('document', { createElement: () => canvas(alpha) });
  expect(encode(canvas(255) as any, 0.8)).toBe('data:image/jpeg;base64,J');
  alpha = 10; expect(encode(canvas(10) as any, 0.8)).toBe('data:image/png;base64,P');
  expect(encode({ ...canvas(0), toDataURL: () => 'data:image/webp;base64,W' } as any, 0.8)).toBe('data:image/webp;base64,W');
});

it('excluir a sessão ou a campanha leva os rascunhos do Modo mesa junto', async () => {
  const ls: Record<string, any> = {}; Object.defineProperty(ls, 'removeItem', { value: (k: string) => { delete ls[k]; } });
  vi.stubGlobal('localStorage', ls);
  const c = await createCampaign('C'); const [s, t] = [await createSession(c.id), await createSession(c.id)];
  for (const x of [s, t]) ls[`grimorio:rascunho:${x.id}:registro`] = 'texto';
  ls.outra = '1';
  await deleteSession(s.id); expect(Object.keys(ls)).toEqual([`grimorio:rascunho:${t.id}:registro`, 'outra']);
  await deleteCampaign(c.id); expect(Object.keys(ls)).toEqual(['outra']);
});

it('desfazer depois que o dono foi excluído não deixa nada solto; pelas setas, a exclusão em cascata volta inteira', async () => {
  const c = await createCampaign('C'); const px = 'data:image/webp;base64,AA==';
  const a = await createEntity(c.id, 'character', { name: 'Ana', image: px }); const b = await createEntity(c.id, 'location', { name: 'Forte' });
  const r = await createRelationship(c.id, a.id, b.id, null, 'x');
  const rel = await undoable(c.id, () => deleteRelationship(r!.id)); const pic = await undoable(c.id, () => updateEntity(a.id, { image: '' }));
  await undoable(c.id, () => deleteEntity(a.id));
  expect(await rel!()).toBe('gone'); expect(await db.relationships.get(r!.id)).toBeUndefined();
  expect(await db.images.get(a.id)).toBeUndefined();
  await undo(c.id); expect((await ent(a.id)).name).toBe('Ana'); // a ficha voltou: agora há dono
  expect(await pic!()).toBe('done'); expect((await db.images.get(a.id))!.data).toBe(px);
  const r2 = await createRelationship(c.id, a.id, b.id, null, 'y'); await undoable(c.id, () => deleteEntity(a.id));
  await undo(c.id); expect(await db.relationships.get(r2!.id)).toBeTruthy(); expect(await db.images.get(a.id)).toBeTruthy();
  await setCover(c.id, { kind: 'image' }, px); const cover = await undoable(c.id, () => setCover(c.id, null));
  expect(await cover!()).toBe('done'); expect(await db.images.get(c.id)).toBeTruthy();
  const last = await undoable(c.id, () => updateEntity(a.id, { image: '' })); await deleteCampaign(c.id);
  expect(await last!()).toBe('gone'); expect(await db.images.where('campaignId').equals(c.id).count()).toBe(0);
});
