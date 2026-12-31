import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db } from './db';
import { createCampaign, createEntity, createMap, createRelationship, createSession, deleteCampaign, deleteEntity, setCover, updateCampaign, updateEntity, updateSession } from './repo';
import { aiFile, commitImport, exportCampaign, readImport, swapBack, validateExport } from './io';
import { newTurns } from '../lib/turns';

const PIC = 'data:image/png;base64,iVBORw0KGgo=';
async function world() {
  const c = await createCampaign('Valmora', 'Premissa'); const t = (await db.campaigns.get(c.id))!.relationTypes[0];
  const docas = await createEntity(c.id, 'location', { name: 'Docas', pos: { x: 0, y: 400 } }); const adaga = await createEntity(c.id, 'item', { name: 'Adaga', pos: { x: 300, y: 400 } });
  const lira = await createEntity(c.id, 'character', { name: 'Lira', summary: 'Dona da taverna', tags: ['culto'], favorite: true, pos: { x: 10, y: 20 }, fields: { history: 'Antiga', locationId: docas.id }, customFields: [{ id: 'cf', label: 'Classe', value: 'Bruxa' }], secrets: [{ id: 'sg', text: 'É sacerdotisa', clueIds: [docas.id], revealed: true, revealedIn: null }] });
  const miko = await createEntity(c.id, 'character', { name: 'Miko', pos: { x: 300, y: 20 } });
  await db.images.put({ id: lira.id, campaignId: c.id, data: PIC, updatedAt: 1 });
  const map = await createMap(c.id, { name: 'Reino', image: PIC, imageW: 10, imageH: 10, pins: [{ id: 'p', x: 0.5, y: 0.5, label: '', note: '', entityId: lira.id, mapId: null, color: '#123456' }] });
  const rel = await createRelationship(c.id, lira.id, miko.id, t.id); const s = await createSession(c.id, { linkedIds: [lira.id], items: [{ id: 'i1', kind: 'event', text: 'Fogo', status: 'done' }], notes: 'nota' });
  await updateSession(s.id, { turns: newTurns([{ id: 'f', name: 'Lira', entityId: lira.id, init: 3, note: '' }]) }); await setCover(c.id, { kind: 'image' }, PIC);
  return { c: c.id, docas: docas.id, adaga: adaga.id, lira: lira.id, miko: miko.id, map: map.id, rel: rel.id, s: s.id };
}
const back = (o: object) => readImport(JSON.stringify({ format: 'grimorio-campanha', version: 1, edicaoPorIA: true, ...o }));
const apply = async (r: Awaited<ReturnType<typeof readImport>>) => commitImport(r, r.items.map((x) => ({ how: 'swap' as const, id: x.twins[0].id })));
const all = async (id: string) => { const d = validateExport(await exportCampaign(id)); return { ...d, exportedAt: 0, campaign: { ...d.campaign, versions: [], updatedAt: 0, origin: undefined, cover: { ...d.campaign.cover, at: 0 } } }; };

describe('ida e volta com uma IA', () => {
  it('o arquivo leva os textos e nenhuma imagem, mapa, posição ou data', async () => {
    const w = await world(); const t = await aiFile(w.c); const f = JSON.parse(t);
    expect(t).not.toContain('data:image'); expect(t).not.toMatch(/createdAt|"pos"|"maps"|"pins"|"turns"|"favorite"/); expect(f.guiaParaIA.join()).toContain('DEVOLVA SÓ O QUE MUDOU');
    expect(f.entities.find((e: any) => e.id === w.lira)).toEqual({ id: w.lira, kind: 'character', name: 'Lira', summary: 'Dona da taverna', tags: ['culto'], category: expect.any(String), fields: { history: 'Antiga', locationId: w.docas }, customFields: [{ id: 'cf', label: 'Classe', value: 'Bruxa' }], secrets: [{ id: 'sg', text: 'É sacerdotisa', clueIds: [w.docas] }] });
  });
  it('devolver o arquivo inteiro sem mexer não muda nada; aplicar mantém tudo, até os ids', async () => {
    const w = await world(); const before = await all(w.c); const r = await readImport(await aiFile(w.c));
    expect(r.notes).toEqual([]); expect(r.items[0].ai).toEqual({ changes: [], links: [], types: [], both: [], gone: [], near: [], blind: false, lost: [] });
    await apply(r); expect(await all(w.c)).toEqual(before); expect((await db.images.get(w.lira))!.data).toBe(PIC); expect((await db.images.get(w.c))!.data).toBe(PIC);
  });
  it('aplica só o campo que veio; o resto da ficha e da campanha fica', async () => {
    const w = await world(); const { envio } = JSON.parse(await aiFile(w.c)); const before = await all(w.c);
    const r = await back({ envio, entities: [{ id: w.lira, fields: { history: 'Nova e longa', personality: 'Fria' } }] });
    expect(r.notes).toEqual([]); expect(r.items[0].ai!.changes).toEqual([{ id: w.lira, name: 'Lira', kind: 'character', isNew: false, parts: [{ label: 'Personalidade', before: '', after: 'Fria', shorter: false }, { label: 'História', before: 'Antiga', after: 'Nova e longa', shorter: false }] }]);
    await apply(r); const a = await all(w.c); const e = a.entities.find((x) => x.id === w.lira)!;
    expect(e).toMatchObject({ image: PIC, favorite: true, pos: { x: 10, y: 20 }, fields: { history: 'Nova e longa', personality: 'Fria', locationId: w.docas }, secrets: [{ id: 'sg', revealed: true }] });
    const rest = (d: typeof a) => ({ ...d, entities: d.entities.filter((x) => x.id !== w.lira) }); expect(rest(a)).toEqual(rest(before));
  });
  it('ficha nova, ligação, segredo e sessão entram; a segunda resposta não duplica', async () => {
    const w = await world(); const { envio } = JSON.parse(await aiFile(w.c));
    const send = { envio, entities: [{ id: 'ivo', kind: 'character', name: 'Ivo', summary: 'Faroleiro', fields: { locationId: w.docas } }, { id: w.lira, secrets: [{ text: 'Matou Ivo', clueIds: ['ivo', w.adaga] }], tags: ['taverna'] }], relationships: [{ sourceId: 'ivo', targetId: w.lira, label: 'teme' }], sessions: [{ id: w.s, prep: 'Chuva', linkedIds: ['ivo'], items: [{ text: 'Ivo some', kind: 'event' }] }] };
    const r = await back(send); expect(r.notes).toEqual([]); expect(r.items[0].ai!.changes.map((c) => [c.name, c.isNew])).toEqual([['Lira', false], ['Ivo', true], ['Sessão 1: Sessão 1', false]]); expect(r.items[0].ai!.links).toEqual([{ before: '', after: 'Ivo → teme → Lira' }]);
    await apply(r); const a = await all(w.c); const ivo = a.entities.find((x) => x.name === 'Ivo')!; expect(ivo.pos).not.toBeNull(); expect(a.entities.length).toBe(5);
    const s = a.sessions[0]; expect([s.prep, s.notes, s.linkedIds, s.items.map((x) => x.text + x.status), s.turns!.list[0].entityId]).toEqual(['Chuva', 'nota', [w.lira, ivo.id], ['Fogodone', 'Ivo someplanned'], w.lira]);
    expect(a.entities.find((x) => x.id === w.lira)).toMatchObject({ tags: ['culto', 'taverna'], secrets: [{ text: 'É sacerdotisa' }, { text: 'Matou Ivo', clueIds: [ivo.id, w.adaga] }] });
    const again = await back({ ...send, entities: [{ ...send.entities[0], summary: 'Faroleiro velho' }, send.entities[1]] });
    expect(again.items[0].ai).toMatchObject({ links: [], changes: [{ id: ivo.id, isNew: false, parts: [{ label: 'Resumo', after: 'Faroleiro velho' }] }] });
    await apply(again); expect((await all(w.c)).entities.length).toBe(5);
  });
  it('o que mudou aqui depois do envio fica, a não ser no mesmo campo; o excluído não volta', async () => {
    const w = await world(); const f = JSON.parse(await aiFile(w.c));
    await updateEntity(w.miko, { summary: 'Escrito aqui' }); await updateEntity(w.lira, (e) => ({ summary: 'Daqui', fields: { ...e.fields, history: 'Daqui também' } })); await deleteEntity(w.adaga); await updateCampaign(w.c, { system: 'Tormenta' });
    const lira = f.entities.find((e: any) => e.id === w.lira); lira.fields.history = 'Da IA'; f.entities.find((e: any) => e.id === w.adaga).summary = 'Afiada';
    const r = await readImport(JSON.stringify(f)); expect(r.items[0].ai).toMatchObject({ both: ['Lira: História'], gone: ['Adaga'], changes: [{ id: w.lira, parts: [{ label: 'História', before: 'Daqui também', after: 'Da IA' }] }] }); expect(r.items[0].ai!.changes.length).toBe(1);
    await apply(r); const a = await all(w.c); expect(a.entities.map((e) => e.name).sort()).toEqual(['Docas', 'Lira', 'Miko']); expect(a.entities.find((e) => e.id === w.miko)!.summary).toBe('Escrito aqui'); expect(a.campaign.system).toBe('Tormenta');
  });
  it('vazio, resposta cortada em volta e formatos soltos', async () => {
    const w = await world(); await aiFile(w.c);
    expect((await back({ entities: [{ id: w.lira, summary: '', fields: { history: null }, secrets: [], tags: [] }] })).items[0].ai!.changes).toEqual([]);
    for (const t of [`Claro! Aqui está:\n\`\`\`json\n{"entities":[{"id":"${w.miko}","summary":"Órfã"}]}\n\`\`\`\nQuer mais?`, `[{"id":"${w.miko}","summary":"Órfã"}]`, `{"id":"${w.miko}","summary":"Órfã"}`, `{"entities":[{"kind":"personagem","name":"miko","summary":"Órfã"}],"edicaoPorIA":true,"campaign":{"id":"${w.c}"}}`]) {
      const r = await readImport(t); expect(r.items[0].ai?.changes, t).toMatchObject([{ id: w.miko, parts: [{ label: 'Resumo', after: 'Órfã' }] }]);
    }
    await expect(readImport(`{"entities":[{"id":"${w.miko}","summary":"Órf`)).rejects.toThrow(/cortado/);
  });
  it('voltar atrás devolve igual, e a IA ainda acha as fichas; como cópia, a original não muda', async () => {
    const w = await world(); await aiFile(w.c); const before = await all(w.c); const r = await back({ entities: [{ id: w.lira, summary: 'X' }] });
    const { swapped } = await apply(r); await swapBack(swapped[0]); expect(await all(w.c)).toEqual(before);
    const { ids } = await commitImport(await back({ entities: [{ id: w.lira, summary: 'X' }] }), [{ how: 'new' }]); expect(ids[0]).not.toBe(w.c); expect(await all(w.c)).toEqual(before); expect((await db.campaigns.get(ids[0]))!.name).toBe('Valmora (com as mudanças da IA)'); expect((await all(ids[0])).entities.find((e) => e.name === 'Lira')).toMatchObject({ summary: 'X', image: PIC });
  });
  it('sem a campanha neste navegador, entra à parte e avisa; ids de outra campanha não são roubados', async () => {
    const w = await world(); const t = await aiFile(w.c); await deleteCampaign(w.c); const r = await readImport(t); expect(r.items[0].ai).toBeUndefined(); expect(r.notes[0].text).toMatch(/não está neste navegador/); const { ids } = await commitImport(r); expect((await all(ids[0])).entities.length).toBe(4);
    const a = await world(); const b = await world(); const m = await back({ entities: [{ id: a.lira, summary: 'A' }, { id: a.miko, summary: 'A' }, { id: b.lira, name: 'Intrusa', kind: 'character' }] }); await apply(m); expect((await db.entities.get(b.lira))!.campaignId).toBe(b.c); expect((await all(b.c)).entities.length).toBe(4);
  });
  const env = async (id: string) => JSON.parse(await aiFile(id)).envio as string;
  const lira = async (id: string) => (await db.entities.where('campaignId').equals(id).toArray()).find((e) => e.name === 'Lira')!;
  it('a campanha foi trocada por outro arquivo no meio: as fichas são reconhecidas mesmo com ids novos', async () => {
    const w = await world(); const f = JSON.parse(await aiFile(w.c)); const full = await exportCampaign(w.c); const r0 = await readImport(JSON.stringify({ ...full, campaign: { ...full.campaign, description: 'Outra' } })); await commitImport(r0, [{ how: 'swap', id: w.c }]);
    const now = await lira(w.c); expect(now.id).not.toBe(w.lira); const l = f.entities.find((e: any) => e.id === w.lira); l.fields.history = 'Da IA'; l.secrets[0].text = 'É a sumo-sacerdotisa'; f.sessions[0].prep = 'Neblina';
    const r = await readImport(JSON.stringify(f)); expect(r.items[0].ai).toMatchObject({ gone: [], both: [], links: [], types: [], blind: false }); expect(r.items[0].ai!.changes.map((c) => [c.name, c.parts.map((p) => p.label)])).toEqual([['Lira', ['História', 'Segredos']], ['Sessão 1: Sessão 1', ['Preparação']]]);
    await apply(r); expect((await lira(w.c)).secrets!.map((s) => s.text)).toEqual(['É a sumo-sacerdotisa']); expect((await lira(w.c)).id).toBe(now.id);
  });
  it('referência, data ou situação que não existe não apaga a daqui', async () => {
    const w = await world(); await updateSession(w.s, { date: '2026-03-15', status: 'done' }); const envio = await env(w.c);
    const r = await back({ envio, entities: [{ id: w.lira, parentId: 'porto-velho', fields: { locationId: 'Taverna do Porto', goals: 'Fugir' } }], sessions: [{ id: w.s, date: '15 de março', status: 'em andamento', prep: 'x' }] });
    expect(r.items[0].ai!.lost.length).toBeGreaterThan(0); expect(r.items[0].ai!.changes.flatMap((c) => c.parts.map((p) => p.label))).toEqual(['Objetivos', 'Preparação']); await apply(r); expect((await lira(w.c)).fields.locationId).toBe(w.docas); expect(await db.sessions.get(w.s)).toMatchObject({ date: '2026-03-15', status: 'done', prep: 'x' });
  });
  it('sessão nova da IA com o número de uma criada aqui entra ao lado', async () => {
    const w = await world(); const envio = await env(w.c); await createSession(w.c, { title: 'Minha', prep: 'Meu preparo' });
    await apply(await back({ envio, entities: [], sessions: [{ id: 'sessao-2', number: 2, title: 'Dela', prep: 'Preparo dela' }] })); expect((await db.sessions.where('campaignId').equals(w.c).sortBy('number')).map((s) => [s.number, s.title, s.prep]).slice(1)).toEqual([[2, 'Minha', 'Meu preparo'], [3, 'Dela', 'Preparo dela']]);
    const r = await back({ envio, entities: [], sessions: [{ number: 2, prep: 'Por cima' }] }); expect(r.items[0].ai!.both).toEqual(['Sessão 2: Preparação']);
  });
  it('resposta em partes: ids curtos, tipos novos e etiquetas iguais a um id continuam certos na parte seguinte', async () => {
    const w = await world(); const envio = await env(w.c); const one = { envio, campaign: { relationTypes: [{ id: 'rival', label: 'é rival de' }] }, entities: [{ id: 'culto', kind: 'organization', name: 'Chama Silente', tags: ['culto'] }], relationships: [{ sourceId: 'culto', targetId: 'Lira', typeId: 'rival' }] };
    const r1 = await back(one); expect(r1.items[0].ai).toMatchObject({ types: ['é rival de'], links: [{ after: 'Chama Silente → é rival de → Lira' }] }); await apply(r1);
    const r2 = await back({ ...one, entities: [...one.entities, { id: w.miko, tags: ['culto'], secrets: [{ text: 'Espiona', clueIds: ['culto'] }] }], sessions: [{ id: w.s, linkedIds: ['culto'] }] });
    expect(r2.items[0].ai).toMatchObject({ types: [], links: [], lost: [] }); await apply(r2); const a = await all(w.c); const culto = a.entities.find((e) => e.name === 'Chama Silente')!; expect(a.entities.length).toBe(5);
    expect(a.entities.find((e) => e.id === w.miko)).toMatchObject({ tags: ['culto'], secrets: [{ clueIds: [culto.id] }] }); expect(a.sessions[0].linkedIds).toEqual([w.lira, culto.id]);
    const r3 = await back({ envio, entities: [], relationships: [{ sourceId: 'culto', targetId: w.miko, label: 'caça' }] }); expect(r3.items[0].ai).toMatchObject({ lost: [], links: [{ after: 'Chama Silente → caça → Miko' }] });
  });
  it('vários JSON colados de uma vez, ou numa lista, viram uma mudança só', async () => {
    const w = await world(); const envio = await env(w.c); const a = JSON.stringify({ edicaoPorIA: true, envio, entities: [{ id: w.lira, summary: 'P1' }] }); const b = JSON.stringify({ edicaoPorIA: true, envio, entities: [{ id: w.miko, summary: 'P2' }] });
    for (const t of [`Parte 1:\n\`\`\`json\n${a}\n\`\`\`\nParte 2 {final}:\n${b}\nPronto!`, `[${a},${b}]`]) { const r = await readImport(t); expect(r.items.length).toBe(1); expect(r.items[0].ai!.changes.map((c) => c.name)).toEqual(['Lira', 'Miko']); }
    await expect(readImport(`${a}\n${b.slice(0, -8)}`)).rejects.toThrow(/cortado/);
  });
  it('um arquivo inteiro com listas por tipo não é confundido com uma ficha', async () => {
    const r = await readImport('{"id":"valmora","name":"Valmora","characters":[{"name":"Lia"}],"locations":[{"name":"Cais"}],"sessions":[]}'); expect(r.items[0].data.entities.map((e) => [e.kind, e.name])).toEqual([['character', 'Lia'], ['location', 'Cais']]);
  });
  it('campos próprios com o mesmo nome aparecem os dois', async () => {
    const w = await world(); await updateEntity(w.lira, { customFields: [{ id: 'm1', label: 'Magia', value: 'Fogo' }, { id: 'm2', label: 'Magia', value: 'Gelo' }] }); const envio = await env(w.c);
    const r = await back({ envio, entities: [{ id: w.lira, customFields: [{ id: 'm1', label: 'Magia', value: 'Fogo sagrado' }] }] }); expect(r.items[0].ai!.changes[0].parts).toEqual([{ label: 'Magia', before: 'Fogo', after: 'Fogo sagrado', shorter: false }]);
  });
  it('segunda resposta na mesma conversa: sem aviso falso, e pedir o texto antigo de volta funciona; também depois de desfazer', async () => {
    const w = await world(); const envio = await env(w.c); const say = (h: string) => back({ envio, entities: [{ id: w.lira, fields: { history: h } }] }); const { swapped } = await apply(await say('B'));
    expect((await say('C')).items[0].ai).toMatchObject({ both: [], changes: [{ parts: [{ before: 'B', after: 'C' }] }] }); expect((await say('Antiga')).items[0].ai!.changes[0].parts[0]).toMatchObject({ before: 'B', after: 'Antiga' });
    await updateEntity(w.lira, (e) => ({ fields: { ...e.fields, history: 'Minha' } })); expect((await say('B')).items[0].ai!.changes).toEqual([]); expect((await say('D')).items[0].ai!.both).toEqual(['Lira: História']);
    await swapBack(swapped[0]); expect((await say('B')).items[0].ai!.changes[0].parts[0]).toMatchObject({ before: 'Antiga', after: 'B' });
  });
  it('sem a cópia daquele envio, avisa em vez de comparar com outra; segredo reescrito sem id levanta suspeita', async () => {
    const w = await world(); const envio = await env(w.c); await db.aiSends.delete(envio); await env(w.c); expect((await back({ envio, entities: [{ id: w.lira, summary: 'x' }] })).items[0].ai!.blind).toBe(true);
    await updateEntity(w.miko, { secrets: [{ id: 'k', text: 'Roubou o sino da torre antiga', clueIds: [], revealed: false, revealedIn: null }] }); expect((await back({ envio: await env(w.c), entities: [{ id: w.miko, secrets: [{ text: 'Miko roubou o sino da torre antiga de noite' }] }] })).items[0].ai!.near).toEqual(['Miko: segredos']);
  });
  it('lugar dentro dele mesmo fica onde estava; guarda no máximo 5 envios, que saem com a campanha', async () => {
    const w = await world(); const b = await createEntity(w.c, 'location', { name: 'Cais', parentId: w.docas }); const r = await back({ envio: await env(w.c), entities: [{ id: w.docas, parentId: b.id }] }); expect(r.items[0].ai!.changes).toEqual([]);
    for (let i = 0; i < 6; i++) await aiFile(w.c); expect(await db.aiSends.where('campaignId').equals(w.c).count()).toBe(5); await deleteCampaign(w.c); expect(await db.aiSends.where('campaignId').equals(w.c).count()).toBe(0);
  });
  it('lixo dentro da resposta não derruba nem estraga nada', async () => {
    const w = await world(); const envio = await env(w.c); const before = await all(w.c);
    const r = await readImport(`{"edicaoPorIA":true,"envio":${JSON.stringify(envio)},"entities":[null,5,"oi",[],{"id":7},{"id":"${w.lira}","fields":"solto","secrets":{"a":1},"tags":{"x":1},"customFields":5,"__proto__":{"name":"x"}},{"id":"${w.lira}","fields":{"age":61}}],"sessions":[null,{"id":"${w.s}","items":"oi","linkedIds":"nada"}],"relationships":[1,{"sourceId":"${w.lira}"}],"campaign":[]}`);
    await apply(r); const a = await all(w.c); for (const e of before.entities) expect(a.entities.find((x) => x.id === e.id)).toMatchObject({ name: e.name, summary: e.summary, image: e.image, tags: e.tags }); expect((await lira(w.c)).fields).toMatchObject({ history: 'Antiga', age: '61' }); expect(a.relationships.length).toBe(before.relationships.length);
  });
  it('informação que o app não conhece se soma às anotações e à ficha, sem tomar o lugar delas', async () => {
    const w = await world(); const r = await back({ envio: await env(w.c), entities: [{ id: w.lira, content: 'Um trecho' }], sessions: [{ id: w.s, prep: 'Chuva', duracao: '3h' }] }); await apply(r);
    expect((await db.sessions.get(w.s))!.notes).toBe('nota\nduracao: 3h'); expect(await lira(w.c)).toMatchObject({ fields: { history: 'Antiga' }, customFields: [{ label: 'Classe' }, { label: 'Texto', value: 'Um trecho' }] });
  });
  it('segredo ou item só com o id e o que mudou mantém o texto', async () => {
    const w = await world(); const r = await back({ envio: await env(w.c), entities: [{ id: w.lira, secrets: [{ id: 'sg', clueIds: [w.adaga, 'Diário queimado'] }] }], sessions: [{ id: w.s, items: [{ id: 'i1', status: 'postponed' }] }] }); expect(r.items[0].ai!.lost).toEqual([]); await apply(r);
    expect((await lira(w.c)).secrets).toMatchObject([{ text: 'É sacerdotisa\nPistas: Diário queimado', clueIds: [w.docas, w.adaga] }]); expect((await db.sessions.get(w.s))!.items).toMatchObject([{ text: 'Fogo', status: 'postponed' }]);
  });
  it('nome mudado aqui não volta quando a segunda resposta repete o antigo', async () => {
    const w = await world(); const envio = await env(w.c); await updateEntity(w.lira, { name: 'Lira Sombria' }); await updateCampaign(w.c, { name: 'Valmora II' });
    await apply(await back({ envio, entities: [{ id: w.lira, fields: { history: 'X' } }] })); await apply(await back({ envio, campaign: { name: 'Valmora' }, entities: [{ id: w.lira, name: 'Lira', summary: 'Y' }] }));
    expect(await db.entities.get(w.lira)).toMatchObject({ name: 'Lira Sombria', summary: 'Y', fields: { history: 'X' } }); expect((await db.campaigns.get(w.c))!.name).toBe('Valmora II');
  });
  it('ficha criada depois do envio: avisa na primeira vez e não na segunda', async () => {
    const w = await world(); const envio = await env(w.c); const n = await createEntity(w.c, 'character', { name: 'Novo', summary: 'Meu' }); const say = (s: string) => back({ envio, entities: [{ id: n.id, summary: s }] });
    const r = await say('A'); expect(r.items[0].ai!.both).toEqual(['Novo: Resumo']); await apply(r); expect((await say('B')).items[0].ai!.both).toEqual([]);
  });
  it('um exemplo solto depois do JSON não derruba a leitura', async () => {
    const w = await world(); const ok = `{"edicaoPorIA":true,"entities":[{"id":"${w.lira}","summary":"Z"}]}`; expect((await readImport(`${ok}\nPara outra, use { "id": ..., "fields": { ... } } e pronto`)).items[0].ai!.changes.length).toBe(1);
    await expect(readImport(`${ok}\n{ "id": "${w.miko}", "summary": oi }`)).rejects.toThrow(/não é um JSON válido/);
  });
  it('rótulo de campo próprio e lugar na linha do tempo aparecem na lista', async () => {
    const w = await world(); const ev = await createEntity(w.c, 'event', { name: 'Queda', fields: { order: '1' } }); const r = await back({ envio: await env(w.c), entities: [{ id: w.lira, customFields: [{ id: 'cf', label: 'Arquétipo', value: 'Bruxa' }] }, { id: ev.id, fields: { order: '5' } }] });
    expect(r.items[0].ai!.changes.flatMap((c) => c.parts)).toMatchObject([{ label: 'Arquétipo', before: 'Classe: Bruxa', after: 'Arquétipo: Bruxa' }, { label: 'Lugar na linha do tempo', before: '1', after: '5' }]);
  });
  it('desfazer e pedir um ajuste no que a IA criou traz a ficha inteira; ligação solta com ela é avisada', async () => {
    const w = await world(); const envio = await env(w.c); const { swapped } = await apply(await back({ envio, entities: [{ id: 'ivo', kind: 'character', name: 'Ivo', fields: { goals: 'Fugir', history: 'Longa' } }] })); await swapBack(swapped[0]);
    const link = { sourceId: 'ivo', targetId: w.lira, label: 'teme' }; const r = await back({ envio, entities: [], relationships: [link] }); expect(r.items[0].ai).toMatchObject({ links: [], lost: [{ text: 'Ligação com uma ficha que não está mais aqui' }] });
    await apply(await back({ envio, entities: [{ id: 'ivo', summary: 'Velho', fields: { goals: 'Ficar' } }], relationships: [link] })); const a = await all(w.c); expect(a.entities.find((e) => e.name === 'Ivo')).toMatchObject({ kind: 'character', summary: 'Velho', fields: { goals: 'Ficar', history: 'Longa' } }); expect(a.relationships.length).toBe(2);
  });
  it('campos próprios novos com o mesmo nome entram os dois; um só, sem id, troca o que existe', async () => {
    const w = await world(); const envio = await env(w.c); const two = { envio, entities: [{ id: w.lira, customFields: [{ label: 'Magia', value: 'Fogo' }, { label: 'Magia', value: 'Gelo' }] }] }; await apply(await back(two)); const vals = async () => (await lira(w.c)).customFields.map((f) => f.value); expect(await vals()).toEqual(['Bruxa', 'Fogo', 'Gelo']);
    expect((await back(two)).items[0].ai!.changes).toEqual([]); await apply(await back({ envio, entities: [{ id: w.lira, customFields: [{ label: 'Classe', value: 'Feiticeira' }] }] })); expect(await vals()).toEqual(['Feiticeira', 'Fogo', 'Gelo']);
  });
  it('ficha excluída em outro aparelho não passa o texto dela para a vizinha criada no mesmo instante', async () => {
    const w = await world(); const [a, b] = [await createEntity(w.c, 'organization', { name: 'A', summary: 'da A', createdAt: 5 }), await createEntity(w.c, 'organization', { name: 'B', createdAt: 5 })]; const f = JSON.parse(await aiFile(w.c)); await deleteEntity(b.id); const full = await exportCampaign(w.c); await updateEntity(a.id, { summary: 'x' });
    await commitImport(await readImport(JSON.stringify(full)), [{ how: 'swap', id: w.c }]); f.entities.find((e: any) => e.id === b.id).summary = 'texto da B'; const r = await readImport(JSON.stringify(f)); expect(r.items[0].ai).toMatchObject({ gone: ['B'], changes: [] });
  });
});
