import 'fake-indexeddb/auto';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { db } from './db';
import { createCampaign, createEntity, createMap, createSession, deleteEntity, renameLinks, updateCampaign, updateEntity, updateSession } from './repo';
import { createBackup, exportCampaign, importCampaign, MAX_BACKUP_CHARS } from './io';
import { installHistory, redo, undo, withoutHistory, _flushHistory } from '../lib/history';
import { debounced, flushPending } from '../lib/save';
import { localDay, parseNumber } from '../lib/format';

installHistory();
const secret = (id: string, text = '') => ({ id, text, clueIds: [], revealed: false, revealedIn: null });
const labels = async (c: string) => (await db.backups.where('campaignId').equals(c).sortBy('createdAt')).map((b) => b.label);
const old = (campaignId: string, i: number, label: string, size = 1) => ({ id: `${campaignId}-${i}`, campaignId, createdAt: i, label, data: 'x'.repeat(size) });

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('gravações seguidas não se atropelam', () => {
  it('campos, segredos, itens e tipos de conexão', async () => {
    const c = await createCampaign('G');
    const e = await createEntity(c.id, 'character', { name: 'Lira', secrets: [secret('a')] });
    await Promise.all([
      updateEntity(e.id, (x) => ({ fields: { ...x.fields, age: '30' } })),
      updateEntity(e.id, (x) => ({ fields: { ...x.fields, occupation: 'Ferreira' } })),
      updateEntity(e.id, (x) => ({ secrets: [...x.secrets!, secret('b')] })),
      updateEntity(e.id, (x) => ({ secrets: x.secrets!.map((s) => (s.id === 'a' ? { ...s, text: 'oi' } : s)) })),
    ]);
    const now = (await db.entities.get(e.id))!;
    expect(now.fields).toMatchObject({ age: '30', occupation: 'Ferreira' });
    expect(now.secrets!.map((s) => s.text)).toEqual(['oi', '']);

    const s = await createSession(c.id, { items: ['1', '2'].map((id) => ({ id, kind: 'event' as const, text: '', status: 'planned' as const })) });
    const text = (id: string, t: string) => updateSession(s.id, (x) => ({ items: x.items.map((i) => (i.id === id ? { ...i, text: t } : i)) }));
    await Promise.all([text('1', 'AAA'), text('2', 'BBB')]);
    expect((await db.sessions.get(s.id))!.items.map((i) => i.text)).toEqual(['AAA', 'BBB']);

    const n = c.relationTypes.length;
    const add = (id: string) => updateCampaign(c.id, (x) => ({ relationTypes: [...x.relationTypes, { id, label: id, color: '#000000' }] }));
    await Promise.all([add('t1'), add('t2')]);
    expect((await db.campaigns.get(c.id))!.relationTypes).toHaveLength(n + 2);
  });

  it('flushPending com prefixo grava só a ficha pedida', () => {
    vi.useFakeTimers(); vi.stubGlobal('window', globalThis);
    const done: string[] = [];
    debounced('x:name', () => done.push('x')); debounced('y:name', () => done.push('y'));
    flushPending('x:');
    expect(done).toEqual(['x']);
    vi.advanceTimersByTime(500);
    expect(done).toEqual(['x', 'y']);
    vi.unstubAllGlobals();
  });
});

describe('renomear', () => {
  it('não leva os links para outro elemento com o mesmo nome', async () => {
    const c = await createCampaign('R');
    await createEntity(c.id, 'character', { name: 'Ana' });
    const b = await createEntity(c.id, 'character', { name: 'Bruxa' });
    const n = await createEntity(c.id, 'note', { name: 'N', content: '[[Bruxa]]' });
    await updateEntity(b.id, { name: 'Ana' });
    expect(await renameLinks(b.id, 'Bruxa', 'Ana')).toBeNull(); // pausa no meio da digitação
    expect((await db.entities.get(n.id))!.content).toBe('[[Bruxa]]');
    await updateEntity(b.id, { name: 'Ana Negra' });
    expect(await renameLinks(b.id, 'Bruxa', 'Ana Negra')).toBe(1);
    expect((await db.entities.get(n.id))!.content).toBe('[[Ana Negra]]');
  });
});

describe('desfazer não apaga o que outra aba escreveu', () => {
  it('reverte só o campo e o item editados; refaz', async () => {
    const c = await createCampaign('D');
    const e = await createEntity(c.id, 'character', { name: 'Lira', fields: { age: '1' }, secrets: [secret('a', 'velho')] });
    _flushHistory();
    await updateEntity(e.id, (x) => ({ summary: 'aba A', fields: { ...x.fields, age: '2' }, secrets: [{ ...x.secrets![0], text: 'novo' }, secret('b', 'da A')] }));
    _flushHistory();
    await withoutHistory(() => updateEntity(e.id, (x) => ({ // outra aba: fora deste histórico
      content: 'aba B', fields: { ...x.fields, occupation: 'Ferreira' }, secrets: [...x.secrets!.map((s) => ({ ...s, clueIds: ['p'] })), secret('z', 'da B')],
    })));
    await undo(c.id);
    let now = (await db.entities.get(e.id))!;
    expect(now).toMatchObject({ summary: '', content: 'aba B', fields: { age: '1', occupation: 'Ferreira' } });
    expect(now.secrets!.map((s) => [s.id, s.text, s.clueIds.length])).toEqual([['a', 'velho', 1], ['z', 'da B', 0]]);
    await redo(c.id);
    now = (await db.entities.get(e.id))!;
    expect(now).toMatchObject({ summary: 'aba A', content: 'aba B', fields: { age: '2', occupation: 'Ferreira' } });
    expect(now.secrets!.map((s) => s.text).sort()).toEqual(['da A', 'da B', 'novo']);
  });

  it('desfazer edição de algo já excluído em outra aba não o ressuscita; exclusão desfeita volta inteira', async () => {
    const c = await createCampaign('E');
    const e = await createEntity(c.id, 'character', { name: 'Kael', summary: 'x' });
    _flushHistory();
    await updateEntity(e.id, { summary: 'y' });
    await deleteEntity(e.id); // mesmo passo: editar e excluir
    _flushHistory();
    await undo(c.id);
    expect((await db.entities.get(e.id))!.summary).toBe('x');
    await updateEntity(e.id, { summary: 'z' }); _flushHistory();
    await withoutHistory(() => deleteEntity(e.id));
    await undo(c.id);
    expect(await db.entities.get(e.id)).toBeUndefined();
  });
});

describe('backups', () => {
  it('automáticos não expulsam o manual nem o de antes da exclusão, mesmo acima do teto', async () => {
    const c = await createCampaign('B');
    await db.backups.bulkAdd([old(c.id, 1, 'Manual', MAX_BACKUP_CHARS / 2), old(c.id, 2, 'Antes de excluir Lira', MAX_BACKUP_CHARS / 2),
      ...Array.from({ length: 12 }, (_, i) => old(c.id, 10 + i, 'Automático'))]);
    await createBackup(c.id);
    expect(await labels(c.id)).toEqual(['Manual', 'Antes de excluir Lira', 'Automático']);
  });

  it('são no máximo 10 quando cabem', async () => {
    const c = await createCampaign('B10');
    await db.backups.bulkAdd([old(c.id, 1, 'Manual'), ...Array.from({ length: 12 }, (_, i) => old(c.id, 10 + i, 'Automático'))]);
    await createBackup(c.id);
    const left = await labels(c.id);
    expect(left).toHaveLength(10);
    expect(left[0]).toBe('Manual');
  });

  it('sem espaço, abre lugar aos poucos e nunca fica sem nenhum', async () => {
    const c = await createCampaign('Q');
    await db.backups.bulkAdd([old(c.id, 1, 'Manual'), old(c.id, 2, 'Automático'), old(c.id, 3, 'Automático'), old(c.id, 4, 'Automático')]);
    const quota = () => { throw Object.assign(new Error('cheio'), { name: 'QuotaExceededError' }); };
    const real = db.backups.add.bind(db.backups);
    let fails = 1;
    const spy = vi.spyOn(db.backups, 'add').mockImplementation(((b: any) => (fails-- > 0 ? quota() : real(b))) as any);
    await createBackup(c.id);
    expect(await labels(c.id)).toEqual(['Manual', 'Automático', 'Automático', 'Automático']); // saiu só o mais velho
    spy.mockImplementation(quota as any);
    await updateCampaign(c.id, { name: 'Q2' });
    await expect(createBackup(c.id, 'Antes de excluir X')).rejects.toThrow('cheio');
    expect(await labels(c.id)).toHaveLength(1);
  });
});

it('importar: tipo de conexão com o mesmo id de um elemento não quebra os vínculos', async () => {
  const c = await createCampaign('I');
  const a = await createEntity(c.id, 'location', { name: 'Forte' });
  await createMap(c.id, { locationId: a.id, pins: [{ id: 'p', x: 0, y: 0, label: '', entityId: a.id, mapId: null, color: '#d9a648', note: '' }] });
  const file = JSON.parse(JSON.stringify(await exportCampaign(c.id)).replaceAll(a.id, 'mesmo').replaceAll(c.relationTypes[0].id, 'mesmo'));
  file.relationships = [{ id: 'r', campaignId: 'x', sourceId: 'mesmo', targetId: 'mesmo', typeId: 'mesmo', label: '', createdAt: 1, updatedAt: 1 }];
  const id = await importCampaign(file);
  const ent = (await db.entities.where('campaignId').equals(id).first())!;
  const map = (await db.maps.where('campaignId').equals(id).first())!;
  expect([map.locationId, map.pins[0].entityId]).toEqual([ent.id, ent.id]);
  const rel = await db.relationships.where('campaignId').equals(id).first();
  if (rel) {
    expect(rel.sourceId).toBe(ent.id);
    expect((await db.campaigns.get(id))!.relationTypes[0].id).toBe(rel.typeId);
  }
});

it('data local e número em português', () => {
  expect(localDay(new Date(2026, 11, 21, 23, 30))).toBe('2026-12-21');
  expect(localDay(new Date(2026, 0, 5, 0, 5))).toBe('2026-01-05');
  const cases: [string, number][] = [['1.500', 1500], ['1.500,5', 1500.5], ['1,500.5', 1500.5], ['2,5', 2.5], ['2.5', 2.5], ['0.125', 0.125], ['12.345.678', 12345678], ['40', 40]];
  for (const [t, n] of cases) expect(parseNumber(t)).toBe(n);
  expect(parseNumber('')).toBeNaN();
  expect(parseNumber('abc')).toBeNaN();
});
