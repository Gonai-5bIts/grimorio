import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db } from '../db/db';
import { exportReadable, importFile } from '../db/io';
import { createCampaign, updateCampaign } from '../db/repo';
import { cleanTravel, convert, DEFAULT_TRAVEL, hoursFor, niceStep, perDay, timeText } from './travel';

const foot = DEFAULT_TRAVEL.paces[0];
describe('viagem', () => {
  it('converte o que conhece e não inventa o resto', () => {
    expect(convert(2, 'léguas', 'km')).toBe(12); expect(convert(500, 'metros', 'KM')).toBe(0.5);
    expect(convert(3, 'Hexágonos', 'hexagonos ')).toBe(3); expect(convert(3, 'hexágonos', 'km')).toBeNull(); expect(convert(1, '', 'km')).toBeNull();
    expect(hoursFor(8, 'km', foot)).toBe(2); expect(hoursFor(1, 'constructor', foot)).toBeNull(); expect(perDay(DEFAULT_TRAVEL, foot, 'km')).toBe(32);
  });
  it('escreve o tempo como a mesa fala', () => {
    expect([0.001, 0.5, 1, 3.34, 8, 8.01, 9, 16, 19, 80].map((h) => timeText(h, 8))).toEqual(['menos de 1 min', '30 min', '1 h', '3 h 20 min', '1 dia', '1 dia', '1 dia e 1 h', '2 dias', '2 dias e 3 h', '10 dias']);
    expect(timeText(0.999, 8)).toBe('1 h'); expect(timeText(10, 7.5)).toBe('1 dia e 2 h'); expect(timeText(1e9, 8)).toMatch(/^125\.000\.000 dias/);
  });
  it('passo redondo', () => expect([60, 200, 1000, 0.4].map((m) => +niceStep(m).toPrecision(3))).toEqual([0.5, 1, 5, 0.002]));
  it('ritmo estranho é descartado', () => {
    for (const bad of [null, 'x', [], { paces: 'a' }, { paces: [{ name: 'X', speed: 0 }, { name: '', speed: 1 }, { name: 'Y', speed: NaN }, { name: 'Z', speed: '4' }, null] }]) expect(cleanTravel(bad, () => 'n')).toBeUndefined();
    expect(cleanTravel({ hours: 99, paces: [{ id: 'a', name: ' Asas ', speed: 50 }, { id: 'a', name: 'B', speed: 1, unit: 'hex' }] }, () => 'n')).toEqual({ hours: 8, paces: [{ id: 'a', name: 'Asas', speed: 50, unit: 'km' }, { id: 'n', name: 'B', speed: 1, unit: 'hex' }] });
  });
  it('os ritmos vão e voltam no arquivo', async () => {
    const c = await createCampaign('V'); const travel = { hours: 10, paces: [{ id: 'w', name: 'Wyvern', speed: 30, unit: 'milhas' }] };
    await updateCampaign(c.id, { travel });
    const { ids, report } = await importFile(JSON.stringify(await exportReadable(c.id)));
    expect(report.notes).toEqual([]); expect((await db.campaigns.get(ids[0]))!.travel).toEqual(travel);
  });
});
