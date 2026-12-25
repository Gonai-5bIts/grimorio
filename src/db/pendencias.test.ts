import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { db } from './db';
import { createCampaign, createEntity, createMap, createSession, renameLinks, updateEntity, updateMap } from './repo';
import { exportCampaign, validateExport } from './io';
import { installHistory, undo, _flushHistory } from '../lib/history';
import { debounced, save, saved, settled } from '../lib/save';
import { buildMentions, linkName } from '../lib/links';
import { searchAll } from '../lib/search';
import { treeOf } from '../lib/tree';
import { holdQuestion, plural, relinked } from '../lib/format';
import { shrinkImage } from '../lib/image';

installHistory();
const ents = (c: string) => db.entities.where('campaignId').equals(c).toArray();
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('gravar', () => {
  it('saved só diz que sim quando gravou', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await saved(async () => undefined)).toBe(true);
    expect(await saved(async () => { throw new Error('falhou'); })).toBe(false);
  });

  it('desfazer logo depois de digitar: a digitação pendente não volta sozinha', async () => {
    vi.stubGlobal('window', globalThis);
    const c = await createCampaign('U');
    const e = await createEntity(c.id, 'character', { name: 'Lira', summary: 'antes' });
    _flushHistory();
    debounced(`${e.id}:summary`, () => { void save(() => updateEntity(e.id, { summary: 'digitando' })); }, 60);
    await settled();
    expect((await db.entities.get(e.id))!.summary).toBe('digitando');
    await undo(c.id);
    await new Promise((r) => setTimeout(r, 120));
    expect((await db.entities.get(e.id))!.summary).toBe('antes');
  });

  it('mapa: rótulo e nota gravados ao mesmo tempo ficam os dois', async () => {
    const c = await createCampaign('M');
    const m = await createMap(c.id, { pins: [{ id: 'p', x: 0, y: 0, label: '', entityId: null, mapId: null, color: '#d9a648', note: '' }] });
    const set = (patch: object) => updateMap(m.id, (x) => ({ pins: x.pins.map((p) => ({ ...p, ...patch })) }));
    await Promise.all([set({ label: 'Dragão' }), set({ note: 'perigo' })]);
    expect((await db.maps.get(m.id))!.pins[0]).toMatchObject({ label: 'Dragão', note: 'perigo' });
  });
});

describe('nomes, links e busca', () => {
  it('depois de renomear, a busca não acha mais o nome antigo nas notas, e a nota não conta como editada', async () => {
    const c = await createCampaign('B');
    const z = await createEntity(c.id, 'character', { name: 'Zed' });
    const n = await createEntity(c.id, 'note', { name: 'Nota', content: 'ver [[Zed]]' });
    expect(searchAll('zed', await ents(c.id), []).map((h) => h.entity!.name).sort()).toEqual(['Nota', 'Zed']);
    await updateEntity(z.id, { name: 'Kor' });
    await renameLinks(z.id, 'Zed', 'Kor');
    expect(searchAll('zed', await ents(c.id), [])).toEqual([]);
    expect(searchAll('kor', await ents(c.id), []).map((h) => h.entity!.name).sort()).toEqual(['Kor', 'Nota']);
    expect((await db.entities.get(n.id))!.updatedAt).toBe(n.updatedAt);
  });

  it('nome com colchetes continua podendo ser citado', async () => {
    const c = await createCampaign('C');
    const t = await createEntity(c.id, 'location', { name: 'Torre' });
    const n = await createEntity(c.id, 'note', { name: 'N', content: '[[Torre]]' });
    await updateEntity(t.id, { name: 'Torre [norte]' });
    expect(await renameLinks(t.id, 'Torre', 'Torre [norte]')).toBe(1);
    expect((await db.entities.get(n.id))!.content).toBe('[[Torre (norte)]]');
    expect(linkName('Torre [norte]')).toBe('Torre (norte)');
    expect(buildMentions(await ents(c.id), []).get(t.id)!.entities.map((e) => e.id)).toEqual([n.id]);
    await updateEntity(t.id, { name: 'Farol' });
    expect(await renameLinks(t.id, 'Torre [norte]', 'Farol')).toBe(1);
    expect((await db.entities.get(n.id))!.content).toBe('[[Farol]]');
  });
});

it('importar: ids repetidos em listas viram únicos; a exportação do próprio app não muda', async () => {
  const c = await createCampaign('I');
  const f = (id: string, label: string) => ({ id, label, value: '' });
  await createEntity(c.id, 'character', { name: 'A', customFields: [f('1', 'x'), f('1', 'y'), f('2', 'z')] });
  const item = { id: '1', kind: 'event' as const, text: '', status: 'planned' as const };
  await createSession(c.id, { items: [item, { ...item }] });
  const v = validateExport(JSON.parse(JSON.stringify(await exportCampaign(c.id))));
  const cf = v.entities[0].customFields;
  expect(cf.map((x) => x.label)).toEqual(['x', 'y', 'z']);
  expect(new Set(cf.map((x) => x.id)).size).toBe(3);
  expect([cf[0].id, cf[2].id]).toEqual(['1', '2']);
  expect(new Set(v.sessions[0].items.map((x) => x.id)).size).toBe(2);
});

it('hierarquia: quem está num ciclo aparece uma vez só', () => {
  const x = (id: string, parentId: string | null) => ({ id, parentId });
  const flat = (bs: ReturnType<typeof treeOf<ReturnType<typeof x>>>): string[] => bs.flatMap((b) => [b.item.id, ...flat(b.kids)]);
  const t = treeOf([x('a', 'b'), x('b', 'a'), x('c', 'b'), x('r', null), x('f', 'r'), x('eu', 'eu'), x('orfao', 'sumiu')]);
  expect(flat(t).sort()).toEqual(['a', 'b', 'c', 'eu', 'f', 'orfao', 'r']);
  expect(t.find((b) => b.item.id === 'r')!.kids.map((k) => k.item.id)).toEqual(['f']);
});

it('textos: singular, plural e pergunta de confirmação', () => {
  expect([plural(1, 'item', 'itens'), plural(0, 'item', 'itens')]).toEqual(['1 item', '0 itens']);
  expect(relinked(1, 'Ana')).toBe('1 texto que citava "Ana" foi atualizado.');
  expect(holdQuestion('Segure para excluir "Sr. Silva". As referências somem junto; um backup é feito antes.'))
    .toEqual({ title: 'Excluir "Sr. Silva"?', message: 'As referências somem junto; um backup é feito antes.', verb: 'Excluir' });
  expect(holdQuestion('Segure o botão para excluir o marcador.')).toMatchObject({ title: 'Excluir o marcador?', verb: 'Excluir' });
});

it('imagem sem tamanho ou muito fina não grava imagem quebrada', async () => {
  const size = { w: 0, h: 0 };
  vi.stubGlobal('Image', class { onload = () => {}; get naturalWidth() { return size.w; } get naturalHeight() { return size.h; } set src(_: string) { queueMicrotask(() => this.onload()); } });
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage() {} }), toDataURL: () => (canvas.width && canvas.height ? 'data:image/webp;base64,AA==' : 'data:,') };
  vi.stubGlobal('document', { createElement: () => canvas });
  const file = new Blob(['x'], { type: 'image/svg+xml' });
  expect(await shrinkImage(file, 640)).toMatchObject({ w: 640, h: 640 });
  size.w = 1; size.h = 2000;
  expect(await shrinkImage(file, 640)).toMatchObject({ w: 1, h: 640 });
  canvas.toDataURL = () => 'data:,';
  await expect(shrinkImage(file, 640)).rejects.toThrow(/converter/);
  await expect(shrinkImage(new Blob(['x'], { type: 'text/plain' }), 640)).rejects.toThrow(/não é uma imagem/);
});

it('endereço com % inválido não impede o app de abrir', async () => {
  vi.stubGlobal('location', { hash: '#/c/abc/busca/100%' });
  vi.stubGlobal('window', { addEventListener() {} });
  const { href } = await import('../lib/router');
  expect(href('abc', 'busca')).toBe('#/c/abc/busca');
});
