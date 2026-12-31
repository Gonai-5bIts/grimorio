import { aiEditGuide } from '../lib/ai-guide';
import { KINDS, KIND_ORDER } from '../lib/kinds';
import { secretsOf } from '../lib/links';
import { norm } from '../lib/search';
import { kindOf, repairFile, type ImportNote } from './repair';
import { uid } from './repo';
import { EXPORT_FORMAT, EXPORT_VERSION, type AiSend, type CampaignExport, type Entity, type EntityKind, type Id, type Session } from './types';

// Ida e volta com uma IA. Na ida, um arquivo só com os textos: sem imagens, mapas nem posições. Na volta, ela manda
// só o que mudou ou criou, e isso é encaixado na campanha daqui. A regra que protege tudo: o que não veio continua
// como está. Uma resposta incompleta, ou sem uma ficha, nunca apaga nada.

type Obj = Record<string, any>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const blank = (v: unknown) => v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && !v.length) || (isObj(v) && !Object.keys(v).length);
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const eq = (a: unknown, b: unknown) => (blank(a) && blank(b)) || same(a, b);
const lean = (o: Obj) => Object.fromEntries(Object.entries(o).filter(([, v]) => !blank(v)));
const objs = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : []);

/** Veio algo diferente do que saiu? */
const differs = (x: Obj, sent: Obj) => Object.entries(x).some(([k, v]) => !blank(v) && !same(v, sent[k]));

/** Marca do arquivo. `envio`: o registro de como a campanha estava ao sair. */
export const AI_MARK = 'edicaoPorIA';

const ENTITY_TEXT = ['name', 'category', 'summary', 'content', 'secret'] as const;
const SESSION_TEXT = ['title', 'date', 'prep', 'summary', 'highlights', 'notes'] as const;
const slimEntity = (e: Entity) => lean({
  id: e.id, kind: e.kind, ...Object.fromEntries(ENTITY_TEXT.map((k) => [k, e[k]])), tags: e.tags, parentId: e.parentId, fields: lean(e.fields),
  customFields: e.customFields.map((f) => lean({ id: f.id, label: f.label, value: f.value })),
  secrets: secretsOf(e).map((x) => lean({ id: x.id, text: x.text, clueIds: x.clueIds })),
});
const slimSession = (s: Session) => lean({
  id: s.id, number: s.number, status: s.status, ...Object.fromEntries(SESSION_TEXT.map((k) => [k, s[k]])),
  items: s.items.map((x) => lean({ id: x.id, kind: x.kind, text: x.text, status: x.status })), linkedIds: s.linkedIds,
});

/** O texto do arquivo para a IA: um registro por linha, para ela gastar pouco espaço lendo. */
export function lightText(d: CampaignExport, envio: Id | null): string {
  const c = d.campaign;
  const rows = (list: Obj[]) => (list.length ? `[\n${list.map((x) => JSON.stringify(x)).join(',\n')}\n]` : '[]');
  const parts: [string, string][] = [
    ['format', JSON.stringify(EXPORT_FORMAT)], ['version', String(EXPORT_VERSION)], [AI_MARK, 'true'], ['envio', JSON.stringify(envio)],
    ['guiaParaIA', JSON.stringify(aiEditGuide(), null, 1)],
    ['campaign', JSON.stringify(lean({ id: c.id, name: c.name, description: c.description, system: c.system, relationTypes: c.relationTypes.map((t) => ({ id: t.id, label: t.label })) }))],
    ['entities', rows(d.entities.map(slimEntity))],
    ['relationships', rows(d.relationships.map((r) => lean({ id: r.id, sourceId: r.sourceId, targetId: r.targetId, typeId: r.typeId, label: r.label })))],
    ['sessions', rows(d.sessions.map(slimSession))],
  ];
  return `{\n${parts.map(([k, v]) => `"${k}": ${v}`).join(',\n')}\n}\n`;
}

const CARD_LISTS = new Set(['tags', 'secrets', 'segredos', 'customFields', 'fields', 'campos', 'items', 'linkedIds']);
/** Uma IA às vezes devolve só as fichas, sem o resto do arquivo em volta. */
export function wrapLoose(parsed: unknown): unknown {
  const card = (x: unknown) => isObj(x) && (typeof x.id === 'string' || !!kindOf(x.kind)) && (x.kind || x.fields || x.name || x.summary || x.secrets || x.content)
    && !Object.entries(x).some(([k, v]) => !CARD_LISTS.has(k) && (isObj(v) || (Array.isArray(v) && (v.some(isObj) || !!kindOf(k))))); // com outras listas dentro, é um arquivo inteiro
  if (Array.isArray(parsed) && parsed.length && parsed.every(card)) return { entities: parsed };
  return card(parsed) ? { entities: [parsed] } : parsed;
}

const word = (k: string) => norm(k).replace(/[^a-z]/g, '');
const ROOT: Record<string, string[]> = {
  entities: ['entities', 'elements', 'elementos', 'entidades'], sessions: ['sessions', 'sessoes'], campaign: ['campaign', 'campanha'],
  relationships: ['relationships', 'relations', 'relacoes', 'relacionamentos', 'connections', 'conexoes', 'ligacoes', 'links'],
};
/** As partes do arquivo sob o nome certo, com as fichas numa lista só. */
function rootOf(x: Obj): Obj {
  const out: Obj = { entities: [], sessions: [], relationships: [], campaign: {} };
  for (const [k, v] of Object.entries(x)) {
    const to = Object.keys(ROOT).find((r) => ROOT[r].includes(word(k))); const kind = to ? null : kindOf(k);
    if (to === 'campaign') { if (isObj(v)) out.campaign = { ...v }; } else if (to) { if (Array.isArray(v)) out[to].push(...v); }
    else if (kind && Array.isArray(v)) out.entities.push(...v.map((e) => (isObj(e) ? { ...e, kind: kindOf(e.kind) ?? kind } : e)));
    else out[k] = v;
  }
  return out;
}
/** A resposta veio em pedaços: um arquivo só. */
export function joinParts(parts: Obj[]): Obj {
  if (parts.length === 1) return parts[0];
  const all = parts.map(rootOf); const types = all.flatMap((x) => (Array.isArray(x.campaign.relationTypes) ? x.campaign.relationTypes : []));
  return { ...Object.assign({}, ...all), ...Object.fromEntries(['entities', 'sessions', 'relationships'].map((k) => [k, all.flatMap((x) => x[k])])), campaign: { ...Object.assign({}, ...all.map((x) => x.campaign)), ...(types.length ? { relationTypes: types } : {}) } };
}

const idOf = (x: Obj) => (typeof x.id === 'number' ? String(x.id) : typeof x.id === 'string' ? x.id.trim() : '');
export const idsIn = (x: Obj): Id[] => { const r = rootOf(x); return [...objs(r.entities), ...objs(r.sessions)].map(idOf).filter(Boolean); };
/** Só a volta deste caminho não traz datas: o arquivo completo sempre traz. */
export const looksPartial = (x: Obj) => { const r = rootOf(x); return x[AI_MARK] === true || ![...objs(r.entities), ...objs(r.sessions)].some((e) => 'createdAt' in e); };

export interface AiPart { label: string; before: string; after: string; shorter: boolean }
export interface AiChange { id: Id; name: string; kind: EntityKind | 'session' | 'campaign'; isNew: boolean; parts: AiPart[] }
export interface AiLink { before: string; after: string }
export interface AiEdit {
  changes: AiChange[]; links: AiLink[]; types: string[];
  /** a pessoa e a IA mexeram no mesmo lugar */ both: string[]; /** a IA mexeu no que foi excluído aqui */ gone: string[];
  /** itens novos parecidos com um que já existe */ near: string[]; /** sem a cópia do envio não dá para saber quem mudou o quê */ blind: boolean; lost: ImportNote[];
}

/** Só os textos: é o que se guarda de cada envio. */
export const textOnly = (d: CampaignExport): CampaignExport => {
  const { coverImage: _, versions: __, ...campaign } = d.campaign;
  return { ...d, campaign, maps: [], entities: d.entities.map((e) => ({ ...e, image: '' })) };
};
export const newSend = (id: Id, campaignId: Id, d: CampaignExport): AiSend => { const orig = textOnly(d); return { id, campaignId, createdAt: Date.now(), orig, view: orig, ids: [] }; };

type Ids = Map<string, string>; // "e:" ficha, "s:" sessão, "r:" ligação, "t:" tipo de ligação, "x:" item de uma lista
const REFS = new Set(KIND_ORDER.flatMap((k) => KINDS[k].fields.filter((f) => f.ref).map((f) => f.key)));
/** Troca os ids, e só eles: um texto igual a um id fica como está. Uma ligação com o que saiu daqui (id vazio) sai junto. */
function reId<T extends Obj>(d: T, ids: Ids): T {
  const e = (v: any) => ids.get(`e:${v}`) ?? v; const s = (v: any) => ids.get(`s:${v}`) ?? v; const x = (v: any) => ids.get(`x:${v}`) ?? v;
  const refs = (l: any) => (Array.isArray(l) ? [...new Set(l.map(e).filter(Boolean))] : l);
  const walk = (l: any, depth = 0): Obj[] => (depth > 60 ? [] : objs(l).flatMap((n) => { const id = e(n.id); const filhos = walk(n.filhos, depth + 1); return id ? [{ ...n, id, filhos }] : filhos; }));
  const tree = d.mapaMental;
  return {
    ...d, ...(isObj(tree) ? { mapaMental: { ...tree, posicoes: 'manter', centro: e(tree.centro) || null, ramos: walk(tree.ramos), soltos: walk(tree.soltos) } } : {}),
    campaign: { ...d.campaign, relationTypes: objs(d.campaign.relationTypes).map((t) => ({ ...t, id: ids.get(`t:${t.id}`) ?? t.id })) },
    entities: objs(d.entities).map((n) => ({
      ...n, id: e(n.id), parentId: e(n.parentId) || null, fields: Object.fromEntries(Object.entries(n.fields ?? {}).map(([k, v]) => [k, REFS.has(k) ? e(v) : v])),
      customFields: objs(n.customFields).map((f) => ({ ...f, id: x(f.id) })), secrets: objs(n.secrets).map((y) => ({ ...y, id: x(y.id), clueIds: refs(y.clueIds), revealedIn: s(y.revealedIn) || null })),
    })),
    sessions: objs(d.sessions).map((n) => ({ ...n, id: s(n.id), linkedIds: refs(n.linkedIds), items: objs(n.items).map((y) => ({ ...y, id: x(y.id) })) })),
    relationships: objs(d.relationships).map((r) => ({ ...r, id: ids.get(`r:${r.id}`) ?? r.id, sourceId: e(r.sourceId), targetId: e(r.targetId), typeId: r.typeId ? ids.get(`t:${r.typeId}`) ?? r.typeId : null })).filter((r) => r.sourceId && r.targetId),
  };
}
const pairOf = (r: Obj) => [r.sourceId, r.targetId, r.typeId || '', r.label || ''].join('|');
const only = <T,>(l: T[]) => (l.length === 1 ? l[0] : undefined);

/** Depois do envio a campanha pode ter sido trocada por outro arquivo, e aí as mesmas fichas têm ids novos aqui. */
function realign(send: AiSend, here: CampaignExport): AiSend {
  const ids: Ids = new Map(send.ids); const was = send.view;
  const pair = (key: string, old: Obj[], now: Obj[], tests: ((a: Obj, b: Obj) => boolean)[]) => {
    const has = new Set(now.map((x) => x.id)); const had = new Set(old.map((x) => x.id));
    // cada ficha daqui serve a uma só, e o sinal mais forte escolhe primeiro
    let free = now.filter((x) => !had.has(x.id)); let left = old.filter((o) => !has.has(o.id));
    for (const test of tests) for (const o of [...left]) {
      const m = only(free.filter((n) => test(o, n))); if (!m || left.filter((y) => test(y, m)).length > 1) continue;
      free = free.filter((y) => y !== m); left = left.filter((y) => y !== o);
      for (const [k, v] of ids) if (k.startsWith(key) && v === o.id) ids.set(k, m.id);
      ids.set(key + o.id, m.id);
    }
  };
  const name = (k: string) => (a: Obj, b: Obj) => !!a[k] && norm(String(a[k]).trim()) === norm(String(b[k] ?? '').trim());
  pair('t:', was.campaign.relationTypes, here.campaign.relationTypes, [name('label')]);
  pair('e:', was.entities, here.entities, [(a, b) => a.kind === b.kind && a.createdAt === b.createdAt && name('name')(a, b), (a, b) => a.kind === b.kind && a.createdAt === b.createdAt, (a, b) => a.kind === b.kind && name('name')(a, b)]);
  pair('s:', was.sessions, here.sessions, [(a, b) => a.createdAt === b.createdAt && a.number === b.number, (a, b) => a.createdAt === b.createdAt]);
  const inner = (old: Obj[], now: Obj[], key: string, list: string, text: string) => { const n = new Map(now.map((x) => [x.id, x])); for (const o of old) { const m = n.get(ids.get(key + o.id) ?? o.id); if (m) pair('x:', o[list] ?? [], m[list] ?? [], [name(text)]); } };
  inner(was.entities, here.entities, 'e:', 'secrets', 'text'); inner(was.entities, here.entities, 'e:', 'customFields', 'label'); inner(was.sessions, here.sessions, 's:', 'items', 'text');
  if (ids.size === send.ids.length) return send;
  const moved = reId(was, ids); const rel = new Map(here.relationships.map((r) => [pairOf(r), r.id])); const live = new Set(here.relationships.map((r) => r.id));
  for (const r of moved.relationships) if (!live.has(r.id) && rel.has(pairOf(r))) ids.set(`r:${r.id}`, rel.get(pairOf(r))!);
  return { ...send, ids: [...ids], orig: reId(send.orig, ids), view: reId(was, ids) };
}

const STATUS = /^(plan|done|jogad|played|complet|conclu|realiz|finish|feit|postpon|adiad)/;
/** Entende o que a IA mandou, com a campanha daqui de referência: quem é cada ficha, a quem cada ligação aponta, e o que não dá para ler. */
function readReply(raw: Obj, here: CampaignExport, send: AiSend | null, ids: Ids) {
  const gone: string[] = []; const x = rootOf(raw); for (const k of [AI_MARK, 'envio', 'maps']) delete x[k];
  const hereE = new Map(here.entities.map((e) => [e.id, e])); const hereS = new Map(here.sessions.map((s) => [s.id, s])); const hereR = new Map(here.relationships.map((r) => [r.id, r]));
  const sentE = new Map(send?.orig.entities.map((e) => [e.id, e])); const sentS = new Map(send?.orig.sessions.map((s) => [s.id, s]));
  // o que a IA criou numa resposta anterior e já não está aqui (a pessoa desfez ou excluiu): se ela mexe de novo, volta inteiro
  const madeE = new Map(send?.view.entities.filter((e) => !hereE.has(e.id) && !sentE.has(e.id)).map((e) => [e.id, e])); const madeS = new Map(send?.view.sessions.filter((s) => !hereS.has(s.id) && !sentS.has(s.id)).map((s) => [s.id, s]));
  const nameOf = (e: Obj, ...more: string[]) => { const v = ['name', 'nome', 'title', 'titulo', ...more].map((k) => e[k]).find((y) => typeof y === 'string' && y.trim()); return v ? norm(String(v).trim()) : ''; };

  // o que falta na resposta e o conserto precisa ver é emprestado daqui; depois sai, para não contar como escrito pela IA
  const lent: ((reply: Obj) => void)[] = [];
  const lend = (part: 'entities' | 'sessions' | 'relationships', id: Id, k: string, v: unknown) => lent.push((r) => { for (const y of r[part]) if (y.id === id && eq(y[k], v)) delete y[k]; });
  /** Um segredo ou item só com o id e o que mudou: o texto dele é o daqui. */
  const lendText = (part: 'entities' | 'sessions', list: 'secrets' | 'items', id: Id, l: unknown, now: Obj[]) => (Array.isArray(l) ? l.map((y) => {
    const me = isObj(y) && !['text', 'texto', 'title', 'titulo', 'name', 'nome', 'description', 'descricao', 'content', 'secret', 'segredo'].some((k) => !blank(y[k])) ? now.find((z) => z.id === (ids.get(`x:${idOf(y)}`) ?? idOf(y))) : undefined;
    if (!me) return y;
    lent.push((r) => { for (const o of r[part]) if (o.id === id) for (const z of o[list]) if (z.id === me.id && z.text === me.text) delete z.text; });
    return { ...y, text: me.text };
  }) : l);
  const has = (o: unknown, re: RegExp) => isObj(o) && Object.entries(o).some(([k, v]) => re.test(word(k)) && !blank(v));

  // fichas
  const seen = new Set(objs(x.entities).map((e) => ids.get(`e:${idOf(e)}`) ?? idOf(e)));
  x.entities = (x.entities as unknown[]).flatMap((e) => {
    if (!isObj(e)) return [e];
    const own = idOf(e); let id = ids.get(`e:${own}`) ?? own; const kind = kindOf(e.kind ?? e.type ?? e.tipo); let h = hereE.get(id);
    if (!h && sentE.has(id)) { if (differs(e, slimEntity(sentE.get(id)!))) gone.push(sentE.get(id)!.name); ids.set(`e:${own}`, ''); return []; }
    if (!h && nameOf(e)) { // veio com outro id, ou sem nenhum: vale o nome
      const m = only(here.entities.filter((y) => norm(y.name.trim()) === nameOf(e) && (!kind || y.kind === kind)));
      if (m && !seen.has(m.id)) { h = m; id = m.id; seen.add(id); if (own) ids.set(`e:${own}`, id); }
    }
    const { image: _, pos: __, ...rest } = e;
    if (!h) { const m = madeE.get(id); if (m) return [{ ...slimEntity(m), ...lean(rest), id: own, fields: { ...lean(m.fields), ...(isObj(rest.fields) ? lean(rest.fields) : {}) } }]; }
    if (!h) return [{ ...rest, ...(own ? { id: own } : {}) }];
    if (!nameOf(e)) lend('entities', h.id, 'name', h.name);
    for (const k of ['secrets', 'segredos']) if (rest[k]) rest[k] = lendText('entities', 'secrets', h.id, rest[k], h.secrets ?? []);
    // texto longo numa ficha que não é anotação iria para a História: se ela já tem uma, vira campo próprio
    const history = h.fields.history; const past = /^(history|historia|background|backstory)$/; const f = rest.fields ?? {};
    if (history && !KINDS[h.kind].hasContent && isObj(f) && has(rest, /^(content|conteudo|text|texto|body)$/) && !has(rest, past) && !has(f, past)) {
      rest.fields = { ...f, history }; lent.push((r) => { for (const y of r.entities) if (y.id === h!.id && y.fields.history === history) delete y.fields.history; });
    }
    const same = !!nameOf(e) && nameOf(e) === norm(h.name.trim());
    for (const k of ['nome', 'title', 'titulo', 'tipo', 'type']) delete rest[k];
    return [{ ...rest, id: own || id, kind: h.kind, name: same || !nameOf(e) ? h.name : e.name ?? e.nome ?? e.title ?? e.titulo }];
  });
  // os que não vieram entram só para as ligações acharem a quem apontam, inclusive pelos nomes que a IA usou antes
  const own = new Set(objs(x.entities).map(idOf)); const stubs: Obj[] = [];
  const stub = (id: string, kind: string, name: string) => { if (id && !own.has(id)) { own.add(id); stubs.push({ id, kind, name }); } };
  const cards = new Set(objs(x.entities).map((e) => ids.get(`e:${idOf(e)}`) ?? idOf(e)));
  for (const e of here.entities) stub(e.id, e.kind, cards.has(e.id) ? e.id : e.name || e.id);
  const lostIds = new Set<string>([...sentE.values(), ...madeE.values()].filter((e) => !hereE.has(e.id) && !cards.has(e.id)).map((e) => e.id));
  for (const id of lostIds) { ids.set(`e:${id}`, ''); stub(id, 'note', id); }
  for (const [k, v] of [...ids]) if (k.startsWith('e:')) { if (lostIds.has(v)) ids.set(k, ''); stub(k.slice(2), 'note', k.slice(2)); }
  x.entities.push(...stubs); const ghost = new Set(stubs.map((s) => s.id));

  // sessões
  let last = Math.max(0, ...here.sessions.map((s) => s.number)); const used = new Set(here.sessions.map((s) => s.number)); const known = new Map<Obj, Id>();
  x.sessions = (x.sessions as unknown[]).flatMap((s) => {
    if (!isObj(s)) return [s];
    const mine = idOf(s); const id = ids.get(`s:${mine}`) ?? mine; const made = madeS.get(id); const n = Number(s.number ?? s.numero ?? made?.number); const out: Obj = made ? { ...slimSession(made), ...lean(s) } : { ...s };
    let h = hereS.get(id);
    if (!h && sentS.has(id)) { if (differs(s, slimSession(sentS.get(id)!))) gone.push(sentS.get(id)!.title); return []; }
    if (!h) h = here.sessions.find((y) => y.number === n && (!mine || !nameOf(s) || nameOf(s) === norm(y.title.trim())));
    if (typeof s.status === 'string' && !STATUS.test(norm(s.status.trim()))) delete out.status;
    if (Array.isArray(s.items)) out.items = s.items.map((y: unknown) => (isObj(y) && typeof y.status === 'string' && !STATUS.test(norm(y.status.trim())) ? { ...y, status: undefined } : y));
    out.id = h?.id ?? (mine && ids.get(`s:${mine}`)) ?? uid(); if (!out.id) out.id = uid(); if (mine) ids.set(`s:${mine}`, out.id);
    if (h) {
      if (h.notes && !has(s, /^(notes|notas|anotacoes|gmnotes)$/)) { out.notes = h.notes; lend('sessions', h.id, 'notes', h.notes); }
      if (Array.isArray(out.items)) out.items = lendText('sessions', 'items', h.id, out.items, h.items);
    }
    if (h) out.number = h.number; else if (!Number.isInteger(n) || n < 1 || used.has(n)) out.number = ++last; else { out.number = n; last = Math.max(last, n); }
    used.add(out.number); known.set(out, out.id); return [out];
  });

  // tipos de ligação e ligações
  const types = here.campaign.relationTypes; const label = (t: Obj) => norm(String(t.label ?? t.name ?? t.nome ?? '').trim()); const freshT: Obj[] = [];
  for (const t of Array.isArray(x.campaign.relationTypes) ? x.campaign.relationTypes : []) {
    const o: Obj = isObj(t) ? t : { label: String(t) }; const id = idOf(o) || label(o); if (!label(o) || types.some((y) => y.id === id)) continue;
    const twin = [...types, ...freshT].find((y) => label(y) === label(o)); if (twin) { ids.set(`t:${id}`, twin.id); continue; }
    if (send?.orig.campaign.relationTypes.some((y) => y.id === id)) continue;
    const nid = uid(); ids.set(`t:${id}`, nid); freshT.push({ color: '#a8a296', ...o, label: String(o.label ?? o.name ?? o.nome), id: nid });
  }
  x.campaign = { ...x.campaign, relationTypes: [...types, ...freshT] };
  if (blank(x.campaign.name) && blank(x.campaign.nome) && blank(x.campaign.title)) { x.campaign.name = here.campaign.name; lent.push((r) => { delete r.campaign.name; }); }
  x.relationships = (x.relationships as unknown[]).map((r) => {
    if (!isObj(r)) return r;
    const h = hereR.get(ids.get(`r:${idOf(r)}`) ?? idOf(r)); const filled = h ? { ...r, sourceId: r.sourceId || h.sourceId, targetId: r.targetId || h.targetId, typeId: blank(r.typeId) ? h.typeId : r.typeId } : { ...r };
    if (h) for (const k of ['sourceId', 'targetId', 'typeId'] as const) if (blank(r[k])) lend('relationships', h.id, k, h[k]);
    return typeof filled.typeId === 'string' ? { ...filled, typeId: ids.get(`t:${filled.typeId}`) ?? filled.typeId } : filled;
  });

  const { data, notes } = repairFile({ ...x, format: EXPORT_FORMAT, version: EXPORT_VERSION }); const d = data as Obj;
  d.entities = objs(d.entities).filter((e) => !ghost.has(e.id));
  for (const e of d.entities) if (!hereE.has(ids.get(`e:${e.id}`) ?? e.id) && !ids.get(`e:${e.id}`)) ids.set(`e:${e.id}`, uid());
  for (const r of objs(d.relationships)) { const id = idOf(r); if (!id) r.id = uid(); else if (!hereR.has(ids.get(`r:${id}`) ?? id) && !send?.orig.relationships.some((y) => y.id === id) && !ids.has(`r:${id}`)) ids.set(`r:${id}`, uid()); }
  const reply = reId(d, ids);
  const kept = new Set(reply.relationships.map((r: Obj) => r.id)); const cutOff = objs(d.relationships).filter((r) => !kept.has(ids.get(`r:${r.id}`) ?? r.id) && !send?.orig.relationships.some((y) => y.id === r.id));
  if (cutOff.length) notes.push({ tone: 'lost', text: 'Ligação com uma ficha que não está mais aqui', count: cutOff.length, samples: cutOff.map((r) => r.label || '').filter(Boolean) });
  for (const e of reply.entities) e.tags = Array.isArray(e.tags) ? e.tags.filter((y: unknown) => typeof y === 'string') : [];
  for (const l of [...reply.entities.flatMap((e: Obj) => [e.secrets, e.customFields]), ...reply.sessions.map((s: Obj) => s.items)]) for (const y of l) y.id = idOf(y) || uid();
  for (const f of lent) f(reply);
  return { reply, notes, gone };
}

const words = (s: unknown) => new Set(norm(String(s ?? '')).split(/[^a-z0-9]+/).filter((w) => w.length > 3));
const alike = (a: unknown, b: unknown) => { const x = words(a); const y = words(b); const n = [...x].filter((w) => y.has(w)).length; return n >= 3 && n >= Math.min(x.size, y.size) * 0.5; };

/** Junta a resposta, já entendida, com uma campanha. `send`: como ela estava ao sair (`orig`) e o que a IA já escreveu desde então (`view`). */
function blend(reply: Obj, here: CampaignExport, send: AiSend | null) {
  const both = new Set<string>(); const near = new Set<string>();
  const index = (l?: Obj[]) => new Map((l ?? []).map((y) => [y.id as string, y]));
  /** Vazio não apaga, e repetir o que já estava na conversa não é mudança. `now`: com o que esta mesma resposta já mudou. */
  const wrote = (v: unknown, now: unknown, h: unknown, o: unknown, w: unknown, where: string) => {
    if (blank(v) || eq(v, now)) return now;
    if (send && !blank(w) && eq(v, w) && !(eq(h, o) && !eq(w, o))) return now; // eco; a não ser que a pessoa tenha voltado atrás no que a IA fez
    if (send && !eq(h, w) && !eq(h, o)) both.add(where);
    return v;
  };
  /** Lista de coisas com id: as daqui ficam, mudadas ou não, e as novas entram no fim. */
  const join = (list: Obj[], now: Obj[], h: Obj[], o: Obj[] | undefined, w: Obj[] | undefined, text: string, where: string, more: string[] = []) => {
    const out = now.map((y) => ({ ...y })); const old = new Set(now.map((y) => y.id)); const used = new Set(objs(list).map((y) => y.id));
    const twin = (a: Obj, b: Obj) => [text, ...more].every((k) => eq(a[k], b[k]));
    /** Sem o id: vale o mesmo texto. Campo próprio pode ter nome repetido, e aí só casa se não houver dúvida. */
    const match = (y: Obj) => {
      const l = blank(y[text]) ? [] : out.filter((z) => old.has(z.id) && !used.has(z.id) && z[text] === y[text]);
      if (text === 'text') return l[0];
      return l.find((z) => twin(z, y)) ?? (l.length === 1 && objs(list).filter((z) => z[text] === y[text] && !old.has(z.id)).length === 1 ? l[0] : undefined);
    };
    for (const y of objs(list)) {
      const me = out.find((z) => z.id === y.id) ?? match(y); if (me) used.add(me.id); else if (out.some((z) => !old.has(z.id) && twin(z, y))) continue;
      if (!me) { if (!o?.some((z) => z.id === y.id) && !blank(y[text])) { if (text === 'text' && h.some((z) => alike(z.text, y.text))) near.add(where); out.push(y); } continue; } // saiu daqui depois do envio: não volta
      const [a, b, c] = [h, o, w].map((l) => l?.find((z) => z.id === me.id));
      for (const k of [text, ...more]) me[k] = k === 'clueIds' ? [...new Set([...(me[k] ?? []), ...(y[k] ?? []).filter((z: Id) => !b?.[k]?.includes(z))])] : wrote(y[k], me[k], a?.[k], b?.[k], c?.[k], where);
    }
    return out;
  };
  const union = (v: unknown, now: string[], o?: string[]) => (Array.isArray(v) ? [...now, ...new Set(v.filter((y) => typeof y === 'string' && !now.includes(y) && !o?.includes(y)))] : now);

  const E = index(here.entities); const oE = index(send?.orig.entities); const wE = index(send?.view.entities); const doneE = new Map<string, Obj>(E);
  for (const e of objs(reply.entities)) {
    const now = doneE.get(e.id); if (!now) { doneE.set(e.id, { ...e, secrets: objs(e.secrets).filter((y) => !blank(y.text)) }); continue; }
    const h = E.get(e.id) ?? now; const o = oE.get(e.id); const w = wE.get(e.id); const out: Obj = { ...now, tags: union(e.tags, now.tags ?? [], o?.tags) };
    const put = (k: string, label: string) => wrote(e[k], now[k], h[k], o?.[k], w?.[k], `${h.name}: ${label}`);
    for (const k of ENTITY_TEXT) out[k] = put(k, ENTITY_LABELS[k]); out.parentId = put('parentId', 'Fica em') ?? null;
    out.fields = { ...now.fields };
    for (const [k, v] of Object.entries(e.fields ?? {})) out.fields[k] = wrote(v, now.fields?.[k], h.fields?.[k], o?.fields?.[k], w?.fields?.[k], `${h.name}: ${KINDS[now.kind as EntityKind].fields.find((f) => f.key === k)?.label ?? k}`);
    out.customFields = join(e.customFields, now.customFields ?? [], h.customFields ?? [], o?.customFields, w?.customFields, 'label', `${h.name}: campos próprios`, ['value']);
    out.secrets = join(e.secrets, now.secrets ?? [], h.secrets ?? [], o?.secrets, w?.secrets, 'text', `${h.name}: segredos`, ['clueIds']);
    doneE.set(e.id, out);
  }
  // um lugar dentro dele mesmo: fica onde estava
  for (const e of doneE.values()) {
    const was = E.get(e.id)?.parentId ?? null; if (e.parentId === was) continue;
    const seen = new Set<string>(); for (let p = e.parentId; p && !seen.has(p); p = doneE.get(p)?.parentId) { if (p === e.id) { doneE.set(e.id, { ...e, parentId: was }); break; } seen.add(p); }
  }

  const S = index(here.sessions); const oS = index(send?.orig.sessions); const wS = index(send?.view.sessions); const doneS = new Map<string, Obj>(S);
  for (const s of objs(reply.sessions)) {
    const now = doneS.get(s.id); if (!now) { doneS.set(s.id, { ...s }); continue; }
    const h = S.get(s.id) ?? now; const o = oS.get(s.id); const w = wS.get(s.id);
    const out: Obj = { ...now, linkedIds: union(s.linkedIds, now.linkedIds ?? [], o?.linkedIds), items: join(s.items, now.items ?? [], h.items ?? [], o?.items, w?.items, 'text', `Sessão ${h.number}: roteiro`, ['status']) };
    for (const k of [...SESSION_TEXT, 'status'] as const) out[k] = wrote(s[k], now[k], h[k], o?.[k], w?.[k], `Sessão ${h.number}: ${SESSION_LABELS[k]}`);
    doneS.set(s.id, out);
  }

  const R = index(here.relationships); const oR = index(send?.orig.relationships); const wR = index(send?.view.relationships); const doneR = new Map<string, Obj>(R); const pairs = new Set(here.relationships.map(pairOf));
  for (const r of objs(reply.relationships)) {
    const now = doneR.get(r.id); const h = R.get(r.id) ?? now;
    if (now) doneR.set(r.id, { ...now, ...Object.fromEntries((['sourceId', 'targetId', 'typeId', 'label'] as const).map((k) => [k, wrote(r[k], now[k], h?.[k], oR.get(r.id)?.[k], wR.get(r.id)?.[k], 'uma ligação')])) });
    else if (!oR.has(r.id) && !pairs.has(pairOf(r))) { pairs.add(pairOf(r)); doneR.set(r.id, r); }
  }

  const c = reply.campaign; const h = here.campaign;
  const file: Obj = {
    ...here, mapaMental: reply.mapaMental, entities: [...doneE.values()], sessions: [...doneS.values()], relationships: [...doneR.values()],
    campaign: { ...h, ...Object.fromEntries((['name', 'description', 'system'] as const).map((k) => [k, wrote(c[k], h[k], h[k], send?.orig.campaign[k], send?.view.campaign[k], `Campanha: ${CAMPAIGN_LABELS[k]}`)])), relationTypes: [...h.relationTypes, ...c.relationTypes.filter((t: Obj) => !h.relationTypes.some((y) => y.id === t.id) && !send?.orig.campaign.relationTypes.some((y) => y.id === t.id))] },
  };
  return { file, both: [...both], near: [...near] };
}

/** A campanha daqui com as mudanças da resposta, ainda por validar, e o envio atualizado para a próxima resposta da mesma conversa. */
export function mergeAi(raw: Obj, here: CampaignExport, sent: AiSend | null) {
  const send = sent && realign(sent, here); const ids: Ids = new Map(send?.ids);
  const { reply, notes, gone } = readReply(raw, here, send, ids);
  const { file, both, near } = blend(reply, here, send);
  // o que nasceu aqui depois do envio e a IA mexeu passa a fazer parte da conversa
  const touched = (k: 'entities' | 'sessions' | 'relationships') => { const had = new Set(send?.view[k].map((y) => y.id)); const now = new Set(reply[k].map((y: Obj) => y.id)); return here[k].filter((y) => now.has(y.id) && !had.has(y.id)); };
  const seen = send && { ...send.view, entities: [...send.view.entities, ...touched('entities')], sessions: [...send.view.sessions, ...touched('sessions')], relationships: [...send.view.relationships, ...touched('relationships')] } as CampaignExport;
  const next = send && { ...send, ids: [...ids].filter(([k, v]) => v && k.slice(2) !== v), view: { ...blend(reply, seen!, null).file, mapaMental: undefined } };
  return { file, next, notes, both, near, gone, blind: !send };
}

const ENTITY_LABELS: Record<(typeof ENTITY_TEXT)[number], string> = { name: 'Nome', category: 'Categoria', summary: 'Resumo', content: 'Texto', secret: 'Só o mestre sabe' };
const SESSION_LABELS: Record<(typeof SESSION_TEXT)[number] | 'status', string> = { title: 'Título', date: 'Data', prep: 'Preparação', summary: 'Resumo', highlights: 'Destaques', notes: 'Anotações', status: 'Situação' };
const CAMPAIGN_LABELS = { name: 'Nome', description: 'Premissa', system: 'Sistema' };

/** Compara o resultado, já validado, com a campanha daqui: é a lista que a pessoa lê antes de aceitar. */
export function listChanges(data: CampaignExport, here: CampaignExport): Pick<AiEdit, 'changes' | 'links' | 'types'> {
  const nameOf = new Map([...here.entities, ...data.entities].map((e) => [e.id, e.name])); const ref = (id: unknown) => (nameOf.has(id as Id) ? nameOf.get(id as Id) || 'Sem nome' : '');
  const changes: AiChange[] = []; type Rows = Map<string, [string, string]>; // chave: rótulo e texto
  const diff = (a: Rows, b: Rows): AiPart[] => [...new Set([...a.keys(), ...b.keys()])].map((k) => {
    const [x, y] = [a.get(k), b.get(k)]; const renamed = x && y && x[0] !== y[0]; const say = (r?: [string, string]) => (r ? (renamed ? `${r[0]}: ${r[1]}` : r[1]) : '');
    return { label: (y ?? x)![0], before: say(x), after: say(y) };
  })
    .filter((p) => p.before !== p.after).map((p) => ({ ...p, shorter: p.before.length > 120 && p.after.length < p.before.length * 0.6 }));
  const push = (c: Omit<AiChange, 'parts'>, parts: AiPart[]) => { if (parts.length || c.isNew) changes.push({ ...c, parts }); };
  const lines = (l: string[]) => l.filter(Boolean).join('\n');
  const card = (e?: Entity): Rows => new Map(!e ? [] : [
    ...ENTITY_TEXT.map((k): [string, [string, string]] => [k, [ENTITY_LABELS[k], e[k]]]), ['tags', ['Etiquetas', e.tags.join(', ')]], ['parentId', ['Fica em', ref(e.parentId)]],
    ...KINDS[e.kind].fields.map((f): [string, [string, string]] => [`f:${f.key}`, [f.label, f.ref ? ref(e.fields[f.key]) : e.fields[f.key] ?? '']]),
    ...(e.kind === 'event' ? [['f:order', ['Lugar na linha do tempo', e.fields.order ?? '']] as [string, [string, string]]] : []),
    ...e.customFields.map((f, i): [string, [string, string]] => [`c:${f.id || i}`, [f.label, f.value]]),
    ['secrets', ['Segredos', lines(secretsOf(e).map((x) => `${x.text}${x.clueIds.length ? ` (pistas: ${x.clueIds.map(ref).join(', ')})` : ''}`))]],
  ]);
  const session = (s?: Session): Rows => new Map(!s ? [] : [
    ...SESSION_TEXT.map((k): [string, [string, string]] => [k, [SESSION_LABELS[k], s[k]]]), ['status', ['Situação', s.status === 'done' ? 'Jogada' : 'Planejada']],
    ['items', ['Roteiro', lines(s.items.map((x) => `${x.text}${x.status === 'done' ? ' (realizado)' : x.status === 'postponed' ? ' (adiado)' : ''}`))]], ['linkedIds', ['Em cena', s.linkedIds.map(ref).join(', ')]],
  ]);
  const camp = (c: CampaignExport['campaign']): Rows => new Map((['name', 'description', 'system'] as const).map((k) => [k, [CAMPAIGN_LABELS[k], c[k]]]));
  push({ id: here.campaign.id, name: 'A campanha', kind: 'campaign', isNew: false }, diff(camp(here.campaign), camp(data.campaign)));
  const wasE = new Map(here.entities.map((e) => [e.id, e])); const wasS = new Map(here.sessions.map((s) => [s.id, s]));
  const order = [...data.entities].sort((x, y) => Number(!wasE.has(x.id)) - Number(!wasE.has(y.id)) || x.name.localeCompare(y.name, 'pt'));
  for (const e of order) push({ id: e.id, name: e.name, kind: e.kind, isNew: !wasE.has(e.id) }, diff(card(wasE.get(e.id)), card(e)));
  for (const s of data.sessions) push({ id: s.id, name: `Sessão ${s.number}: ${s.title}`, kind: 'session', isNew: !wasS.has(s.id) }, diff(session(wasS.get(s.id)), session(s)));
  const types = new Map(data.campaign.relationTypes.map((t) => [t.id, t.label])); const had = new Set(here.campaign.relationTypes.map((t) => t.id));
  const wasR = new Map(here.relationships.map((r) => [r.id, r])); const say = (r: CampaignExport['relationships'][number]) => `${ref(r.sourceId)} → ${r.label || types.get(r.typeId ?? '') || 'ligação'} → ${ref(r.targetId)}`;
  return {
    changes, types: data.campaign.relationTypes.filter((t) => !had.has(t.id)).map((t) => t.label),
    links: data.relationships.filter((r) => !wasR.has(r.id) || pairOf(wasR.get(r.id)!) !== pairOf(r)).map((r) => ({ before: wasR.has(r.id) ? say(wasR.get(r.id)!) : '', after: say(r) })),
  };
}
