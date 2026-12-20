import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { Campaign, Entity, Id, Relationship, RelationType, Session } from '../db/types';
import { KINDS } from './kinds';

export interface CampaignData {
  campaign: Campaign;
  entities: Entity[];
  byId: Map<Id, Entity>;
  relationships: Relationship[];
  sessions: Session[];
  relType: (id: Id | null) => RelationType | undefined;
}

const Ctx = createContext<CampaignData | null>(null);

/** Carrega a campanha inteira com consultas reativas: qualquer gravação no banco
 *  atualiza todas as telas (fichas, listas, mapa) automaticamente. */
export function CampaignProvider({ id, children, notFound }: { id: Id; children: ReactNode; notFound: ReactNode }) {
  const campaign = useLiveQuery(() => db.campaigns.get(id), [id], null as Campaign | null | undefined);
  const entities = useLiveQuery(() => db.entities.where('campaignId').equals(id).toArray(), [id]);
  const relationships = useLiveQuery(() => db.relationships.where('campaignId').equals(id).toArray(), [id]);
  const sessions = useLiveQuery(() => db.sessions.where('campaignId').equals(id).sortBy('number'), [id]);

  const value = useMemo<CampaignData | null>(() => {
    if (!campaign || !entities || !relationships || !sessions) return null;
    const byId = new Map(entities.map((e) => [e.id, e]));
    const types = new Map(campaign.relationTypes.map((t) => [t.id, t]));
    return { campaign, entities, byId, relationships, sessions, relType: (tid) => (tid ? types.get(tid) : undefined) };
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
  const out: Connection[] = [];
  const self = d.byId.get(id);
  if (!self) return out;
  for (const r of d.relationships) {
    if (r.sourceId !== id && r.targetId !== id) continue;
    const outgoing = r.sourceId === id;
    const other = d.byId.get(outgoing ? r.targetId : r.sourceId);
    if (!other) continue;
    const t = d.relType(r.typeId);
    out.push({ key: r.id, other, label: r.label || t?.label || 'relacionado a', color: t?.color ?? '#a8a296', outgoing, source: 'rel', relId: r.id });
  }
  // referências por campo, nos dois sentidos
  for (const e of d.entities) {
    for (const f of KINDS[e.kind].fields) {
      if (!f.ref) continue;
      const target = e.fields[f.key];
      if (!target) continue;
      if (e.id === id && d.byId.has(target)) {
        out.push({ key: `${e.id}:${f.key}`, other: d.byId.get(target)!, label: f.label.toLowerCase(), color: KINDS[f.ref].color, outgoing: true, source: 'ref' });
      } else if (target === id) {
        out.push({ key: `${e.id}:${f.key}`, other: e, label: f.label.toLowerCase(), color: KINDS[e.kind].color, outgoing: false, source: 'ref' });
      }
    }
  }
  if (self.parentId && d.byId.has(self.parentId)) {
    out.push({ key: `parent:${id}`, other: d.byId.get(self.parentId)!, label: 'fica em', color: KINDS[self.kind].color, outgoing: true, source: 'parent' });
  }
  for (const c of d.entities) {
    if (c.parentId === id) out.push({ key: `parent:${c.id}`, other: c, label: 'contém', color: KINDS[c.kind].color, outgoing: true, source: 'child' });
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
