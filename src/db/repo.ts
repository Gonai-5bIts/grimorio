import { withoutHistory } from '../lib/history';
import { db } from './db';
import type {
  Campaign, Entity, EntityKind, Id, Relationship, Session,
} from './types';
import { DEFAULT_RELATION_TYPES, KINDS } from '../lib/kinds';

export const uid = (): Id => crypto.randomUUID();
const now = () => Date.now();

const touchCampaign = (campaignId: Id) =>
  db.campaigns.update(campaignId, { updatedAt: now() });

// ---------- Campanhas ----------
export async function createCampaign(name: string, description = '', system = ''): Promise<Campaign> {
  const c: Campaign = {
    id: uid(), name: name.trim() || 'Nova campanha', description, system,
    relationTypes: DEFAULT_RELATION_TYPES.map((t) => ({ id: uid(), ...t })),
    createdAt: now(), updatedAt: now(),
  };
  await db.campaigns.add(c);
  return c;
}

export const updateCampaign = (id: Id, patch: Partial<Campaign>) =>
  db.campaigns.update(id, { ...patch, updatedAt: now() });

export const deleteCampaign = (id: Id) => withoutHistory(() => deleteCampaignRaw(id));
async function deleteCampaignRaw(id: Id) {
  await db.transaction('rw', [db.campaigns, db.entities, db.images, db.relationships, db.sessions, db.backups], async () => {
    await db.entities.where('campaignId').equals(id).delete();
    await db.images.where('campaignId').equals(id).delete();
    await db.relationships.where('campaignId').equals(id).delete();
    await db.sessions.where('campaignId').equals(id).delete();
    await db.backups.where('campaignId').equals(id).delete();
    await db.campaigns.delete(id);
  });
}

// ---------- Entidades ----------
export function blankEntity(campaignId: Id, kind: EntityKind, patch: Partial<Entity> = {}): Entity {
  return {
    id: uid(), campaignId, kind, name: '', category: KINDS[kind].defaultCategory ?? KINDS[kind].categories[0] ?? '',
    image: '', summary: '', fields: {}, content: '', secret: '', customFields: [], tags: [],
    favorite: false, parentId: null, pos: null, createdAt: now(), updatedAt: now(),
    ...patch,
  };
}

export async function createEntity(campaignId: Id, kind: EntityKind, patch: Partial<Entity> = {}) {
  const e = blankEntity(campaignId, kind, patch);
  if (!e.name.trim()) e.name = `${KINDS[kind].label} sem nome`;
  await db.entities.add({ ...e, image: '' });
  if (e.image) await writeImage(e, e.image);
  await touchCampaign(campaignId);
  return e;
}

export async function updateEntity(id: Id, patch: Partial<Entity>) {
  const e = await db.entities.get(id);
  if (!e) return;
  // evita ciclos na hierarquia
  if (patch.parentId && (await isDescendant(patch.parentId, id))) {
    throw new Error('Um local não pode ficar dentro de si mesmo ou de um sublocal seu.');
  }
  const { image, ...rest } = patch;
  if (image !== undefined) await writeImage(e, image);
  await db.entities.update(id, { ...rest, updatedAt: now() });
  await touchCampaign(e.campaignId);
}

/** Imagens ficam em tabela própria (ver db.ts, versão 2). */
async function writeImage(e: Pick<Entity, 'id' | 'campaignId'>, data: string) {
  if (data) await db.images.put({ id: e.id, campaignId: e.campaignId, data, updatedAt: now() });
  else await db.images.delete(e.id);
}

/** posição no mapa: não conta como "modificação" na atividade recente */
export const setPosition = (id: Id, pos: { x: number; y: number } | null) =>
  db.entities.update(id, { pos });

async function isDescendant(candidate: Id, ancestor: Id): Promise<boolean> {
  let cur: Id | null = candidate;
  const seen = new Set<Id>();
  while (cur && !seen.has(cur)) {
    if (cur === ancestor) return true;
    seen.add(cur);
    cur = (await db.entities.get(cur))?.parentId ?? null;
  }
  return false;
}

/** Exclui a entidade e limpa todas as referências a ela. */
export async function deleteEntity(id: Id) {
  const e = await db.entities.get(id);
  if (!e) return;
  await db.transaction('rw', [db.entities, db.images, db.relationships, db.sessions, db.campaigns], async () => {
    await db.images.delete(id);
    await db.relationships.where('sourceId').equals(id).delete();
    await db.relationships.where('targetId').equals(id).delete();
    const all = await db.entities.where('campaignId').equals(e.campaignId).toArray();
    for (const o of all) {
      const patch: Partial<Entity> = {};
      if (o.parentId === id) patch.parentId = e.parentId; // filhos sobem um nível
      const refKeys = KINDS[o.kind].fields.filter((f) => f.ref).map((f) => f.key);
      if (refKeys.some((k) => o.fields[k] === id)) {
        patch.fields = { ...o.fields };
        refKeys.forEach((k) => { if (patch.fields![k] === id) patch.fields![k] = ''; });
      }
      if (Object.keys(patch).length) await db.entities.update(o.id, patch);
    }
    const sessions = await db.sessions.where('campaignId').equals(e.campaignId).toArray();
    for (const s of sessions) {
      if (s.linkedIds.includes(id)) await db.sessions.update(s.id, { linkedIds: s.linkedIds.filter((x) => x !== id) });
    }
    await db.entities.delete(id);
    await touchCampaign(e.campaignId);
  });
}

// ---------- Relacionamentos ----------
export async function createRelationship(
  campaignId: Id, sourceId: Id, targetId: Id, typeId: Id | null, label = '',
) {
  if (sourceId === targetId) throw new Error('Um elemento não pode se relacionar consigo mesmo.');
  const r: Relationship = {
    id: uid(), campaignId, sourceId, targetId, typeId, label, createdAt: now(), updatedAt: now(),
  };
  await db.relationships.add(r);
  await touchCampaign(campaignId);
  return r;
}

export const updateRelationship = (id: Id, patch: Partial<Relationship>) =>
  db.relationships.update(id, { ...patch, updatedAt: now() });

export const deleteRelationship = (id: Id) => db.relationships.delete(id);

// ---------- Sessões ----------
export async function createSession(campaignId: Id, patch: Partial<Session> = {}) {
  const last = await db.sessions.where('campaignId').equals(campaignId).toArray();
  const number = last.reduce((m, s) => Math.max(m, s.number), 0) + 1;
  const s: Session = {
    id: uid(), campaignId, number, title: `Sessão ${number}`,
    date: new Date().toISOString().slice(0, 10), status: 'planned', items: [],
    prep: '', notes: '', summary: '', highlights: '', linkedIds: [],
    createdAt: now(), updatedAt: now(), ...patch,
  };
  await db.sessions.add(s);
  await touchCampaign(campaignId);
  return s;
}

export async function updateSession(id: Id, patch: Partial<Session>) {
  await db.sessions.update(id, { ...patch, updatedAt: now() });
  const s = await db.sessions.get(id);
  if (s) await touchCampaign(s.campaignId);
}

export const deleteSession = (id: Id) => db.sessions.delete(id);
