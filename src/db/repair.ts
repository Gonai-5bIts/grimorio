import { KINDS, KIND_ORDER } from '../lib/kinds';
import { norm } from '../lib/search';
import { plural } from '../lib/format';
import { uid } from './repo';
import { EXPORT_FORMAT, EXPORT_VERSION, type EntityKind } from './types';

// Arruma um arquivo escrito por fora (em geral por uma IA) antes da validação: aceita os formatos
// parecidos com o nosso e ANOTA tudo o que mudou ou não coube. Nada some calado.
// Um arquivo exportado pelo próprio app passa por aqui sem nenhuma anotação.

export interface ImportNote { tone: 'fixed' | 'lost'; text: string; count: number; samples: string[] }
type Obj = Record<string, any>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) || (isObj(v) && !Object.keys(v).length);
const key = (s: string) => norm(s).replace(/[^a-z0-9]/g, '');
const UUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
const cut = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const KIND_WORDS: Record<EntityKind, string[]> = {
  character: ['personagem', 'personagens', 'characters', 'npc', 'npcs', 'pc', 'pj', 'pjs', 'pdm', 'vilao', 'person', 'pessoa'],
  location: ['local', 'locais', 'locations', 'place', 'places', 'lugar', 'lugares', 'cidade', 'city', 'region', 'regiao'],
  organization: ['organizacao', 'organizacoes', 'organizations', 'faction', 'factions', 'faccao', 'faccoes', 'grupo', 'group', 'guild', 'guilda', 'culto', 'cult'],
  event: ['evento', 'eventos', 'events', 'acontecimento', 'acontecimentos'],
  item: ['items', 'itens', 'objeto', 'objetos', 'object', 'objects', 'artefato', 'artefatos', 'artifact', 'artifacts'],
  quest: ['missao', 'missoes', 'quests', 'mission', 'missions', 'gancho', 'hook'],
  note: ['nota', 'notas', 'notes', 'anotacao', 'anotacoes', 'lore'],
};
export const kindOf = (v: unknown): EntityKind | null => {
  const k = typeof v === 'string' ? key(v) : '';
  return KIND_ORDER.find((x) => x === k || KIND_WORDS[x].includes(k)) ?? null;
};

/** Qualquer valor vira texto legível: número, lista (uma linha cada) ou objeto (chave: valor). */
function toText(v: unknown, sep = '\n'): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map((x) => toText(x, ', ')).filter(Boolean).join(sep);
  if (isObj(v)) {
    const main = ['text', 'texto', 'name', 'nome'].find((k) => typeof v[k] === 'string');
    if (main && Object.keys(v).length <= 2) return v[main];
    return Object.entries(v).filter(([, x]) => !empty(x)).map(([k, x]) => `${k}: ${toText(x, ', ')}`).join(sep);
  }
  return '';
}

const ENTITY_KEYS = new Set(['id', 'campaignId', 'kind', 'name', 'category', 'image', 'summary', 'fields', 'content', 'secret', 'secrets', 'customFields', 'tags', 'favorite', 'parentId', 'pos', 'createdAt', 'updatedAt']);
const SESSION_KEYS = new Set(['id', 'campaignId', 'number', 'title', 'date', 'status', 'items', 'prep', 'notes', 'summary', 'highlights', 'linkedIds', 'turns', 'createdAt', 'updatedAt']);
const ROOT_KEYS = new Set(['format', 'version', 'exportedAt', 'guiaParaIA', 'mapaMental', 'campaign', 'entities', 'relationships', 'sessions', 'maps']);
const FIELD_WORDS: Record<string, string[]> = {
  age: ['idade'], occupation: ['profissao', 'job', 'role', 'papel'], locationId: ['location', 'local', 'localizacao', 'onde'], appearance: ['aparencia'],
  personality: ['personalidade'], history: ['historia', 'background', 'backstory'], goals: ['goal', 'objetivo', 'objetivos'], motivation: ['motivacao'],
  features: ['caracteristicas'], resources: ['recursos'], headquartersId: ['headquarters', 'hq', 'sede'], when: ['quando', 'date', 'data'],
  consequences: ['consequencia', 'consequencias'], ownerId: ['owner', 'dono', 'portador'], properties: ['propriedades', 'poderes'],
  giverId: ['giver', 'questgiver', 'quemofereceu', 'contratante'], reward: ['recompensa'], steps: ['etapas', 'passos'],
};

const MAX_NAME = 300;
export function repairFile(input: unknown): { data: unknown; notes: ImportNote[] } {
  const notes: ImportNote[] = [];
  const note = (tone: ImportNote['tone'], text: string, sample = '') => {
    let n = notes.find((x) => x.tone === tone && x.text === text);
    if (!n) notes.push(n = { tone, text, count: 0, samples: [] });
    n.count++;
    if (sample && n.samples.length < 200) n.samples.push(cut(sample, 140));
  };
  // não é nosso, ou é de versão mais nova: a validação explica
  if (!isObj(input) || (input.format !== undefined && input.format !== EXPORT_FORMAT)) return { data: input, notes };
  const d: Obj = { ...input };

  /** Lê `to` por um nome parecido quando o certo não veio. */
  const alias = (o: Obj, to: string, names: string[], what: string) => {
    if (!empty(o[to])) return;
    const k = Object.keys(o).find((x) => x !== to && names.includes(key(x)) && !empty(o[x]));
    if (!k) return;
    o[to] = o[k]; delete o[k];
    note('fixed', `"${k}" foi lido como "${to}"`, what);
  };
  const text = (o: Obj, k: string, what: string, sep = '\n') => {
    if (o[k] === undefined || typeof o[k] === 'string') return;
    const had = !empty(o[k]);
    o[k] = toText(o[k], sep);
    if (had) note('fixed', 'Número ou lista virou texto', `${what}: ${cut(o[k].replace(/\n/g, ' / '))}`);
  };
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : empty(v) ? [] : [v]);

  // ---------- o arquivo ----------
  alias(d, 'campaign', ['campanha'], 'arquivo');
  alias(d, 'entities', ['elements', 'elementos', 'entidades'], 'arquivo');
  alias(d, 'relationships', ['relations', 'relacoes', 'relacionamentos', 'connections', 'conexoes', 'ligacoes', 'links'], 'arquivo');
  alias(d, 'sessions', ['sessoes'], 'arquivo');
  alias(d, 'mapaMental', ['mindmap', 'mapamental'], 'arquivo');
  // elementos separados em uma lista por tipo ("characters": [...]) voltam para a lista única
  for (const k of Object.keys(d)) {
    const kind = ROOT_KEYS.has(k) ? null : kindOf(k);
    if (!kind || !Array.isArray(d[k])) continue;
    d.entities = [...(Array.isArray(d.entities) ? d.entities : []), ...d[k].map((e: unknown) => (isObj(e) ? { ...e, kind: kindOf(e.kind) ?? kind } : e))];
    note('fixed', `A lista "${k}" entrou como elementos`, plural(d[k].length, 'item', 'itens'));
    delete d[k];
  }
  if (!Array.isArray(d.entities)) return { data: input, notes: [] }; // sem elementos não há o que importar
  if (d.format === undefined) { d.format = EXPORT_FORMAT; note('fixed', 'Faltava o "format" do arquivo'); }
  if (typeof d.version === 'string' && Number(d.version)) d.version = Number(d.version);
  if (d.version === undefined) d.version = EXPORT_VERSION;
  if (typeof d.campaign === 'string') d.campaign = { name: d.campaign };
  d.campaign = isObj(d.campaign) ? { ...d.campaign } : {};
  alias(d.campaign, 'name', ['title', 'nome', 'titulo'], 'campanha');
  alias(d.campaign, 'description', ['descricao', 'premise', 'premissa', 'summary', 'resumo'], 'campanha');
  alias(d.campaign, 'system', ['sistema'], 'campanha');
  alias(d.campaign, 'relationTypes', ['tiposdeligacao', 'tiposdeconexao'], 'campanha');
  for (const k of ['name', 'description', 'system']) text(d.campaign, k, `Campanha › ${k}`);
  if (!d.campaign.name) { d.campaign.name = 'Campanha importada'; note('fixed', 'A campanha veio sem nome'); }
  for (const k of ['relationships', 'sessions', 'maps']) {
    if (Array.isArray(d[k])) continue;
    if (!empty(d[k])) note('lost', `"${k}" precisa ser uma lista e não deu para ler`);
    d[k] = [];
  }
  for (const k of Object.keys(d)) if (!ROOT_KEYS.has(k) && !empty(d[k])) note('lost', `O Grimório não tem a parte "${k}"`);

  // ---------- elementos ----------
  const ents: Obj[] = [];
  for (const raw of d.entities as unknown[]) {
    if (!isObj(raw)) { note('lost', 'Elemento que não deu para ler', toText(raw)); continue; }
    const e = { ...raw };
    alias(e, 'name', ['title', 'nome', 'titulo'], toText(e.id) || 'elemento');
    text(e, 'name', 'Nome');
    const who = e.name || toText(e.id) || 'Sem nome';
    if (!e.name) note('fixed', 'Elemento sem nome', toText(e.id));
    alias(e, 'kind', ['type', 'tipo'], who);
    const kind = kindOf(e.kind);
    if (!kind) note('fixed', 'Tipo desconhecido: entrou como anotação', `${who}${e.kind ? ` ("${toText(e.kind)}")` : ''}`);
    else if (kind !== e.kind) note('fixed', `O tipo "${toText(e.kind)}" foi lido como "${kind}"`, who);
    e.kind = kind ?? 'note';
    if (typeof e.id === 'number') e.id = String(e.id);
    if (typeof e.id !== 'string' || !e.id) { e.id = e.name && !ents.some((x) => x.id === e.name) ? e.name : uid(); note('fixed', 'Elemento sem "id"', who); }
    ents.push(e);
  }
  const ids = new Map(ents.map((e) => [e.id as string, e]));
  const byName = new Map<string, string | null>(); // null: nome repetido, não dá para adivinhar
  const byKey = new Map<string, string | null>();
  for (const e of ents) {
    if (e.name) { const n = norm(e.name.trim()); byName.set(n, byName.has(n) ? null : e.id); }
    const k = key(e.id); byKey.set(k, byKey.has(k) ? null : e.id);
  }
  const label = (id: string) => ids.get(id)?.name || id;
  const NONE = new Set(['null', 'none', 'nenhum', 'nenhuma', 'n/a', '-']);
  /** Acha o elemento citado: pelo id, ou pelo nome quando só um elemento tem aquele nome. */
  const find = (v: unknown): string | null => {
    const s = isObj(v) ? v.id ?? v.name ?? v.nome : v;
    const t = typeof s === 'number' ? String(s) : typeof s === 'string' ? s.trim().replace(/^\[\[|\]\]$/g, '') : '';
    if (!t) return null;
    if (ids.has(t)) return t;
    return byName.get(norm(t)) ?? (key(t) ? byKey.get(key(t)) : null) ?? null;
  };
  const ref = (v: unknown, what: string): string | null => {
    if (empty(v) || (typeof v === 'string' && NONE.has(v.trim().toLowerCase()))) return null;
    const id = find(v);
    if (!id) { note('lost', 'Aponta para um elemento que não existe no arquivo', `${what}: ${cut(toText(v))}`); return null; }
    if (id !== (isObj(v) ? v.id : typeof v === 'number' ? String(v) : v)) note('fixed', 'Ligação feita pelo nome em vez do id', `${what}: ${label(id)}`);
    return id;
  };

  const sessionIds = new Map<string, string>();
  (d.sessions as unknown[]).forEach((s, i) => {
    if (!isObj(s)) return;
    const id = typeof s.id === 'string' && s.id ? s.id : typeof s.id === 'number' ? String(s.id) : '';
    if (id) sessionIds.set(id, id);
    const n = String(s.number ?? s.numero ?? i + 1);
    if (id && !sessionIds.has(n)) sessionIds.set(n, id);
  });

  for (const e of ents) {
    const def = KINDS[e.kind as EntityKind];
    const who = e.name || 'Sem nome';
    alias(e, 'summary', ['description', 'descricao', 'resumo', 'desc', 'shortdescription'], who);
    alias(e, 'category', ['type', 'tipo', 'categoria', 'subtype', 'subtipo'], who);
    alias(e, 'content', ['conteudo', 'text', 'texto', 'body'], who);
    alias(e, 'secret', ['segredo', 'gmnotes', 'dmnotes', 'notasdomestre'], who);
    alias(e, 'secrets', ['segredos'], who);
    alias(e, 'tags', ['etiquetas', 'labels'], who);
    alias(e, 'fields', ['campos', 'attributes', 'atributos'], who);
    alias(e, 'customFields', ['campospersonalizados'], who);
    alias(e, 'parentId', ['parent', 'pai', 'dentrode', 'ficaem'], who);
    alias(e, 'favorite', ['favorito'], who);
    for (const k of ['summary', 'content', 'secret']) text(e, k, `${who} › ${k}`);
    text(e, 'category', `${who} › category`, ', ');
    if (!empty(e.image) && !(typeof e.image === 'string' && e.image.startsWith('data:image/'))) note('lost', 'Imagem por link não entra (só imagem dentro do arquivo)', who);

    // campos do tipo; o que o tipo não tem vira campo personalizado
    const custom: Obj[] = [];
    for (const f of list(e.customFields)) {
      if (!isObj(f)) { custom.push({ label: 'Campo', value: toText(f) }); note('fixed', 'Campo personalizado arrumado', who); continue; }
      const c = { ...f };
      alias(c, 'label', ['name', 'nome', 'key', 'campo', 'titulo', 'rotulo'], who);
      alias(c, 'value', ['valor', 'text', 'texto', 'content'], who);
      if (empty(c.label) && c.value === undefined) { // { "Classe": "Ladino" }
        for (const [k, v] of Object.entries(f)) if (k !== 'id' && !empty(v)) custom.push({ label: k, value: toText(v, ', ') });
        note('fixed', 'Campo personalizado arrumado', who);
        continue;
      }
      text(c, 'label', who, ', '); text(c, 'value', `${who} › ${c.label}`, ', ');
      custom.push(c);
    }
    const fields: Obj = {};
    const given: [string, unknown, boolean][] = isObj(e.fields) ? Object.entries(e.fields).map(([k, v]) => [k, v, true]) : [];
    if (!isObj(e.fields) && !empty(e.fields)) {
      custom.push({ label: 'Campos', value: toText(e.fields) });
      note('fixed', '"fields" em formato diferente virou campo personalizado', who);
    }
    for (const k of Object.keys(e)) if (!ENTITY_KEYS.has(k)) { given.push([k, e[k], false]); delete e[k]; }
    for (const [k, v, inFields] of given) {
      if (empty(v)) continue;
      if (def.kind === 'event' && k === 'order' && Number.isFinite(Number(v))) { fields.order = String(v); continue; } // lugar na linha do tempo
      const f = def.fields.find((x) => x.key === k)
        ?? def.fields.find((x) => key(x.key) === key(k) || key(x.label) === key(k) || FIELD_WORDS[x.key]?.includes(key(k)));
      if (!f || !empty(fields[f.key])) {
        custom.push({ label: k, value: toText(v, ', ') });
        note('fixed', 'Campo que o tipo não tem virou campo personalizado', `${who} › ${k}`);
        continue;
      }
      if (f.key !== k) note('fixed', `"${k}" foi lido como "${f.key}"`, who);
      else if (!inFields) note('fixed', 'Campo solto foi para dentro de "fields"', `${who} › ${k}`);
      if (f.ref) {
        const id = ref(Array.isArray(v) ? v[0] : v, `${who} › ${f.label}`);
        if (id) fields[f.key] = id;
        if (Array.isArray(v)) v.slice(1).forEach((x) => note('lost', 'O campo aceita um elemento só', `${who} › ${f.label}: ${toText(x)}`));
      } else {
        const o = { v }; text(o, 'v', `${who} › ${f.label}`, f.multiline ? '\n' : ', ');
        fields[f.key] = o.v;
      }
    }
    // texto longo só aparece em anotação: nos outros tipos ficaria gravado e invisível
    if (!def.hasContent && typeof e.content === 'string' && e.content.trim()) {
      if (def.fields.some((f) => f.key === 'history') && empty(fields.history)) fields.history = e.content;
      else custom.push({ label: 'Texto', value: e.content });
      note('fixed', 'Texto longo foi para um campo da ficha (só anotação tem "content")', who);
      e.content = '';
    }
    e.fields = fields;
    e.customFields = custom;

    if (typeof e.tags === 'string') { e.tags = e.tags.split(/[,;]/).map((t: string) => t.trim()).filter(Boolean); note('fixed', 'Etiquetas em texto viraram lista', who); }
    if (Array.isArray(e.tags)) e.tags = e.tags.map((t: unknown) => toText(t, ', ').replace(/^#/, '')).filter(Boolean);

    // segredos: texto, lista de textos ou lista de objetos
    e.secrets = list(e.secrets).flatMap((x) => {
      const s: Obj = isObj(x) ? { ...x } : { text: toText(x) };
      if (!isObj(x)) note('fixed', 'Segredo em texto virou segredo da lista', `${who}: ${cut(s.text)}`);
      alias(s, 'text', ['texto', 'secret', 'segredo', 'description', 'descricao', 'content', 'name', 'nome', 'title'], who);
      alias(s, 'clueIds', ['clues', 'pistas', 'clue', 'pista'], who);
      alias(s, 'revealed', ['revelado'], who);
      text(s, 'text', `${who} › segredo`);
      const free: string[] = []; // pista escrita por extenso, que não é um elemento
      const clueIds = list(s.clueIds).flatMap((c) => {
        const id = find(c);
        if (id) { if (id !== c) note('fixed', 'Ligação feita pelo nome em vez do id', `${who} › pista: ${label(id)}`); return [id]; }
        const t = toText(c, ', ');
        if (UUID.test(t)) note('lost', 'Aponta para um elemento que não existe no arquivo', `${who} › pista`); else if (t) free.push(t);
        return [];
      });
      if (free.length) { s.text = `${s.text ?? ''}\nPistas: ${free.join('; ')}`.trim(); note('fixed', 'Pista que não é um elemento ficou no texto do segredo', `${who}: ${cut(free.join('; '))}`); }
      if (empty(s.text)) { if (isObj(x) && x.text === '') return [{ ...s, clueIds }]; if (!empty(x)) note('lost', 'Segredo sem texto', who); return []; }
      let revealedIn: string | null = null;
      if (!empty(s.revealedIn)) {
        revealedIn = sessionIds.get(toText(s.revealedIn)) ?? null;
        if (!revealedIn) note('lost', 'Segredo revelado em uma sessão que não existe no arquivo', who);
      }
      return [{ ...s, clueIds: [...new Set(clueIds)], revealed: s.revealed === true || s.revealed === 'true', revealedIn }];
    });
    e.parentId = ref(e.parentId, `${who} › fica dentro de`);
  }
  // hierarquia que dá a volta (A dentro de B dentro de A) sumiria das telas
  for (const e of ents) {
    const seen = new Set([e.id]);
    for (let p = ids.get(e.parentId); p; p = ids.get(p.parentId)) {
      if (p.id === e.id) { note('lost', 'Local dentro dele mesmo: tirei da hierarquia', `${e.name} › ${label(e.parentId)}`); e.parentId = null; break; }
      if (seen.has(p.id)) break;
      seen.add(p.id);
    }
  }
  d.entities = ents;

  // ---------- ligações ----------
  const types: Obj[] = list(d.campaign.relationTypes).flatMap((t) => {
    const o: Obj = isObj(t) ? { ...t } : { label: toText(t) };
    alias(o, 'label', ['name', 'nome', 'title', 'rotulo'], 'tipos de ligação');
    text(o, 'label', 'Tipo de ligação', ', ');
    if (typeof o.id === 'number') o.id = String(o.id);
    if (empty(o.id)) o.id = o.label;
    return o.id ? [o] : [];
  });
  d.campaign.relationTypes = types;
  d.relationships = (d.relationships as unknown[]).flatMap((x) => {
    if (!isObj(x)) { note('lost', 'Ligação que não deu para ler', toText(x)); return []; }
    const r = { ...x };
    alias(r, 'sourceId', ['source', 'from', 'origem', 'de', 'sourcename'], 'ligação');
    alias(r, 'targetId', ['target', 'to', 'destino', 'para', 'targetname'], 'ligação');
    alias(r, 'label', ['type', 'tipo', 'relation', 'relacao', 'ligacao', 'description', 'descricao', 'rotulo', 'name', 'nome'], 'ligação');
    text(r, 'label', 'Ligação', ', ');
    const typed = types.find((t) => t.id === r.typeId) ?? types.find((t) => !empty(r.typeId) && t.label && norm(t.label) === norm(toText(r.typeId)));
    if (!empty(r.typeId) && !typed) {
      const t = toText(r.typeId, ', ');
      if (UUID.test(t)) note('lost', 'Tipo de ligação que não existe no arquivo');
      else { if (empty(r.label)) r.label = t; note('fixed', 'Tipo de ligação que não existe virou texto da linha', t); }
    }
    r.typeId = typed?.id ?? null;
    const name = r.label || typed?.label || 'ligação';
    const a = find(r.sourceId); const b = find(r.targetId);
    if (!a || !b) { note('lost', 'Ligação com um elemento que não existe no arquivo', `${toText(r.sourceId) || '?'} › ${name} › ${toText(r.targetId) || '?'}`); return []; }
    if (a === b) { note('lost', 'Ligação de um elemento com ele mesmo', `${label(a)} › ${name}`); return []; }
    if (a !== r.sourceId || b !== r.targetId) note('fixed', 'Ligação feita pelo nome em vez do id', `${label(a)} › ${label(b)}`);
    return [{ ...r, sourceId: a, targetId: b }];
  });

  // ---------- sessões ----------
  d.sessions = (d.sessions as unknown[]).flatMap((x, i) => {
    if (!isObj(x)) { note('lost', 'Sessão que não deu para ler', toText(x)); return []; }
    const s = { ...x };
    alias(s, 'title', ['name', 'nome', 'titulo'], `sessão ${i + 1}`);
    text(s, 'title', 'Sessão');
    const who = s.title || `Sessão ${i + 1}`;
    alias(s, 'number', ['numero', 'sessionnumber'], who);
    alias(s, 'date', ['data'], who);
    alias(s, 'linkedIds', ['entityids', 'entities', 'elementos', 'elements', 'linked', 'links', 'vinculos', 'linkedentities', 'participants', 'participantes'], who);
    alias(s, 'items', ['itens', 'roteiro', 'agenda', 'scenes', 'cenas'], who);
    alias(s, 'prep', ['preparacao', 'preparation'], who);
    alias(s, 'notes', ['notas', 'anotacoes', 'gmnotes'], who);
    alias(s, 'summary', ['resumo', 'recap', 'description', 'descricao'], who);
    alias(s, 'highlights', ['destaques', 'acontecimentos'], who);
    if (typeof s.id === 'number') s.id = String(s.id);
    if (typeof s.number === 'string' && /^\d+$/.test(s.number.trim())) s.number = Number(s.number);
    // objetivos e eventos em listas separadas viram itens do roteiro
    const split = (names: string[], kind: string) => {
      const k = Object.keys(s).find((n) => names.includes(key(n)));
      if (!k) return [];
      const got = list(s[k]).map((it) => ({ ...(isObj(it) ? it : { text: toText(it) }), kind }));
      delete s[k];
      if (got.length) note('fixed', `"${k}" entrou no roteiro da sessão`, who);
      return got;
    };
    const items = [...list(s.items), ...split(['objectives', 'objetivos', 'goals'], 'objective'), ...split(['events', 'eventos', 'plannedevents', 'eventosplanejados'], 'event')];
    s.items = items.flatMap((it) => {
      const o: Obj = isObj(it) ? { ...it } : { text: toText(it) };
      if (!isObj(it)) note('fixed', 'Item do roteiro em texto', `${who}: ${cut(o.text)}`);
      alias(o, 'text', ['texto', 'title', 'titulo', 'name', 'nome', 'description', 'descricao'], who);
      alias(o, 'kind', ['type', 'tipo'], who);
      text(o, 'text', `${who} › item`);
      if (typeof o.kind === 'string' && ['objetivo', 'goal'].includes(key(o.kind))) o.kind = 'objective';
      if (o.status !== undefined) o.status = ['done', 'feito', 'realizado', 'completed', 'concluido'].includes(key(toText(o.status))) ? 'done' : ['postponed', 'adiado'].includes(key(toText(o.status))) ? 'postponed' : 'planned';
      if (empty(o.text)) { if (isObj(it) && it.text === '') return [o]; note('lost', 'Item do roteiro sem texto', who); return []; }
      return [o];
    });
    for (const k of ['prep', 'notes', 'summary', 'highlights']) text(s, k, `${who} › ${k}`);
    if (!empty(s.date)) {
      const m = /^(\d{4}-\d{2}-\d{2})/.exec(toText(s.date)); const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(toText(s.date));
      const day = m ? m[1] : br ? `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}` : '';
      if (day && !Number.isNaN(Date.parse(day))) { if (day !== s.date) note('fixed', 'Data da sessão arrumada', `${who}: ${day}`); s.date = day; }
      else { note('lost', 'Data que não deu para ler (use AAAA-MM-DD)', `${who}: ${toText(s.date)}`); s.date = ''; }
    }
    if (s.status !== undefined && s.status !== 'done' && s.status !== 'planned') s.status = ['jogada', 'played', 'completed', 'concluida', 'realizada', 'finished'].includes(key(toText(s.status))) ? 'done' : 'planned';
    s.linkedIds = [...new Set(list(typeof s.linkedIds === 'string' ? s.linkedIds.split(/[,;]/) : s.linkedIds).map((v) => ref(v, who)).filter((v): v is string => !!v))];
    for (const k of Object.keys(s)) {
      if (SESSION_KEYS.has(k) || empty(s[k])) continue;
      s.notes = `${s.notes ?? ''}${s.notes ? '\n' : ''}${k}: ${toText(s[k], ', ')}`;
      note('fixed', 'Parte que a sessão não tem foi para as anotações dela', `${who} › ${k}`);
    }
    return [s];
  });

  // ---------- mapas de imagem ----------
  d.maps = (d.maps as unknown[]).filter(isObj).map((x) => {
    const m = { ...x }; const who = toText(m.name) || 'Mapa';
    m.locationId = ref(m.locationId, `Mapa ${who}`);
    m.pins = list(m.pins).filter(isObj).map((p) => ({ ...p, entityId: ref(p.entityId, `Mapa ${who} › marcador`) }));
    return m;
  });

  // ---------- mapa mental ----------
  if (isObj(d.mapaMental)) {
    const t = { ...d.mapaMental };
    alias(t, 'centro', ['center', 'root', 'raiz', 'central'], 'mapa mental');
    alias(t, 'ramos', ['branches', 'filhos', 'children', 'nodes'], 'mapa mental');
    if (empty(t.ramos) && isObj(t.centro)) t.ramos = t.centro.filhos ?? t.centro.ramos ?? t.centro.children;
    // nó de um elemento que não existe: sai, e o que pendia dele sobe um nível
    const walk = (v: unknown, depth: number): Obj[] => list(depth > 60 ? [] : v).flatMap((x) => {
      const n: Obj = isObj(x) ? { ...x } : { id: x };
      alias(n, 'filhos', ['children', 'ramos', 'branches'], 'mapa mental');
      alias(n, 'ligacao', ['label', 'link', 'relation', 'relacao'], 'mapa mental');
      text(n, 'ligacao', 'Mapa mental', ', ');
      const kids = walk(n.filhos, depth + 1);
      const id = find(n.id) ?? find(n.nome ?? n.name);
      if (!id) { note('lost', 'Ramo do mapa mental sem elemento correspondente', toText(n.nome ?? n.name ?? n.id)); return kids; }
      if (id !== n.id) note('fixed', 'Ligação feita pelo nome em vez do id', `Mapa mental › ${label(id)}`);
      return [{ id, ligacao: n.ligacao ?? '', filhos: kids }];
    });
    t.centro = ref(t.centro, 'Centro do mapa mental');
    t.ramos = walk(t.ramos, 0);
    t.soltos = walk(t.soltos, 0);
    d.mapaMental = t;
  } else if (!empty(d.mapaMental)) note('lost', '"mapaMental" em formato que não deu para ler');

  // um nome de milhares de letras seguidas trava o desenho da tela inicial, e aí nem dá para excluir a campanha
  const short = (o: Obj, k: string) => {
    if (typeof o[k] !== 'string' || o[k].length <= MAX_NAME) return;
    note('fixed', `Nome comprido demais foi cortado em ${MAX_NAME} letras`, o[k]);
    o[k] = `${[...o[k].slice(0, MAX_NAME * 2)].slice(0, MAX_NAME - 1).join('')}…`;
  };
  short(d.campaign, 'name');
  for (const [part, k] of [['entities', 'name'], ['sessions', 'title'], ['maps', 'name']] as const) (d[part] as Obj[]).forEach((o) => short(o, k));

  notes.sort((a, b) => Number(b.tone === 'lost') - Number(a.tone === 'lost') || b.count - a.count);
  return { data: d, notes };
}
