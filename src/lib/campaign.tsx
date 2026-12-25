import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { Campaign, Entity, Id, Relationship, RelationType, Session } from '../db/types';
import { KINDS } from './kinds';
import { buildMentions, linkName, type Mentions } from './links';
import { normed, norm } from './search';

export interface CampaignData {
  campaign: Campaign;
  entities: Entity[];
  byId: Map<Id, Entity>;
  relationships: Relationship[];
  sessions: Session[];
  relType: (id: Id | null) => RelationType | undefined;
  /** conexões de cada elemento, calculadas uma vez por mudança nos dados */
  conns: Map<Id, Connection[]>;
  /** quem cita cada elemento com [[Nome]] */
  mentions: Map<Id, Mentions>;
}

const Ctx = createContext<CampaignData | null>(null);

/** Carrega a campanha inteira com consultas reativas: qualquer gravação no banco
 *  atualiza todas as telas (fichas, listas, mapa) automaticamente.
 *  As imagens vêm de uma consulta separada, que só roda quando uma imagem muda. */
export function CampaignProvider({ id, children, notFound }: { id: Id; children: ReactNode; notFound: ReactNode }) {
  const campaign = useLiveQuery(() => db.campaigns.get(id), [id], null as Campaign | null | undefined);
  const raw = useLiveQuery(() => db.entities.where('campaignId').equals(id).toArray(), [id]);
  const images = useLiveQuery(async () => {
    const m = new Map<Id, string>();
    (await db.images.where('campaignId').equals(id).toArray()).forEach((i) => m.set(i.id, i.data));
    return m;
  }, [id]);
  const relationships = useLiveQuery(() => db.relationships.where('campaignId').equals(id).toArray(), [id]);
  const sessions = useLiveQuery(() => db.sessions.where('campaignId').equals(id).sortBy('number'), [id]);

  const entities = useMemo(
    () => (raw && images ? raw.map((e) => (images.has(e.id) ? { ...e, image: images.get(e.id)! } : e)) : undefined),
    [raw, images],
  );

  const value = useMemo<CampaignData | null>(() => {
    if (!campaign || !entities || !relationships || !sessions) return null;
    const byId = new Map(entities.map((e) => [e.id, e]));
    const types = new Map(campaign.relationTypes.map((t) => [t.id, t]));
    const relType = (tid: Id | null) => (tid ? types.get(tid) : undefined);
    return { campaign, entities, byId, relationships, sessions, relType, conns: buildConnections(entities, byId, relationships, relType), mentions: buildMentions(entities, sessions) };
  }, [campaign, entities, relationships, sessions]);

  if (campaign === undefined) return <>{notFound}</>;
  if (!value) return null; // carregando (leva milissegundos)
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCampaign() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCampaign fora de CampaignProvider');
  return v;
}

/** Sugestões para o "[[" dos campos de texto: nomes que começam com o digitado vêm primeiro. */
export function useLinkSuggest() {
  const { entities } = useCampaign();
  return useCallback((q: string) => {
    const n = norm(q.trim());
    const starts: string[] = []; const has: string[] = [];
    for (const e of entities) {
      const name = normed(e).name;
      if (name.startsWith(n)) starts.push(e.name); else if (n && name.includes(n)) has.push(e.name);
    }
    return [...new Set([...starts.sort((a, b) => a.length - b.length), ...has].map(linkName))];
  }, [entities]);
}

/** Acha o elemento citado por [[Nome]] (sem acento nem maiúsculas). */
export function useResolve() {
  const { entities } = useCampaign();
  return useMemo(() => {
    const m = new Map<string, Entity>();
    for (const e of entities) { const n = linkName(normed(e).name).trim(); if (!m.has(n)) m.set(n, e); }
    return (name: string) => m.get(norm(name.trim()));
  }, [entities]);
}

/** Sessão do modo mesa: ?s=<id>, senão a próxima planejada, senão a última. */
export function pickSession(sessions: Session[], wanted: string | null): Session | undefined {
  const w = wanted && sessions.find((x) => x.id === wanted); if (w) return w;
  const sorted = [...sessions].sort((a, b) => a.number - b.number);
  return sorted.find((s) => s.status === 'planned') ?? sorted.at(-1);
}

export interface Connection {
  key: string;
  other: Entity;
  label: string;
  color: string;
  outgoing: boolean;
  source: 'rel' | 'ref' | 'parent' | 'child';
  relId?: Id;
}

/** Todas as conexões de um elemento: relacionamentos, campos de referência
 *  (ex.: localização atual) e hierarquia. Uma única fonte para ficha e mapa. */
export function connectionsOf(id: Id, d: CampaignData): Connection[] {
  return d.conns.get(id) ?? [];
}

/** Índice de conexões de todos os elementos numa passada só (antes era uma
 *  varredura completa por elemento: quadrático em campanhas grandes). */
function buildConnections(
  entities: Entity[], byId: Map<Id, Entity>, relationships: Relationship[], relType: CampaignData['relType'],
): Map<Id, Connection[]> {
  const out = new Map<Id, Connection[]>();
  const push = (id: Id, c: Connection) => { let l = out.get(id); if (!l) out.set(id, l = []); l.push(c); };
  for (const r of relationships) {
    const s = byId.get(r.sourceId); const t = byId.get(r.targetId);
    if (!s || !t) continue;
    const rt = relType(r.typeId);
    const label = r.label || rt?.label || 'relacionado a';
    const color = rt?.color ?? '#a8a296';
    push(s.id, { key: r.id, other: t, label, color, outgoing: true, source: 'rel', relId: r.id });
    if (s.id !== t.id) push(t.id, { key: r.id, other: s, label, color, outgoing: false, source: 'rel', relId: r.id });
  }
  // referências por campo, nos dois sentidos
  for (const e of entities) {
    for (const f of KINDS[e.kind].fields) {
      if (!f.ref) continue;
      const target = e.fields[f.key];
      const other = target ? byId.get(target) : undefined;
      if (!other) continue;
      const key = `${e.id}:${f.key}`;
      push(e.id, { key, other, label: f.label.toLowerCase(), color: KINDS[f.ref].color, outgoing: true, source: 'ref' });
      if (other.id !== e.id) push(other.id, { key, other: e, label: f.label.toLowerCase(), color: KINDS[e.kind].color, outgoing: false, source: 'ref' });
    }
  }
  for (const e of entities) {
    const p = e.parentId ? byId.get(e.parentId) : undefined;
    if (p) push(e.id, { key: `parent:${e.id}`, other: p, label: 'fica em', color: KINDS[e.kind].color, outgoing: true, source: 'parent' });
  }
  for (const c of entities) {
    const p = c.parentId ? byId.get(c.parentId) : undefined;
    if (p) push(p.id, { key: `parent:${c.id}`, other: c, label: 'contém', color: KINDS[c.kind].color, outgoing: true, source: 'child' });
  }
  return out;
}

/** Caminho hierárquico: Reino › Cidade › Distrito */
export function ancestry(e: Entity, d: CampaignData): Entity[] {
  const chain: Entity[] = [];
  const seen = new Set<Id>();
  let cur = e.parentId ? d.byId.get(e.parentId) : undefined;
  while (cur && !seen.has(cur.id)) { chain.unshift(cur); seen.add(cur.id); cur = cur.parentId ? d.byId.get(cur.parentId) : undefined; }
  return chain;
}
