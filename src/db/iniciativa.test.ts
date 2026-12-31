import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db } from './db';
import { createCampaign, createEntity, createSession, deleteEntity, updateSession } from './repo';
import { createBackup, exportCampaign, exportReadable, importFile, restoreBackup, validateExport } from './io';
import { coreOf } from './lineage';
import { installHistory, undo, undoable, withoutHistory, _flushHistory } from '../lib/history';
import { add, canGoBack, cleanTurns, fighterName, flip, freshNumbers, MAX_FIGHTERS, newTurns, patchFighter, place, readNumber, remove, settleLoose, shift, showNumber, step } from '../lib/turns';
import type { Turns } from './types';

installHistory();
const mk = (...l: [string, number | null][]) => l.reduce((t, [n, i]) => add(t, { id: n, name: n, entityId: null, init: i }), newTurns());
const ids = (t: Turns) => t.list.map((f) => f.id).join('');

describe('ordem de iniciativa', () => {
  it('arruma pelo número; empate mantém quem chegou antes; sem número fica no fim', () => {
    const t = mk(['a', 5], ['b', null], ['c', 18], ['d', 5], ['e', -2], ['f', null]);
    expect(ids(t)).toBe('cadebf');
    expect(ids(place(t, 'b', 5))).toBe('cadbef');
    expect(ids(place(t, 'c', null))).toBe('adebfc');
    expect(ids(flip(t))).toBe('eadcbf');
    expect(ids(flip(flip(t)))).toBe('cadebf');
    expect(ids(place(flip(t), 'f', 1))).toBe('efadcb');
    expect(place(t, 'zzz', 3)).toBe(t);
    const cut = settleLoose(patchFighter(t, 'f', { init: 20, loose: true })); expect(ids(cut)).toBe('fcadeb'); expect(cut.list.some((f) => 'loose' in f)).toBe(false);
  });
  it('passa a vez, conta rodadas, pula quem está fora e volta', () => {
    let t = step(mk(['a', 3], ['b', 2], ['c', 1])); expect([t.at, t.round]).toEqual(['a', 1]); expect(canGoBack(t)).toBe(false);
    t = patchFighter(t, 'b', { out: true }); t = step(t); expect(t.at).toBe('c');
    t = step(t); expect([t.at, t.round]).toEqual(['a', 2]);
    t = step(t, -1); expect([t.at, t.round]).toEqual(['c', 1]);
    t = step(step(t, -1), -1); expect([t.at, t.round]).toEqual(['a', 1]);
    const alone = step(mk(['a', 1])); expect(step(alone)).toMatchObject({ at: 'a', round: 2 });
    const out = mk(['a', 1]); out.list[0].out = true; expect(step(out)).toBe(out);
    expect(step(newTurns())).toMatchObject({ at: null, round: 1 });
  });
  it('tirar quem está agindo passa a vez; o último que sai leva o ponteiro', () => {
    let t = step(step(mk(['a', 3], ['b', 2], ['c', 1])));
    t = remove(t, 'b'); expect([t.at, ids(t)]).toEqual(['c', 'ac']);
    t = remove(t, 'c'); expect([t.at, t.round]).toEqual(['a', 2]);
    t = remove(t, 'a'); expect([t.at, t.list.length]).toEqual([null, 0]);
  });
  it('mover à mão respeita as pontas; sortear de novo avança a rodada só se já começou', () => {
    const t = mk(['a', 3], ['b', 2]);
    expect(ids(shift(t, 'b', -1))).toBe('ba'); expect(shift(t, 'a', -1)).toBe(t); expect(shift(t, 'b', 1)).toBe(t);
    expect(freshNumbers(t)).toMatchObject({ round: 1, at: null }); expect(freshNumbers(step(t))).toMatchObject({ round: 2, at: null, list: [{ init: null }, { init: null }] });
  });
  it('nomes repetidos ganham número, sem repetir depois de uma saída; há um limite', () => {
    let t = newTurns(); for (const i of ['1', '2', '3']) t = add(t, { id: i, name: i === '2' ? 'GOBLIN' : 'Goblin', entityId: null, init: null });
    expect(t.list.map((f) => fighterName(f))).toEqual(['Goblin', 'GOBLIN 2', 'Goblin 3']);
    t = add(remove(t, '2'), { id: '4', name: 'Goblin', entityId: null, init: null }); expect(fighterName(t.list.at(-1)!)).toBe('Goblin 4');
    for (let i = 0; i < 200; i++) t = add(t, { id: `x${i}`, name: 'x', entityId: null, init: null }); expect(t.list.length).toBe(MAX_FIGHTERS);
  });
  it('lê números como a pessoa escreve', () => {
    expect(['15', ' -2 ', '12,5', '+3', '−4', '99999999', '-0'].map(readNumber)).toEqual([15, -2, 12.5, 3, -4, 9999, 0]);
    for (const x of ['', 'abc', '1e5', '1,2,3', '-', '.', 'Infinity']) expect(readNumber(x)).toBeNull();
    expect(showNumber(12.5)).toBe('12,5'); expect(showNumber(null)).toBe('');
  });
  it('arquivo estranho não quebra a tela', () => {
    for (const v of [null, undefined, 'x', 3, [], {}, { list: 'x' }]) expect(cleanTurns(v, () => 'n')).toBeUndefined();
    let n = 0;
    const t = cleanTurns({ round: -5, at: 'sumiu', low: 'sim', list: [null, 7, { id: 'a', name: {}, init: NaN, note: 9, out: 'x', copy: 1.5 }, { id: 'a', name: 'z'.repeat(5000), init: 1e300 }, { init: '12' }] }, () => `n${++n}`)!;
    expect(t).toMatchObject({ round: 1, at: null }); expect(t.low).toBeUndefined(); expect(new Set(t.list.map((f) => f.id)).size).toBe(3);
    expect(t.list[0]).toEqual({ id: 'a', name: '', entityId: null, init: null, note: '' }); expect(t.list[1].name.length).toBe(120);
  });
  it('vai e volta no arquivo e no backup, ligada à ficha certa; excluir a ficha deixa o nome', async () => {
    const c = await createCampaign('C'); const e = await createEntity(c.id, 'character', { name: 'Lira' }); const s = await createSession(c.id);
    await updateSession(s.id, { turns: step({ ...mk(['g', 9]), list: [...mk(['g', 9]).list, { id: 'l', name: 'velho', entityId: e.id, init: 4, note: '12 PV', out: true }] }) });
    await createBackup(c.id, 'Manual');
    const { ids: [imp], report } = await importFile(JSON.stringify(await exportReadable(c.id))); expect(report.notes).toEqual([]);
    const back = (await restoreBackup((await db.backups.where('campaignId').equals(c.id).first())!.id))!;
    for (const id of [imp, back]) {
      const x = (await db.sessions.where('campaignId').equals(id).first())!; const who = (await db.entities.where('campaignId').equals(id).first())!;
      expect(x.turns).toMatchObject({ round: 1, at: 'g', list: [{ id: 'g', init: 9 }, { id: 'l', entityId: who.id, init: 4, note: '12 PV', out: true }] });
    }
    const cur = (await db.entities.where('campaignId').equals(imp).first())!; const ses = (await db.sessions.where('campaignId').equals(imp).first())!;
    await deleteEntity(cur.id); expect((await db.sessions.get(ses.id))!.turns!.list[1]).toMatchObject({ entityId: null, name: 'Lira' });
  });
  it('desfazer uma saída não mexe na vez que andou depois', async () => {
    const c = await createCampaign('D'); const s = await createSession(c.id, { turns: step(mk(['a', 3], ['b', 2], ['c', 1])) }); _flushHistory();
    const go = (fn: (t: Turns) => Turns) => updateSession(s.id, (x) => ({ turns: fn(x.turns!) }));
    const back = await undoable(c.id, () => go((t) => remove(t, 'b')));
    await withoutHistory(() => go(step)); expect((await db.sessions.get(s.id))!.turns!.at).toBe('c');
    expect(await back!()).toBe('done'); const t = (await db.sessions.get(s.id))!.turns!; expect([ids(t), t.at]).toEqual(['abc', 'c']);
    await undoable(c.id, () => updateSession(s.id, { turns: null })); await undo(c.id); expect((await db.sessions.get(s.id))!.turns).toMatchObject({ at: 'c', round: 1 });
  });
  it('desfazer fora de ordem: não remonta ordem encerrada, não leva a vez de volta, não troca a ordem nova pela velha', async () => {
    const c = await createCampaign('E'); const s = await createSession(c.id, { turns: step(mk(['a', 3], ['b', 2], ['c', 1])) }); _flushHistory();
    const up = (fn: (t: Turns) => Turns) => updateSession(s.id, (x) => ({ turns: fn(x.turns!) })); const cur = async () => (await db.sessions.get(s.id))!.turns;
    const tookB = await undoable(c.id, () => up((t) => remove(t, 'b')));
    const ended = await undoable(c.id, () => updateSession(s.id, { turns: null }));
    expect(await tookB!()).toBe('gone'); expect(await cur()).toBeNull();
    expect(await ended!()).toBe('done'); expect(await cur()).toMatchObject({ at: 'a', round: 1, list: [{ id: 'a' }, { id: 'c' }] });
    const tookA = await undoable(c.id, () => up((t) => remove(t, 'a'))); // era a vez de A: passou para C
    await withoutHistory(() => up(step)); expect(await cur()).toMatchObject({ at: 'c', round: 2 });
    await withoutHistory(() => up((t) => ({ ...add(t, { id: 'd', name: 'd', entityId: null, init: 0 }), at: 'd' })));
    await tookA!(); expect(await cur()).toMatchObject({ at: 'd', round: 2 }); expect(ids((await cur())!)).toBe('acd');
    const endedAgain = await undoable(c.id, () => updateSession(s.id, { turns: null }));
    await updateSession(s.id, { turns: mk(['z', 1]) }); expect(await endedAgain!()).toBe('gone'); expect(ids((await cur())!)).toBe('z');
  });
  it('passar a vez conta como mudança ao comparar com a cópia de outro aparelho', async () => {
    const c = await createCampaign('F'); const s = await createSession(c.id, { turns: step(mk(['a', 3], ['b', 2])) });
    const print = async () => coreOf(validateExport(JSON.parse(JSON.stringify(await exportCampaign(c.id))))); const one = await print(); expect(await print()).toBe(one);
    await updateSession(s.id, (x) => ({ turns: step(x.turns!) })); expect(await print()).not.toBe(one);
  });
});
