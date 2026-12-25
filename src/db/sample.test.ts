import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LINK_BODY, entityTexts, linkKey, secretsOf, sessionTexts } from '../lib/links';
import { KINDS, KIND_ORDER } from '../lib/kinds';
import { cleanLook } from '../lib/pins';
import { db } from './db';
import { exportReadable, importFile } from './io';
import { createCampaign, deleteCampaign } from './repo';
import { createSample, createSampleIfEmpty } from './sample';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const net = (ok: boolean) => vi.stubGlobal('fetch', async () => ({ ok, blob: async () => new Blob(['x'], { type: ok ? 'image/png' : 'text/html' }) }));
vi.stubGlobal('FileReader', class { result = PNG; onload = () => {}; readAsDataURL() { queueMicrotask(() => this.onload()); } });
beforeEach(async () => { net(true); for (const c of await db.campaigns.toArray()) await deleteCampaign(c.id); });
const all = async (id: string) => ({
  c: (await db.campaigns.get(id))!, es: await db.entities.where('campaignId').equals(id).toArray(), ss: await db.sessions.where('campaignId').equals(id).toArray(),
  ms: await db.maps.where('campaignId').equals(id).toArray(), rs: await db.relationships.where('campaignId').equals(id).toArray(),
});

describe('campanha de exemplo', () => {
  it('nenhum link quebrado, nome repetido ou categoria inventada', async () => {
    const { es, ss, ms } = await all(await createSample());
    const names = es.map((e) => linkKey(e.name)); expect(new Set(names).size).toBe(names.length);
    const texts = [...es.flatMap(entityTexts), ...ss.flatMap(sessionTexts), ...ms.flatMap((m) => [m.description, ...m.pins.map((p) => p.note)])];
    const bad = texts.flatMap((t) => [...t.matchAll(new RegExp(LINK_BODY, 'g'))].map((m) => m[1])).filter((n) => !names.includes(linkKey(n)));
    expect(bad).toEqual([]);
    expect(es.filter((e) => !KINDS[e.kind].categories.includes(e.category)).map((e) => e.name)).toEqual([]);
    expect(es.flatMap((e) => Object.keys(e.fields).filter((k) => k !== 'order' && !KINDS[e.kind].fields.some((f) => f.key === k)))).toEqual([]);
  });
  it('mostra todos os recursos', async () => {
    const { c, es, ss, ms, rs } = await all(await createSample());
    ss.sort((a, b) => a.number - b.number);
    for (const k of KIND_ORDER) expect(es.filter((e) => e.kind === k).length).toBeGreaterThanOrEqual(5);
    const secrets = es.flatMap(secretsOf);
    expect(secrets.filter((s) => s.clueIds.length < 3)).toHaveLength(1); // de propósito: mostra o aviso
    expect(secrets.filter((s) => s.revealed && ss.some((x) => x.id === s.revealedIn))).toHaveLength(2);
    expect(ss.map((s) => s.status)).toEqual(['done', 'done', 'done', 'planned', 'planned', 'planned']);
    expect(ms).toHaveLength(3); expect(ms.some((m) => m.id === c.party?.mapId)).toBe(true);
    const pins = ms.flatMap((m) => m.pins);
    expect(pins.filter((p) => p.mapId)).toHaveLength(2);
    for (const p of pins) { expect(cleanLook(p.look)).toEqual(p.look); expect(p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1).toBe(true); if (p.look?.photo) expect(await db.images.get(p.entityId!)).toBeTruthy(); }
    const pairs = rs.map((r) => [r.sourceId, r.targetId].sort().join()); expect(new Set(pairs).size).toBe(pairs.length);
  });
  it('exporta e volta sem nenhum ajuste, com mapas e retratos', async () => {
    const id = await createSample(); const { ids, report } = await importFile(JSON.stringify(await exportReadable(id)));
    expect(report.notes).toEqual([]);
    const a = await all(id); const b = await all(ids[0]);
    for (const k of ['es', 'ss', 'ms', 'rs'] as const) expect(b[k].length).toBe(a[k].length);
    const when = (l: typeof a.es) => l.filter((e) => e.kind === 'event').sort((x, y) => Number(x.fields.order) - Number(y.fields.order)).map((e) => e.name);
    expect(when(b.es)).toEqual(when(a.es)); expect(when(b.es)[0]).toBe('Primeira Erupção'); // a ordem da linha do tempo sobrevive
    expect(await db.images.where('campaignId').equals(ids[0]).count()).toBe(await db.images.where('campaignId').equals(id).count());
    expect(b.ms.some((m) => m.id === b.c.party?.mapId)).toBe(true);
  });
  it('sem conseguir baixar as imagens, abre sem mapas e sem marcador apontando para o nada', async () => {
    net(false); const { c, es, ms } = await all(await createSample());
    expect(es.length).toBeGreaterThan(50); expect(ms).toEqual([]); expect(c.party).toBeUndefined();
  });
  it('sozinha, só entra onde não há campanha; duas abas não criam duas', async () => {
    const r = await Promise.all([createSampleIfEmpty(), createSampleIfEmpty()]);
    expect(r.filter(Boolean)).toHaveLength(1); expect(await db.campaigns.count()).toBe(1);
    for (const c of await db.campaigns.toArray()) await deleteCampaign(c.id);
    await createCampaign('Minha'); expect(await createSampleIfEmpty()).toBeNull(); expect(await db.campaigns.count()).toBe(1);
  });
});
