import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { db } from './db';
import { createEntity, createMap, createSession, updateEntity } from './repo';
import { createSample } from './sample';
import { exportReadable, importFile } from './io';
import { aiExample } from '../lib/ai-guide';
import { likelyRelation } from '../lib/kinds';
import { parseLoose } from '../lib/loose-json';
import { branchPairs, pairKey } from '../lib/mindmap';

const text = JSON.stringify(aiExample());
const change = (f: (d: any) => void) => { const d = JSON.parse(text); f(d); return JSON.stringify(d); };
async function load(input: string) {
  const { ids: [id], report } = await importFile(input);
  const of = <T,>(t: { where: (k: string) => any }) => t.where('campaignId').equals(id).toArray() as Promise<T[]>;
  const entities = await of<any>(db.entities);
  return { report, entities, rels: await of<any>(db.relationships), sessions: (await of<any>(db.sessions)).sort((a, b) => a.number - b.number), by: (n: string) => entities.find((e) => e.name === n)! };
}
const lost = (r: { report: { notes: { tone: string; text: string }[] } }) => r.report.notes.filter((n) => n.tone === 'lost').map((n) => n.text);
/** o que importa na campanha, sem ids sorteados nem datas */
const shape = (r: Awaited<ReturnType<typeof load>>) => {
  const name = new Map(r.entities.map((e) => [e.id, e.name]));
  return JSON.stringify([
    r.entities.map((e) => [e.name, e.kind, e.category, e.summary, Object.entries(e.fields).map(([k, v]) => [k, name.get(v) ?? v]).sort(), name.get(e.parentId), e.secrets.map((x: any) => [x.text, x.clueIds.map((c: string) => name.get(c))])]).sort(),
    r.rels.map((x) => `${name.get(x.sourceId)}>${name.get(x.targetId)}:${x.label}`).sort(),
    r.sessions.map((s) => [s.title, s.items.map((i: any) => i.text), s.linkedIds.map((l: string) => name.get(l))]),
  ]);
};

describe('leitura tolerante', () => {
  it('crases, texto em volta, vírgula sobrando, comentário e quebra de linha no texto', () => {
    expect(parseLoose('Claro [veja]:\n```json\n{"a": [1, 2,], // oi\n "b": "x\ny\\u0041\\"", }\n```\nPronto!')).toEqual([{ a: [1, 2], b: 'x\nyA"' }]);
    expect(parseLoose('[{"a":1},]')).toEqual([[{ a: 1 }]]);
    expect(Object.getPrototypeOf(parseLoose('{"__proto__": {"x": 1},}')[0])).toBe(Object.prototype);
  });
  it('diz o que há de errado', () => {
    expect(() => parseLoose(text.slice(0, -40))).toThrow(/cortado/);
    expect(() => parseLoose('{\n"a": 1\n"b": 2}')).toThrow(/linha 3/);
    expect(() => parseLoose('oi')).toThrow(/não é um JSON/);
  });
});

describe('arquivo escrito por uma IA', () => {
  it('o modelo do guia entra inteiro, sem nenhum ajuste, com sessão e segredo ligados', async () => {
    const r = await load(text);
    expect(r.report.notes).toEqual([]);
    expect(r.sessions[0].linkedIds).toHaveLength(3);
    expect(r.by('Doran').secrets[0].clueIds).toHaveLength(3);
  });

  it('exportação do próprio app volta sem nenhuma anotação', async () => {
    const id = await createSample();
    const a = await createEntity(id, 'character', { name: 'Só', customFields: [{ id: 'x', label: 'Novo campo', value: '' }], secrets: [{ id: 's', text: '', clueIds: [], revealed: false, revealedIn: null }] });
    await updateEntity(a.id, { fields: { age: '', locationId: '' } });
    await createSession(id, { date: '', items: [{ id: 'i', kind: 'event', text: '', status: 'planned' }] });
    await createMap(id, { pins: [{ id: 'p', x: 0, y: 0, label: '', entityId: a.id, mapId: null, color: '#ffffff', note: '' }] });
    const r = await load(JSON.stringify(await exportReadable(id)));
    expect(r.report.notes).toEqual([]);
    expect(r.entities).toHaveLength(await db.entities.where('campaignId').equals(id).count());
    expect(r.rels).toHaveLength(await db.relationships.where('campaignId').equals(id).count());
    expect(r.by('Só').secrets).toHaveLength(1);
    expect(r.sessions.at(-1).items).toHaveLength(1);
  });

  const same: [string, string][] = [
    ['entre crases', '```json\n' + text + '\n```'],
    ['title, description e type', change((d) => d.entities.forEach((e: any) => { e.title = e.name; e.description = e.summary; e.type = e.kind; delete e.name; delete e.summary; delete e.kind; }))],
    ['tipos em português', change((d) => d.entities.forEach((e: any) => { e.kind = ({ event: 'Evento', organization: 'Facção', character: 'NPC', location: 'Local', item: 'Objeto', quest: 'Missão' } as any)[e.kind]; }))],
    ['tudo ligado pelo nome', change((d) => {
      const n = new Map<string, string>(d.entities.map((e: any) => [e.id, e.name]));
      const walk = (l: any[]) => l.forEach((x) => { x.id = n.get(x.id); walk(x.filhos); });
      walk(d.mapaMental.ramos); d.mapaMental.centro = n.get(d.mapaMental.centro);
      d.relationships.forEach((r: any) => { r.sourceId = n.get(r.sourceId); r.targetId = n.get(r.targetId); });
      d.sessions.forEach((s: any) => { s.entityIds = s.linkedIds.map((x: string) => n.get(x)); delete s.linkedIds; });
      d.entities.forEach((e: any) => {
        if (e.parentId) e.parentId = n.get(e.parentId);
        for (const k of Object.keys(e.fields ?? {})) if (k.endsWith('Id')) e.fields[k] = n.get(e.fields[k]);
        e.secrets?.forEach((x: any) => { x.clueIds = x.clueIds.map((c: string) => n.get(c)); });
      });
    })],
    ['uma lista por tipo', change((d) => { d.characters = d.entities.filter((e: any) => e.kind === 'character').map(({ kind, ...e }: any) => e); d.entities = d.entities.filter((e: any) => e.kind !== 'character'); })],
    ['idade em número e campo solto', change((d) => d.entities.forEach((e: any) => { if (e.fields?.age) { e.idade = 45; delete e.fields.age; } }))],
    ['objetivos e eventos separados', change((d) => d.sessions.forEach((s: any) => { s.objetivos = [s.items[0].text]; s.eventos = [s.items[1].text]; delete s.items; }))],
  ];
  it.each(same)('%s: entra igual ao original e avisa', async (_, input) => {
    const base = shape(await load(text));
    const r = await load(input);
    expect(shape(r)).toBe(base);
    expect(lost(r)).toEqual([]);
    if (!input.startsWith('```')) expect(r.report.notes.length).toBeGreaterThan(0);
  });

  it('segredo em texto, em lista ou solto não some', async () => {
    for (const v of ['traiu o rei', ['traiu o rei'], [{ texto: 'traiu o rei', pistas: ['Miko', 'uma carta queimada'] }]]) {
      const s = (await load(change((d) => { d.entities[2].secrets = v; }))).by('Doran').secrets[0];
      expect(s.text).toMatch(/^traiu o rei/);
      if (typeof v[0] === 'object') { expect(s.clueIds).toHaveLength(1); expect(s.text).toContain('uma carta queimada'); }
    }
    expect((await load(change((d) => { d.entities[2].secret = ['a', 'b']; }))).by('Doran').secret).toBe('a\nb');
  });

  it('o que o tipo não tem vira campo personalizado; texto longo não fica invisível', async () => {
    const r = await load(change((d) => { Object.assign(d.entities[2], { content: 'Nasceu no porto.', level: 7 }); d.entities[2].fields.classe = ['Guerreiro', 'Ladino']; }));
    expect(r.by('Doran').customFields.map((f: any) => [f.label, f.value])).toEqual([['classe', 'Guerreiro, Ladino'], ['level', '7']]);
    expect(r.by('Doran').fields.history).toBe('Nasceu no porto.');
    expect(lost(r)).toEqual([]);
  });

  it('o que não dá para aproveitar aparece no relatório', async () => {
    const r = await load(change((d) => {
      d.relationships.push({ sourceId: 'miko', targetId: 'fantasma', label: 'teme' });
      d.entities[1].fields.headquartersId = 'lugar nenhum';
      d.entities[3].image = 'https://exemplo.com/x.png';
      d.mapaMental.ramos[0].filhos.push({ id: 'fantasma2', nome: 'Fantasma', filhos: [] });
      d.entities[5].parentId = 'templo'; // o templo já fica em Valmora
      d.sessions[0].date = 'amanhã'; d.clima = { hoje: 'chuva' };
    }));
    expect(lost(r).sort()).toEqual([
      'Aponta para um elemento que não existe no arquivo', 'Data que não deu para ler (use AAAA-MM-DD)', 'Imagem por link não entra (só imagem dentro do arquivo)',
      'Ligação com um elemento que não existe no arquivo', 'Local dentro dele mesmo: tirei da hierarquia', 'O Grimório não tem a parte "clima"', 'Ramo do mapa mental sem elemento correspondente',
    ].sort());
    expect(r.entities).toHaveLength(8);
  });

  it('texto da linha diferente do campo da ficha vira uma ligação própria', async () => {
    const r = await load(change((d) => { d.entities[4].fields = { ownerId: 'doran' }; d.mapaMental.ramos[0].filhos[0].filhos = [{ id: 'adaga', ligacao: '→ empunha', filhos: [] }]; d.mapaMental.ramos[0].filhos[1].filhos = []; }));
    expect(r.rels.map((x) => x.label)).toContain('empunha');
    expect(r.rels.map((x) => x.label)).not.toContain('mora em'); // o campo já diz
  });

  it('arquivo de outro programa continua recusado', async () => {
    await expect(importFile('{"format":"outro","entities":[]}')).rejects.toThrow(/Grimório/);
    await expect(importFile('{"x":1}')).rejects.toThrow();
  });
});

it('ramos do mapa e sugestão de ligação', async () => {
  const id = await createSample();
  const es = await db.entities.where('campaignId').equals(id).toArray(); const rs = await db.relationships.where('campaignId').equals(id).toArray();
  const b = branchPairs(es, rs);
  expect(b.size).toBeLessThan(es.length);
  expect(b.size).toBeGreaterThanOrEqual(es.length - 3);
  expect(pairKey('b', 'a')).toBe('a|b');
  expect(likelyRelation('location', 'character')).toEqual({ label: 'mora em', swap: true });
  expect(likelyRelation('character', 'character')).toBeNull();
});
