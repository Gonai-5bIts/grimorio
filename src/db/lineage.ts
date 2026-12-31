import { KINDS } from '../lib/kinds';
import { norm } from '../lib/search';
import type { Campaign, CampaignExport, Entity, Id } from './types';

// Reconhecer a mesma campanha em dois aparelhos. Importar cria ids novos, então comparar ids não basta:
//   origin    o id da campanha onde tudo começou; vai no arquivo e fica em todas as cópias
//   versions  impressões digitais do conteúdo em cada envio e chegada; dizem qual cópia veio de qual
// A impressão ignora ids e datas: a mesma campanha tem a mesma impressão no computador e no celular.

const MAX_VERSIONS = 2000; // a cópia em pasta anota uma a cada 5 min de edição; são uns 12 caracteres cada
export const isUid = (v: unknown): v is Id => typeof v === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
export const cleanVersions = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && /^[a-z0-9]{1,16}$/.test(x)).slice(-MAX_VERSIONS) : []);
export const addVersion = (list: string[] | undefined, v: string) => [...(list ?? []).filter((x) => x !== v), v].slice(-MAX_VERSIONS);

/** cyrb53: rápida e boa o bastante para dizer "é igual" (não serve para segurança). */
function hash(s: string): string {
  let a = 0xdeadbeef; let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** O que muda sem a pessoa ter escrito nada. */
const SKIP = new Set(['id', 'campaignId', 'createdAt', 'updatedAt', 'pos', 'at', 'origin', 'versions']);
/** Campos que guardam o id de outro registro: vale para quem apontam, não o id. */
const REFS = new Set(['parentId', 'entityId', 'mapId', 'locationId', 'typeId', 'sourceId', 'targetId', 'revealedIn', 'clueIds', 'linkedIds']);

const keyOf = (e: Entity) => `${e.kind}:${e.name}:${e.createdAt}`;

/** Impressão digital de tudo que foi escrito, menos a posição dos cartões no mapa mental. Espera dados de `validateExport`. */
export function coreOf(d: CampaignExport): string {
  // uma lista por tipo de registro: um mapa e um local podem ter o mesmo id (na campanha de exemplo têm)
  const refs = new Map<Id, string>(d.entities.map((e) => [e.id, keyOf(e)]));
  const other: Record<string, Map<Id, string>> = {
    typeId: new Map(d.campaign.relationTypes.map((t) => [t.id, t.label])),
    mapId: new Map((d.maps ?? []).map((m) => [m.id, `mapa:${m.name}:${m.createdAt}`])),
    revealedIn: new Map(d.sessions.map((s) => [s.id, `sessao:${s.number}:${s.createdAt}`])),
  };
  const blank = (v: unknown) => v === undefined || v === null || v === '' || v === false || (typeof v === 'object' && (Array.isArray(v) ? !v.length : !Object.keys(v as object).length));
  const canon = (v: unknown, key = ''): unknown => {
    if (REFS.has(key)) { // quem aponta para algo que não existe mais não conta: a importação limpa
      const one = (x: unknown) => (other[key] ?? refs).get(x as Id);
      return Array.isArray(v) ? v.map(one).filter(Boolean) : one(v);
    }
    if (Array.isArray(v)) return v.map((x) => canon(x));
    if (typeof v !== 'object' || v === null) return v;
    const out: [string, unknown][] = [];
    for (const k of Object.keys(v).sort()) {
      if (SKIP.has(k)) continue;
      const x = canon((v as Record<string, unknown>)[k], k);
      if (!blank(x)) out.push([k, x]);
    }
    return Object.fromEntries(out);
  };
  const entity = (e: Entity) => {
    const fields = { ...e.fields };
    for (const f of KINDS[e.kind].fields) if (f.ref && fields[f.key]) fields[f.key] = refs.get(fields[f.key]) ?? '';
    return [JSON.stringify(canon({ ...e, fields: null })), JSON.stringify(Object.entries(fields).filter(([, x]) => x).sort(([a], [b]) => (a < b ? -1 : 1)))].join();
  };
  // de quem é a vez conta como mudança; vale o lugar na lista, porque o id pode mudar na importação
  const turnOf = (s: CampaignExport['sessions'][number]) => { const i = s.turns?.list.findIndex((f) => f.id === s.turns!.at) ?? -1; return i < 0 ? [] : [i]; };
  const rows = (list: string[]) => hash(list.map(hash).sort().join());
  return hash([
    JSON.stringify(canon(d.campaign)), rows(d.entities.map(entity)),
    rows(d.relationships.filter((r) => refs.has(r.sourceId) && refs.has(r.targetId)).map((r) => JSON.stringify(canon(r)))),
    rows(d.sessions.map((s) => JSON.stringify([canon(s), ...turnOf(s)]))), rows((d.maps ?? []).map((m) => JSON.stringify(canon(m)))),
  ].join());
}
/** Onde está cada cartão do mapa mental. Os sem lugar ficam de fora: o app acha um para eles sozinho. */
export const layoutOf = (d: CampaignExport) => new Map(d.entities.flatMap((e) => (e.pos ? [[keyOf(e), `${Math.round(e.pos.x)},${Math.round(e.pos.y)}`] as const] : [])));

/** Como o arquivo se compara com a campanha daqui:
 *  same      iguais                       layout  só muda a posição dos cartões no mapa mental
 *  newer     o arquivo continua a daqui   older   a daqui continua o arquivo
 *  both      cada uma tem mudanças que a outra não tem (ou não dá para saber) */
export type Relation = 'same' | 'layout' | 'newer' | 'older' | 'both';
/** Algum cartão que existe nas duas está em lugar diferente? */
export const moved = (a: Map<string, string>, b: Map<string, string>) => [...a].some(([k, at]) => b.has(k) && b.get(k) !== at);
export interface Print { core: string; layout: Map<string, string>; versions: string[] }
export function compare(file: Print, here: Print): Relation {
  if (file.core === here.core) return moved(file.layout, here.layout) ? 'layout' : 'same';
  const ahead = file.versions.includes(here.core); const behind = here.versions.includes(file.core);
  return ahead === behind ? 'both' : ahead ? 'newer' : 'older';
}

/** É a mesma campanha? As importadas antes de existir `origin` são reconhecidas pelo instante de criação e pelo nome. */
export function sameCampaign(a: Campaign, b: Campaign): boolean {
  const ids = (c: Campaign) => [c.id, c.origin].filter(isUid);
  return ids(a).some((x) => ids(b).includes(x)) || (a.createdAt === b.createdAt && norm(a.name) === norm(b.name));
}
