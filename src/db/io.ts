import { db } from './db';
import { safeUrl, uid } from './repo';
import { type AiSend,
  EXPORT_FORMAT, EXPORT_VERSION, type Backup, type CampaignCover, type CampaignExport, type CampaignMap, type MapImage, type Entity, type EntityImage, type Id,
  type MindTree, type MindTreeNode, type Relationship, type Session,
} from './types';
import { KINDS, KIND_ORDER } from '../lib/kinds';
import { dropHistory, withoutHistory } from '../lib/history';
import { restoreDrafts, stashDrafts } from '../lib/draft';
import { addVersion, cleanVersions, compare, coreOf, isUid, layoutOf, moved, sameCampaign, type Print, type Relation } from './lineage';
import { secretsOf } from '../lib/links';
import { errorMessage, isQuotaError, settled } from '../lib/save';
import { localDay } from '../lib/format';
import { aiGuide } from '../lib/ai-guide';
import { parseLoose } from '../lib/loose-json';
import { norm } from '../lib/search';
import { cleanTravel } from '../lib/travel';
import { cleanTurns } from '../lib/turns';
import { cleanKnown, cleanLook, cleanStyles, isHex } from '../lib/pins';
import { repairFile, type ImportNote } from './repair';
import { AI_MARK, idsIn, joinParts, lightText, listChanges, looksPartial, mergeAi, newSend, textOnly, wrapLoose, type AiEdit } from './ai-edit';
import { describeMindMap, isColumnTable, layoutMindMap, pairKey, placeMissing } from '../lib/mindmap';

export async function exportCampaign(campaignId: Id): Promise<CampaignExport> {
  const campaign = await db.campaigns.get(campaignId);
  if (!campaign) throw new Error('Campanha não encontrada.');
  const [entities, images, relationships, sessions, maps, mapImages] = await Promise.all([
    db.entities.where('campaignId').equals(campaignId).toArray(),
    db.images.where('campaignId').equals(campaignId).toArray(),
    db.relationships.where('campaignId').equals(campaignId).toArray(),
    db.sessions.where('campaignId').equals(campaignId).toArray(),
    db.maps.where('campaignId').equals(campaignId).toArray(),
    db.mapImages.where('campaignId').equals(campaignId).toArray(),
  ]);
  const mimg = new Map(mapImages.map((i) => [i.id, i.data]));
  // o arquivo continua com a imagem dentro de cada elemento (formato inalterado)
  const img = new Map(images.map((i) => [i.id, i.data]));
  return {
    format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: Date.now(),
    campaign: campaign.cover?.kind === 'image' && img.get(campaignId) ? { ...campaign, coverImage: img.get(campaignId) } : campaign,
    entities: entities.map((e) => ({ ...e, image: img.get(e.id) ?? '' })), relationships, sessions,
    maps: maps.map((m) => ({ ...m, image: mimg.get(m.id) ?? '' })),
  };
}

/** O arquivo que a pessoa baixa: a campanha e, no começo, o guia de leitura e o mapa mental em árvore. */
export async function exportReadable(campaignId: Id) {
  const raw = await exportCampaign(campaignId);
  // anota esta versão aqui e no arquivo: quando ele voltar, dá para saber qual dos dois é o mais novo
  raw.campaign = { ...raw.campaign, origin: raw.campaign.origin ?? campaignId, versions: addVersion(raw.campaign.versions, coreOf(validateExport(raw))) };
  const { origin, versions } = raw.campaign;
  await withoutHistory(() => db.campaigns.update(campaignId, { origin, versions })).catch(console.error); // sem espaço para anotar: o arquivo sai mesmo assim
  const { format, version, exportedAt, ...data } = raw;
  const types = new Map(data.campaign.relationTypes.map((t) => [t.id, t.label]));
  return {
    format, version, exportedAt, guiaParaIA: aiGuide(),
    mapaMental: describeMindMap(data.entities, data.relationships, (id) => (id ? types.get(id) : undefined)),
    ...data,
  };
}

export async function exportAll() {
  const cs = await db.campaigns.toArray();
  return Promise.all(cs.map((c) => exportReadable(c.id)));
}

// ---------- validação da importação ----------
// Arquivos podem vir de outras pessoas: tudo é conferido e normalizado campo a
// campo, para que um valor de tipo errado não quebre telas depois.
const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
/** Data em milissegundos; fora do que o calendário alcança, viraria "Invalid Date" na tela. */
const time = (v: unknown, d: number) => (typeof v === 'number' && v >= 0 && v <= 8.64e15 ? v : d);
const strArr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const strRec = (v: unknown): Record<string, string> =>
  (isObj(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'string')) : {});
/** só imagens embutidas: um link externo faria o navegador buscar algo de terceiros */
const safeImage = (v: unknown) => (typeof v === 'string' && /^data:image\/(png|jpe?g|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : '');
const color = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : '#a8a296');
const ITEM_STATUS = ['planned', 'done', 'postponed'] as const;

/** Id repetido numa lista ganha um novo: editar um item mexeria nos dois. */
function uniqueIds<T extends { id: Id }>(list: T[]): T[] {
  const seen = new Set<Id>();
  return list.map((x) => { const y = seen.has(x.id) ? { ...x, id: uid() } : x; seen.add(y.id); return y; });
}

/** Migrações do formato de exportação: versão N → N+1. Hoje só existe a 1. */
const MIGRATIONS: Record<number, (d: Record<string, any>) => Record<string, any>> = {};

function sanitizeEntity(e: Record<string, any>, now: number): Entity {
  // longe demais não é desenho de ninguém: sem posição, o app acha um lugar
  const near = (v: unknown) => typeof v === 'number' && Math.abs(v) <= 1e6;
  const pos = isObj(e.pos) && near(e.pos.x) && near(e.pos.y) ? { x: e.pos.x, y: e.pos.y } : null;
  return {
    id: e.id, campaignId: str(e.campaignId), kind: e.kind,
    name: str(e.name, 'Sem nome'), category: str(e.category), image: safeImage(e.image), summary: str(e.summary),
    fields: strRec(e.fields), content: str(e.content), secret: str(e.secret),
    customFields: uniqueIds((Array.isArray(e.customFields) ? e.customFields : []).filter(isObj).map((f) => ({
      id: str(f.id) || uid(), label: str(f.label), value: str(f.value), ...(f.secret ? { secret: true } : {}),
    }))),
    secrets: uniqueIds((Array.isArray(e.secrets) ? e.secrets : []).filter(isObj).map((x) => ({
      id: str(x.id) || uid(), text: str(x.text), clueIds: strArr(x.clueIds), revealed: !!x.revealed,
      revealedIn: typeof x.revealedIn === 'string' ? x.revealedIn : null,
    }))),
    tags: strArr(e.tags), favorite: !!e.favorite, parentId: typeof e.parentId === 'string' ? e.parentId : null, pos,
    createdAt: time(e.createdAt, now), updatedAt: time(e.updatedAt, now),
  };
}

function sanitizeSession(s: Record<string, any>, i: number, now: number): Session {
  const turns = cleanTurns(s.turns, uid);
  return {
    id: str(s.id) || uid(), campaignId: str(s.campaignId), number: num(s.number, i + 1), title: str(s.title, `Sessão ${i + 1}`),
    date: str(s.date), status: s.status === 'done' ? 'done' : 'planned',
    items: uniqueIds((Array.isArray(s.items) ? s.items : []).filter(isObj).map((it): Session['items'][number] => ({
      id: str(it.id) || uid(), kind: it.kind === 'objective' ? 'objective' : 'event', text: str(it.text),
      status: ITEM_STATUS.includes(it.status) ? it.status : 'planned',
    }))),
    prep: str(s.prep), notes: str(s.notes), summary: str(s.summary), highlights: str(s.highlights),
    linkedIds: strArr(s.linkedIds), ...(turns ? { turns } : {}), createdAt: time(s.createdAt, now), updatedAt: time(s.updatedAt, now),
  };
}

const unit = (v: unknown) => Math.min(1, Math.max(0, num(v, 0)));

function sanitizeMap(m: Record<string, any>, now: number): CampaignMap {
  const sc = m.scale;
  const scale = isObj(sc) && typeof sc.units === 'number' && Number.isFinite(sc.units) && sc.units > 0
    && typeof sc.px === 'number' && Number.isFinite(sc.px) && sc.px > 0
    ? { units: sc.units, label: str(sc.label), px: sc.px } : null;
  const links = (Array.isArray(m.links) ? m.links : []).filter(isObj).flatMap((l) => {
    const url = typeof l.url === 'string' ? safeUrl(l.url) : null;
    return url ? [{ id: str(l.id) || uid(), label: str(l.label), url }] : [];
  });
  const pins = (Array.isArray(m.pins) ? m.pins : []).filter(isObj).map((p) => ({
    id: str(p.id) || uid(), x: unit(p.x), y: unit(p.y), label: str(p.label), note: str(p.note),
    entityId: typeof p.entityId === 'string' ? p.entityId : null, mapId: typeof p.mapId === 'string' ? p.mapId : null,
    color: isHex(p.color) ? p.color : '#d9a648', ...(cleanKnown(p.known) ? { known: cleanKnown(p.known) } : {}), ...(cleanLook(p.look) ? { look: cleanLook(p.look) } : {}),
  }));
  // medida absurda deixaria o mapa invisível; com 0, vale o tamanho da própria imagem
  const sized = [m.imageW, m.imageH].every((v) => typeof v === 'number' && v >= 1 && v <= 65535);
  return {
    id: str(m.id) || uid(), campaignId: str(m.campaignId), name: str(m.name, 'Mapa'), description: str(m.description),
    locationId: typeof m.locationId === 'string' ? m.locationId : null, image: safeImage(m.image),
    imageW: sized ? m.imageW : 0, imageH: sized ? m.imageH : 0, scale, links: uniqueIds(links), pins: uniqueIds(pins),
    createdAt: time(m.createdAt, now), updatedAt: time(m.updatedAt, now),
  };
}

/** Árvore do mapa mental. Aceita nós escritos só como o id; ignora o que não der para ler. */
function sanitizeMindTree(v: unknown): MindTree | null {
  if (!isObj(v)) return null;
  const nodes = (list: unknown, depth: number): MindTreeNode[] => (!Array.isArray(list) || depth > 60 ? [] : list.flatMap((n) => {
    if (typeof n === 'string') return [{ id: n, ligacao: '', filhos: [] }];
    return isObj(n) && typeof n.id === 'string' ? [{ id: n.id, ligacao: str(n.ligacao), filhos: nodes(n.filhos, depth + 1) }] : [];
  }));
  const centro = isObj(v.centro) ? v.centro.id : v.centro;
  return {
    posicoes: v.posicoes === 'automaticas' ? 'automaticas' : 'manter', centro: typeof centro === 'string' ? centro : null,
    ramos: nodes(v.ramos, 0), soltos: nodes(v.soltos, 0),
  };
}

/** Valida a estrutura e devolve uma cópia normalizada; lança erro legível se algo estiver errado. */
export function validateExport(input: unknown): CampaignExport {
  if (!isObj(input) || input.format !== EXPORT_FORMAT) throw new Error('Arquivo não é uma campanha exportada pelo Grimório.');
  // sem este limite, uma versão como -1e308 faria a migração contar para sempre
  if (!Number.isInteger(input.version) || input.version < 1) throw new Error('O número de versão do arquivo não faz sentido: ele parece corrompido.');
  if (input.version > EXPORT_VERSION) throw new Error('Arquivo criado por uma versão mais nova do app.');
  let v = input;
  for (let n = v.version; n < EXPORT_VERSION; n++) v = MIGRATIONS[n]?.(v) ?? v;
  if (!isObj(v.campaign) || typeof v.campaign.name !== 'string') throw new Error('Dados da campanha ausentes.');
  for (const k of ['entities', 'relationships', 'sessions'] as const) {
    if (!Array.isArray(v[k])) throw new Error(`Lista "${k}" ausente ou inválida.`);
  }
  // o que veio sem data ganha a do arquivo, e não a de agora: o mesmo arquivo lido duas vezes tem de dar igual
  const now = time(v.exportedAt, time(v.campaign.createdAt, Date.now()));
  const ids = new Set<string>();
  const entities = v.entities.map((e: unknown) => {
    if (!isObj(e) || typeof e.id !== 'string' || !e.id || !KIND_ORDER.includes(e.kind)) throw new Error('Elemento inválido no arquivo.');
    if (ids.has(e.id)) throw new Error(`O arquivo tem dois elementos com o mesmo id ("${e.id}"): ele parece corrompido.`);
    ids.add(e.id);
    return sanitizeEntity(e, now);
  });
  const relationships: Relationship[] = v.relationships
    .filter((r: unknown): r is Record<string, any> => isObj(r) && typeof r.sourceId === 'string' && typeof r.targetId === 'string')
    .map((r: Record<string, any>) => ({
      id: str(r.id) || uid(), campaignId: str(r.campaignId), sourceId: r.sourceId, targetId: r.targetId,
      typeId: typeof r.typeId === 'string' ? r.typeId : null, label: str(r.label),
      createdAt: time(r.createdAt, now), updatedAt: time(r.updatedAt, now),
    }));
  const sids = new Set<string>();
  const sessions = v.sessions.filter(isObj).map((s: Record<string, any>, i: number) => {
    const x = sanitizeSession(s, i, now);
    if (sids.has(x.id)) x.id = uid(); // ids repetidos ganham um novo (segredos apontam para o primeiro)
    sids.add(x.id);
    return x;
  });
  const mids = new Set<string>();
  const maps = (Array.isArray(v.maps) ? v.maps : []).filter(isObj).map((m: Record<string, any>) => {
    const x = sanitizeMap(m, now);
    if (mids.has(x.id)) x.id = uid();
    mids.add(x.id);
    return x;
  });
  const c = v.campaign;
  const party = isObj(c.party) && mids.has(c.party.mapId) ? { mapId: c.party.mapId as Id, x: unit(c.party.x), y: unit(c.party.y) } : null;
  const travel = cleanTravel(c.travel, uid);
  const coverImage = safeImage(c.coverImage);
  const cover = isObj(c.cover) && (c.cover.kind === 'stars' || (c.cover.kind === 'map' && mids.has(c.cover.mapId)) || (c.cover.kind === 'image' && coverImage))
    ? { kind: c.cover.kind, ...(c.cover.kind === 'map' ? { mapId: c.cover.mapId as Id } : {}), x: unit(num(c.cover.x, 0.5)), y: unit(num(c.cover.y, 0.5)) } as CampaignCover : null;
  const campaign: CampaignExport['campaign'] = {
    id: str(c.id), name: c.name, description: str(c.description), system: str(c.system),
    relationTypes: (Array.isArray(c.relationTypes) ? c.relationTypes : [])
      .filter((t: unknown): t is Record<string, any> => isObj(t) && typeof t.id === 'string')
      .map((t: Record<string, any>) => ({ id: t.id, label: str(t.label, 'relacionado a'), color: color(t.color) })),
    ...(cleanStyles(c.pinStyles, uid).length ? { pinStyles: cleanStyles(c.pinStyles, uid) } : {}),
    ...(party ? { party } : {}), ...(travel ? { travel } : {}),
    ...(isUid(c.origin) ? { origin: c.origin } : {}), ...(cleanVersions(c.versions).length ? { versions: cleanVersions(c.versions) } : {}),
    ...(cover ? { cover } : {}), ...(cover?.kind === 'image' ? { coverImage } : {}),
    createdAt: time(c.createdAt, now), updatedAt: time(c.updatedAt, now),
  };
  return { format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: time(v.exportedAt, now), campaign, entities, relationships, sessions, maps, mapaMental: sanitizeMindTree(v.mapaMental) };
}

/**
 * Importa como campanha NOVA, gerando ids novos (evita colisão ao importar
 * duas vezes o mesmo arquivo) e remapeando todas as referências.
 */
export const importCampaign = (raw: unknown, nameSuffix = ''): Promise<Id> => withoutHistory(() => importCampaignRaw(validateExport(raw), nameSuffix));

/** Jeitos de dizer, no mapa mental, o que um campo da ficha já diz. Nesses casos a linha do campo basta;
 *  qualquer outro texto ("empunha", "protege") vira uma linha própria, para não se perder. */
const SAME_AS_FIELD: Record<string, RegExp> = {
  parentId: /^(fica|está|esta|localizad[oa]|situad[oa]) (em|dentro de)|^(contém|contem|abriga|dentro de|parte de|pertence a|subordinad[oa] a|tem)/,
  locationId: /^(mora|vive|está|esta|fica|acontece|aconteceu|acontecerá|ocorre|localizad[oa]|localização|onde|abriga)/,
  headquartersId: /^(sede|sediad[oa]|base|tem sede|fica|abriga)/,
  ownerId: /^(portador|possui|pertence|carrega|porta|dono|dona|tem|está com|guardad[oa] por|em posse)/,
  giverId: /^(oferece|ofereceu|oferecid[oa]|dá|deu|dad[oa]|contrata|quem ofereceu|pede|pedid[oa])/,
};
function saidByField(a: Entity, b: Entity, label: string): boolean {
  if (norm(label) === 'relacionado a') return true;
  const one = (x: Entity, y: Entity) => (x.parentId === y.id && SAME_AS_FIELD.parentId.test(label))
    || KINDS[x.kind].fields.some((f) => f.ref && x.fields[f.key] === y.id && (norm(f.label) === norm(label) || SAME_AS_FIELD[f.key]?.test(label)));
  return one(a, b) || one(b, a);
}

/** Prepara o mapa mental de um arquivo de fora: cria as linhas que só existem na árvore e, quando não há
 *  desenho de verdade (sem posições, em colunas ou a pedido do arquivo), monta um a partir dela. */
function prepareMindMap(data: CampaignExport, keepLayout = false): { data: CampaignExport; redrawn: boolean } {
  const tree = data.mapaMental;
  const now = Date.now();
  const byId = new Map(data.entities.map((e) => [e.id, e]));
  const linked = new Set(data.relationships.map((r) => pairKey(r.sourceId, r.targetId)));
  const extra: Relationship[] = [];
  const walk = (list: MindTreeNode[], parent: Id | null) => list.forEach((n) => {
    const label = n.ligacao.replace(/^[\s→←]+/, '').trim();
    const me = byId.get(n.id); const top = parent ? byId.get(parent) : undefined;
    if (parent && label && n.id !== parent && me && top && !linked.has(pairKey(n.id, parent)) && !saidByField(me, top, label.toLowerCase())) {
      linked.add(pairKey(n.id, parent));
      const up = n.ligacao.trim().startsWith('←');
      const type = data.campaign.relationTypes.find((t) => t.label.toLowerCase() === label.toLowerCase());
      extra.push({
        id: uid(), campaignId: '', sourceId: up ? n.id : parent, targetId: up ? parent : n.id,
        typeId: type?.id ?? null, label: type ? '' : label, createdAt: now, updatedAt: now,
      });
    }
    walk(n.filhos, n.id);
  });
  if (tree) { walk(tree.ramos, tree.centro); walk(tree.soltos, null); }
  const relationships = [...data.relationships, ...extra];
  const redrawn = !keepLayout && data.entities.length > 0 && (tree?.posicoes === 'automaticas' || data.entities.every((e) => !e.pos) || isColumnTable(data.entities));
  const pos = redrawn ? layoutMindMap(data.entities, relationships, tree?.ramos.length ? tree : null) : placeMissing(data.entities, relationships);
  return { data: { ...data, relationships, entities: data.entities.map((e) => (pos.has(e.id) ? { ...e, pos: pos.get(e.id)! } : e)) }, redrawn };
}

/** Mantém o id de quem já é desta campanha (ou de ninguém); os outros ganham um novo. */
async function keeper(campaignId: Id, table: 'entities' | 'sessions' | 'relationships' | 'maps', ids: Id[]) {
  const rows = await db.table<{ campaignId: Id } | undefined>(table).bulkGet(ids); const taken = new Set(ids.filter((_, i) => rows[i] && rows[i]!.campaignId !== campaignId));
  return (id: Id) => (isUid(id) && !taken.has(id) ? id : uid());
}

/** `into`: em vez de criar outra, troca o conteúdo desta. `sig` é a assinatura dela quando o backup foi feito.
 *  `keep`: o arquivo saiu dela mesma, e os ids ficam. Assim uma segunda resposta da IA ainda acha as fichas. */
async function importCampaignRaw(data: CampaignExport, nameSuffix: string, into?: { id: Id; sig: string; keep?: boolean }): Promise<Id> {
  const map = new Map<Id, Id>();
  const m = (id: Id | null | undefined) => (id ? map.get(id) ?? null : null);
  const campaignId = into?.id ?? uid();
  const fresh = () => uid();
  const pick = (t: Parameters<typeof keeper>[1], l: { id: Id }[]) => (into?.keep ? keeper(into.id, t, l.map((x) => x.id)) : Promise.resolve(fresh));
  const [idE, idS, idR, idM] = await Promise.all([pick('entities', data.entities), pick('sessions', data.sessions), pick('relationships', data.relationships), pick('maps', data.maps ?? [])]);
  data.entities.forEach((e) => map.set(e.id, idE(e.id)));
  // tipos de conexão têm mapa próprio: num arquivo de fora, um tipo e um elemento podem ter o mesmo id
  const typeIds = new Map<Id, Id>();
  const relTypes = data.campaign.relationTypes.map((t) => {
    const nid = into?.keep && isUid(t.id) ? t.id : uid(); typeIds.set(t.id, nid); return { ...t, id: nid };
  });

  const sessionIds = new Map<Id, Id>(data.sessions.map((s) => [s.id, idS(s.id)]));
  const images: EntityImage[] = [];
  const entities: Entity[] = data.entities.map((e) => {
    const fields = { ...e.fields };
    KINDS[e.kind].fields.filter((f) => f.ref).forEach((f) => { if (fields[f.key]) fields[f.key] = m(fields[f.key]) ?? ''; });
    const id = map.get(e.id)!;
    if (e.image) images.push({ id, campaignId, data: e.image, updatedAt: e.updatedAt });
    const secrets = secretsOf(e).map((x) => ({
      ...x, id: into?.keep && x.id ? x.id : uid(), clueIds: x.clueIds.map((c) => map.get(c)).filter(Boolean) as Id[],
      revealedIn: x.revealedIn ? sessionIds.get(x.revealedIn) ?? null : null,
    }));
    return { ...e, id, campaignId, fields, secrets, parentId: m(e.parentId), image: '' };
  });
  const mapIds = new Map<Id, Id>((data.maps ?? []).map((x) => [x.id, idM(x.id)]));
  const mapImages: MapImage[] = [];
  const maps: CampaignMap[] = (data.maps ?? []).map((x) => {
    const id = mapIds.get(x.id)!;
    if (x.image) mapImages.push({ id, campaignId, data: x.image, updatedAt: x.updatedAt });
    return {
      ...x, id, campaignId, image: '', locationId: m(x.locationId),
      pins: x.pins.map((p) => ({
        ...p, id: into?.keep ? p.id : uid(), entityId: m(p.entityId),
        mapId: p.mapId ? mapIds.get(p.mapId) ?? null : null,
      })),
    };
  });
  const relationships = data.relationships
    .filter((r) => map.has(r.sourceId) && map.has(r.targetId))
    .map((r) => ({ ...r, id: idR(r.id), campaignId, sourceId: map.get(r.sourceId)!, targetId: map.get(r.targetId)!, typeId: r.typeId ? typeIds.get(r.typeId) ?? null : null }));
  const sessions = data.sessions.map((s) => ({
    ...s, id: sessionIds.get(s.id)!, campaignId,
    linkedIds: s.linkedIds.map((x) => map.get(x)).filter(Boolean) as Id[],
    ...(s.turns ? { turns: { ...s.turns, list: s.turns.list.map((f) => ({ ...f, entityId: m(f.entityId) })) } } : {}),
  }));

  const { coverImage, ...campaign } = data.campaign;
  const origin = campaign.origin ?? (isUid(campaign.id) ? campaign.id : undefined);
  let old: Session[] = [];
  if (coverImage) images.push({ id: campaignId, campaignId, data: coverImage, updatedAt: Date.now() });
  const cover = campaign.cover && { ...campaign.cover, ...(campaign.cover.mapId ? { mapId: mapIds.get(campaign.cover.mapId)! } : {}), at: Date.now() };
  await db.transaction('rw', [db.campaigns, db.entities, db.images, db.relationships, db.sessions, db.maps, db.mapImages], async () => {
    if (into) {
      if ((await signature(campaignId)) !== into.sig) throw new Error('A campanha mudou enquanto era trocada (em outra aba, talvez). Nada foi trocado: tente de novo.');
      old = await db.sessions.where('campaignId').equals(campaignId).toArray();
      for (const t of [db.entities, db.images, db.relationships, db.sessions, db.maps, db.mapImages]) await t.where('campaignId').equals(campaignId).delete();
    }
    await db.campaigns.put({
      ...campaign, ...(origin ? { origin } : {}), versions: addVersion(campaign.versions, coreOf(data)), ...(cover ? { cover } : {}), id: campaignId, relationTypes: relTypes,
      ...(data.campaign.party ? { party: { ...data.campaign.party, mapId: mapIds.get(data.campaign.party.mapId)! } } : {}),
      name: data.campaign.name + nameSuffix, updatedAt: Date.now(),
    });
    await db.entities.bulkAdd(entities);
    await db.images.bulkAdd(images);
    await db.relationships.bulkAdd(relationships);
    await db.sessions.bulkAdd(sessions);
    await db.maps.bulkAdd(maps);
    await db.mapImages.bulkAdd(mapImages);
  });
  if (into) {
    dropHistory(campaignId);
    stashDrafts(campaignId, old); restoreDrafts(campaignId, sessions);
  }
  return campaignId;
}

/** Perto do maior texto que o navegador aceita: tudo o que o app consegue exportar, consegue importar de volta. */
const MAX_IMPORT_CHARS = 500 * 1024 * 1024;

/** O que entrou, o que foi ajustado e o que ficou de fora. */
export interface ImportReport { campaigns: number; entities: number; relationships: number; sessions: number; redrawn: number; notes: ImportNote[]; ai?: AiEdit; /** nada entrou: só os motivos */ nothing?: boolean }

/** Uma campanha daqui que é a mesma do arquivo. */
export interface Twin { id: Id; name: string; updatedAt: number; entities: number; sessions: number; relation: Relation; sig: string; loss: Loss }
/** O que a troca tiraria daqui sem que o texto mostre: `outside` diz que o arquivo foi mudado fora do Grimório. */
export interface Loss { images: number; entities: number; moved: boolean; outside: boolean }
const imagesOf = (d: CampaignExport) => d.entities.filter((e) => e.image).length + (d.maps ?? []).filter((m) => m.image).length + (d.campaign.coverImage ? 1 : 0);
/** `ai`: veio de uma IA que editou uma campanha daqui; `data` já é ela com as mudanças. */
export interface ImportItem { data: CampaignExport; redrawn: boolean; twins: Twin[]; ai?: AiEdit; send?: AiSend | null }
export interface ReadImport { items: ImportItem[]; notes: ImportNote[] }
/** O que fazer com cada campanha do arquivo: criar outra, trocar uma daqui, ou não trazer. */
export type ImportChoice = { how: 'new' } | { how: 'swap'; id: Id } | { how: 'skip' };

const printOf = (d: CampaignExport): Print => ({ core: coreOf(d), layout: layoutOf(d), versions: d.campaign.versions ?? [] });
const ORDER: Relation[] = ['same', 'layout', 'newer', 'older', 'both'];
async function twinsOf(data: CampaignExport): Promise<Twin[]> {
  const found = (await db.campaigns.toArray()).filter((c) => sameCampaign(c, data.campaign));
  if (!found.length) return [];
  await settled(); // o que ainda estava sendo digitado conta na comparação
  const file = printOf(data); const out: Twin[] = [];
  for (const c of found) {
    const sig = await signature(c.id); // antes de ler: se ela mudar com a janela aberta, a troca percebe
    const here = validateExport(await exportCampaign(c.id)); const print = printOf(here);
    const loss = {
      images: Math.max(0, imagesOf(here) - imagesOf(data)), entities: Math.max(0, here.entities.length - data.entities.length),
      moved: moved(file.layout, print.layout), outside: file.versions.length > 0 && !file.versions.includes(file.core),
    };
    out.push({ id: c.id, name: c.name, updatedAt: c.updatedAt, entities: here.entities.length, sessions: here.sessions.length, relation: compare(file, print), sig, loss });
  }
  return out.sort((a, b) => ORDER.indexOf(a.relation) - ORDER.indexOf(b.relation) || b.updatedAt - a.updatedAt);
}

const MAX_SENDS = 5; // conversas com IA lembradas por campanha
async function saveSend(send: AiSend) {
  await db.transaction('rw', [db.campaigns, db.aiSends], async () => {
    if (!(await db.campaigns.get(send.campaignId))) return;
    await db.aiSends.put(send);
    const old = (await db.aiSends.where('campaignId').equals(send.campaignId).toArray()).sort((a, b) => b.createdAt - a.createdAt).slice(MAX_SENDS);
    await db.aiSends.bulkDelete(old.map((x) => x.id));
  });
}
/** O arquivo para a IA completar. Guarda os textos como estão: na volta, dá para saber quem mudou o quê. */
export async function aiFile(id: Id): Promise<string> {
  await settled();
  const data = validateExport(await exportCampaign(id)); const send = newSend(uid(), id, data);
  try { await saveSend(send); } catch (err) { console.error(err); } // sem espaço: a volta avisa que não tem com o que comparar
  return lightText(data, send.id);
}

/** De qual campanha daqui é esta resposta? Vale onde as fichas dela moram; sem ficha conhecida, o que o arquivo diz. */
async function aiBase(x: Record<string, any>): Promise<Id | null> {
  const ids = idsIn(x); const rows = [...await db.entities.bulkGet(ids), ...await db.sessions.bulkGet(ids)];
  const votes = new Map<Id, number>(); for (const r of rows) if (r) votes.set(r.campaignId, (votes.get(r.campaignId) ?? 0) + 1);
  const best = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0]; if (best) return best;
  const said = (str(x.envio) && (await db.aiSends.get(x.envio))?.campaignId) || (x[AI_MARK] === true && str(x.campaign?.id)) || '';
  return said && (await db.campaigns.get(said)) ? said : null;
}
async function readAi(x: Record<string, any>, id: Id): Promise<{ item: ImportItem; notes: ImportNote[] }> {
  await settled();
  const sig = await signature(id); const here = validateExport(await exportCampaign(id));
  // com outro envio no lugar do certo, um texto antigo repetido pareceria novidade: sem ele, avisa
  const named = str(x.envio) ? await db.aiSends.get(x.envio) : (await db.aiSends.where('campaignId').equals(id).sortBy('createdAt')).at(-1);
  const { file, next, notes, ...found } = mergeAi(x, here, named?.campaignId === id ? named : null);
  const now = Date.now(); const { data } = prepareMindMap(validateExport(file), true);
  const ai: AiEdit = { ...listChanges(data, here), ...found, lost: notes.filter((n) => n.tone === 'lost') };
  const touched = new Set(ai.changes.map((c) => c.id));
  const stamp = <T extends { id: Id; updatedAt: number }>(l: T[]) => l.map((e) => (touched.has(e.id) ? { ...e, updatedAt: now } : e));
  const merged = { ...data, entities: stamp(data.entities), sessions: stamp(data.sessions) };
  const twin: Twin = { id, name: here.campaign.name, updatedAt: here.campaign.updatedAt, entities: here.entities.length, sessions: here.sessions.length, relation: 'newer', sig, loss: { images: 0, entities: 0, moved: false, outside: false } };
  return { item: { data: merged, redrawn: false, twins: [twin], ai, send: next && { ...next, view: textOnly(validateExport(next.view)) } }, notes };
}

/** Lê e confere o arquivo (uma campanha ou um backup completo) sem gravar nada, e acha as que já existem aqui. */
export async function readImport(text: string): Promise<ReadImport> {
  if (text.length > MAX_IMPORT_CHARS) throw new Error('Arquivo grande demais (limite de 500 MB).');
  let parsed: unknown;
  let pieces = 1;
  try { parsed = JSON.parse(text); } catch { const all = parseLoose(text); pieces = all.length; parsed = pieces > 1 ? all.map(wrapLoose) : all[0]; }
  parsed = wrapLoose(parsed);
  let list = Array.isArray(parsed) ? parsed : [parsed];
  if (!list.length) throw new Error('O arquivo está vazio.');
  const notes: ImportNote[] = [];
  const tell = (more: ImportNote[]) => {
    for (const n of more) {
      const same = notes.find((y) => y.tone === n.tone && y.text === n.text);
      if (same) { same.count += n.count; same.samples.push(...n.samples); } else notes.push(n);
    }
  };
  const read = (x: unknown) => {
    const fixed = repairFile(x); tell(fixed.notes);
    return prepareMindMap(validateExport(fixed.data));
  };
  let ready: (ReturnType<typeof read> & Partial<ImportItem>)[] = [];
  try { // confere tudo antes de gravar qualquer coisa
    const bases = await Promise.all(list.map((x) => (isObj(x) && looksPartial(x) ? aiBase(x) : null)));
    if (list.length > 1 && isObj(list[0]) && bases[0] && list.every((x, i) => isObj(x) && looksPartial(x) && (bases[i] ?? bases[0]) === bases[0])) { // uma resposta em pedaços
      list = [joinParts(list as Record<string, any>[])]; bases.length = 1;
    } else if (pieces > 1) { list = list.slice(0, 1); tell([{ tone: 'lost', text: 'Havia mais de um JSON no texto, e só o primeiro entrou', count: pieces - 1, samples: [] }]); }
    for (const [i, x] of list.entries()) {
      const base = bases[i];
      if (base) { const r = await readAi(x as Record<string, any>, base); tell(r.notes); ready.push(r.item); continue; }
      const lone = isObj(x) && x[AI_MARK] === true;
      if (lone) { const { [AI_MARK]: _, envio: __, ...rest } = x; ready.push(read({ campaign: { name: 'Resposta da IA' }, ...rest })); tell([{ tone: 'lost', text: 'Este arquivo só traz os textos, e a campanha dele não está neste navegador. Para juntar os dois, importe-o onde o arquivo para a IA foi feito', count: 1, samples: [] }]); }
      else ready.push(read(x));
    }
  }
  catch (err) { throw err instanceof RangeError ? new Error('O arquivo tem partes aninhadas demais, umas dentro das outras: ele parece corrompido.') : err; }
  const items: ImportItem[] = [];
  for (const r of ready) items.push({ ...r, twins: r.twins ?? await twinsOf(r.data) });
  return { items, notes };
}

/** Grava o que foi lido. Trocar guarda antes um backup da campanha daqui; se algo falhar, ela fica como estava. */
export async function commitImport({ items, notes }: ReadImport, choices: ImportChoice[] = []) {
  const ids: Id[] = []; const swapped: Swapped[] = []; const ready: ImportItem[] = [];
  for (const [i, r] of items.entries()) {
    const c = choices[i] ?? { how: 'new' };
    if (c.how === 'skip') continue;
    try {
      // duas do arquivo trocando a mesma daqui: a segunda apagaria a primeira, então entra como nova
      if (c.how === 'swap' && !swapped.some((s) => s.id === c.id)) { swapped.push(await swapCampaign(c.id, r.data, { sig: r.twins.find((t) => t.id === c.id)?.sig, ids: !!r.ai })); ids.push(c.id); if (r.send) await saveSend(r.send).catch(console.error); }
      else ids.push(await withoutHistory(() => importCampaignRaw(r.data, r.ai ? ' (com as mudanças da IA)' : '')));
      ready.push(r);
    } catch (err) {
      if (!ids.length) throw err;
      throw new Error(`Só ${ids.length} de ${items.length} campanhas entraram. Parou em "${r.data.campaign.name}": ${errorMessage(err, 'falha ao gravar.')}`);
    }
  }
  markExported(ids.filter((id) => !swapped.some((s) => s.id === id && ready.some((r) => r.ai && r.twins[0].id === id)))); // ela acabou de sair de um arquivo: o lembrete de cópia conta a partir de agora
  const sum = (f: (d: CampaignExport) => number) => ready.reduce((s, r) => s + f(r.data), 0);
  const redrawn = ready.filter((r) => r.redrawn).length;
  return { ids, swapped, redrawn, report: { campaigns: ids.length, entities: sum((d) => d.entities.length), relationships: sum((d) => d.relationships.length), sessions: sum((d) => d.sessions.length), redrawn, notes, ai: ready.length === 1 ? ready[0].ai : undefined } as ImportReport };
}

/** Importa tudo como campanhas novas, sem perguntar. */
export const importFile = async (text: string) => commitImport(await readImport(text));

/** Troca o conteúdo de uma campanha pelo do arquivo. O endereço, os backups e a cópia em pasta dela continuam valendo. */
export interface Swapped { id: Id; backupId: Id; exported: number }
async function swapCampaign(id: Id, data: CampaignExport, { sig: seen, keep, ids }: { sig?: string; keep?: Id; ids?: boolean } = {}): Promise<Swapped> {
  await settled(); // o que ainda estava sendo digitado entra no backup
  if (!(await db.campaigns.get(id))) throw new Error('A campanha que seria trocada não existe mais aqui.');
  if (seen && seen !== (await signature(id))) throw new Error('A campanha daqui mudou depois da comparação. Nada foi trocado: importe de novo.');
  const exported = lastExported(id);
  const { sig, backupId } = await makeBackup(id, SWAP_LABEL, keep);
  await withoutHistory(() => importCampaignRaw(data, '', { id, sig, keep: ids }));
  return { id, backupId, exported };
}

/** Volta, no mesmo lugar, à campanha como estava num backup. O que havia agora também vira backup. */
export async function swapBack({ id, backupId, exported }: Swapped) {
  const b = await db.backups.get(backupId);
  if (!b) throw new Error('Backup não encontrado.');
  await swapCampaign(id, validateExport(JSON.parse(b.data)), { keep: backupId, ids: true });
  setExported(id, exported); // a de antes não veio de arquivo nenhum: o lembrete de cópia volta a valer para ela
}

// ---------- Backups automáticos (dentro do IndexedDB) ----------
const MAX_BACKUPS = 10;
/** teto de espaço dos backups de uma campanha: com muitas imagens, 10 cópias pesariam demais */
export const MAX_BACKUP_CHARS = 40 * 1024 * 1024;

/** Assinatura barata: muda quando qualquer registro da campanha muda. */
export async function signature(campaignId: Id) {
  const [c, ents, imgs, rels, sess, maps, mimgs] = await Promise.all([
    db.campaigns.get(campaignId),
    db.entities.where('campaignId').equals(campaignId).toArray(),
    db.images.where('campaignId').equals(campaignId).toArray(),
    db.relationships.where('campaignId').equals(campaignId).toArray(),
    db.sessions.where('campaignId').equals(campaignId).toArray(),
    db.maps.where('campaignId').equals(campaignId).toArray(),
    db.mapImages.where('campaignId').equals(campaignId).toArray(),
  ]);
  const max = (xs: { updatedAt: number }[]) => xs.reduce((m, x) => Math.max(m, x.updatedAt || 0), 0);
  const pos = ents.reduce((s, e) => s + (e.pos ? e.pos.x * 3 + e.pos.y : 0), 0);
  return [c?.updatedAt, ents.length, max(ents), imgs.length, max(imgs), rels.length, max(rels), sess.length, max(sess), maps.length, max(maps), mimgs.length, max(mimgs), Math.round(pos)].join('|');
}

const SWAP_LABEL = 'Antes de trocar pelo arquivo';
let line: Promise<unknown> = Promise.resolve();
/** Um de cada vez: dois ao mesmo tempo não veriam um ao outro e gravariam em dobro. */
export function createBackup(campaignId: Id, label = 'Automático', protect?: Id): Promise<unknown> {
  const p = line.then(() => backupNow(campaignId, label, protect));
  line = p.catch(() => {});
  return p;
}
const makeBackup = async (campaignId: Id, label: string, protect?: Id) => (await createBackup(campaignId, label, protect)) as { sig: string; backupId: Id };

/** `protect`: um backup que está sendo usado agora e não pode sair para dar lugar. */
async function backupNow(campaignId: Id, label: string, protect?: Id) {
  if (label === 'Automático' && !(await db.campaigns.get(campaignId))) return; // excluída em outra aba: não é falha de backup
  const sig = await signature(campaignId);
  const list = await db.backups.where('campaignId').equals(campaignId).sortBy('createdAt');
  if (label === 'Automático' && list.length && list[list.length - 1].sig === sig) return; // nada mudou
  const backup = { id: uid(), campaignId, createdAt: Date.now(), label, data: JSON.stringify(await exportCampaign(campaignId)), sig };
  // confere no mesmo passo: a campanha pode ter sido excluída enquanto era lida, e o backup ficaria perdido
  const add = () => db.transaction('rw', [db.campaigns, db.backups], async () => {
    if (!(await db.campaigns.get(campaignId))) throw new Error('Campanha não encontrada.');
    await db.backups.add(backup);
  });
  try {
    await add();
  } catch (err) {
    if (!isQuotaError(err)) { if (label === 'Automático' && !(await db.campaigns.get(campaignId))) return; throw err; }
    // sem espaço: abre lugar um backup por vez, do menos importante ao mais, e nunca apaga o mais novo
    const keep = pinnedBackups(list);
    const spare = list.slice(0, -1).filter((b) => b.id !== protect).sort((a, b) => Number(keep.has(a.id)) - Number(keep.has(b.id)) || a.createdAt - b.createdAt);
    let saved = false;
    for (const old of spare) {
      await db.backups.delete(old.id);
      try { await add(); saved = true; break; } catch (e) { if (!isQuotaError(e)) throw e; }
    }
    if (!saved) throw err;
  }
  await pruneBackups(campaignId, protect);
  return { sig, backupId: backup.id };
}

/** Os que os automáticos não podem expulsar: o último feito à mão, o último antes de uma exclusão e o último antes de uma troca. */
function pinnedBackups(list: Backup[]): Set<Id> {
  const newest = (ok: (b: Backup) => boolean) => list.filter(ok).reduce<Backup | null>((m, b) => (!m || b.createdAt >= m.createdAt ? b : m), null);
  const pins = [newest((b) => b.label === 'Manual'), newest((b) => b.label.startsWith('Antes de excluir')), newest((b) => b.label === SWAP_LABEL)];
  return new Set(pins.filter((b) => !!b).map((b) => b!.id));
}

/** Mantém os mais novos dentro do limite de quantidade e de espaço. O mais novo e os de pinnedBackups ficam sempre. */
async function pruneBackups(campaignId: Id, protect?: Id) {
  const all = (await db.backups.where('campaignId').equals(campaignId).sortBy('createdAt')).reverse();
  const keep = pinnedBackups(all);
  if (all.length) keep.add(all[0].id);
  if (protect && all.some((b) => b.id === protect)) keep.add(protect);
  // os protegidos ocupam o espaço primeiro; o resto entra do mais novo ao mais velho, enquanto couber
  let total = all.reduce((s, b) => s + (keep.has(b.id) ? b.data.length : 0), 0);
  let count = keep.size;
  const drop = all.filter((b) => {
    if (keep.has(b.id)) return false;
    total += b.data.length; count++;
    return count > MAX_BACKUPS || total > MAX_BACKUP_CHARS;
  });
  if (drop.length) await db.backups.bulkDelete(drop.map((b) => b.id));
}

/** Restaura como cópia, sem sobrescrever a campanha atual. */
export const restoreBackup = (backupId: Id) => withoutHistory(() => restoreBackupRaw(backupId));
async function restoreBackupRaw(backupId: Id) {
  const b = await db.backups.get(backupId);
  if (!b) throw new Error('Backup não encontrado.');
  const when = new Date(b.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  return importCampaign(JSON.parse(b.data), ` (restaurada ${when})`);
}

function downloadText(text: string, filename: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** Vai como .txt: toda IA aceita. */
export const downloadForAi = async (id: Id, name: string) => downloadText(await aiFile(id), `${slug(name)}-para-ia.txt`, 'text/plain');

/** `compact`: sem quebras de linha, para o backup de tudo ocupar menos. */
export function downloadJSON(data: unknown, filename: string, compact = false) {
  let text: string;
  try { text = JSON.stringify(data, null, compact ? undefined : 2); }
  catch (err) {
    if (err instanceof RangeError) throw new Error(compact ? 'As campanhas juntas passam do tamanho máximo de um arquivo. Exporte uma de cada vez.' : 'Esta campanha passa do tamanho máximo de um arquivo. Remova imagens grandes e tente de novo.');
    throw err;
  }
  downloadText(text, filename, 'application/json');
}

export const slug = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'campanha';

// ---------- lembrete de exportação ----------
const EXP_KEY = (id: Id) => `grimorio:exportado:${id}`;
export const lastExported = (id: Id) => { try { return Number(localStorage.getItem(EXP_KEY(id))) || 0; } catch { return 0; } };
const setExported = (id: Id, at: number) => { try { if (at) localStorage.setItem(EXP_KEY(id), String(at)); else localStorage.removeItem(EXP_KEY(id)); } catch { /* sem onde anotar: só o lembrete erra a conta */ } };
export const markExported = (ids: Id[]) => ids.forEach((id) => setExported(id, Date.now()));

/** Exporta e baixa uma campanha, registrando a data (usada pelo lembrete). */
export async function downloadCampaign(id: Id, filename: string) {
  downloadJSON(await exportReadable(id), filename);
  markExported([id]);
}
export async function downloadAll() {
  const all = await exportAll();
  downloadJSON(all, `grimorio-backup-${localDay()}.json`, true);
  markExported(all.map((c) => c.campaign.id));
}
