import { dropDrafts, dropStash } from '../lib/draft';
import { withoutHistory } from '../lib/history';
import { db } from './db';
import type {
  Campaign, CampaignCover, CampaignMap, Entity, EntityKind, Id, Relationship, Session,
} from './types';
import { DEFAULT_RELATION_TYPES, KINDS } from '../lib/kinds';
import { linkKey, renameInText, secretsOf } from '../lib/links';
import { localDay } from '../lib/format';

export const uid = (): Id => crypto.randomUUID();
const now = () => Date.now();

/** Alteração pronta ou calculada sobre o registro atual do banco. Use a função para listas e
 *  objetos (segredos, itens, campos): a gravação com atraso não pode partir de uma cópia antiga. */
export type Patch<T> = Partial<T> | ((cur: T) => Partial<T>);
const resolvePatch = <T>(patch: Patch<T>, cur: T): Partial<T> => (typeof patch === 'function' ? patch(cur) : patch);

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

export const updateCampaign = (id: Id, patch: Patch<Campaign>) =>
  db.transaction('rw', db.campaigns, async () => {
    const c = await db.campaigns.get(id);
    if (c) await db.campaigns.update(id, { ...resolvePatch(patch, c), updatedAt: now() });
  });

/** Troca a capa. `image` só vale para a capa de imagem; nas outras, a imagem antiga sai do banco. */
export const setCover = (id: Id, cover: CampaignCover | null, image = '') =>
  db.transaction('rw', [db.campaigns, db.images], async () => {
    if (!(await db.campaigns.get(id))) return;
    if (cover?.kind === 'image' && !image) throw new Error('Escolha uma imagem para a capa.');
    await writeImage({ id, campaignId: id }, cover?.kind === 'image' ? image : '');
    await db.campaigns.update(id, { cover, updatedAt: now() });
  });

export const deleteCampaign = (id: Id) => withoutHistory(() => deleteCampaignRaw(id));
async function deleteCampaignRaw(id: Id) {
  const sessions = await db.sessions.where('campaignId').equals(id).primaryKeys();
  await db.transaction('rw', [db.campaigns, db.entities, db.images, db.relationships, db.sessions, db.backups, db.maps, db.mapImages, db.aiSends], async () => {
    await db.aiSends.where('campaignId').equals(id).delete();
    await db.maps.where('campaignId').equals(id).delete();
    await db.mapImages.where('campaignId').equals(id).delete();
    await db.entities.where('campaignId').equals(id).delete();
    await db.images.where('campaignId').equals(id).delete();
    await db.relationships.where('campaignId').equals(id).delete();
    await db.sessions.where('campaignId').equals(id).delete();
    await db.backups.where('campaignId').equals(id).delete();
    await db.campaigns.delete(id);
  });
  sessions.forEach(dropDrafts); dropDrafts(id); dropStash(id);
}

// ---------- Entidades ----------
export function blankEntity(campaignId: Id, kind: EntityKind, patch: Partial<Entity> = {}): Entity {
  return {
    id: uid(), campaignId, kind, name: '', category: KINDS[kind].defaultCategory ?? KINDS[kind].categories[0] ?? '',
    image: '', summary: '', fields: {}, content: '', secret: '', secrets: [], customFields: [], tags: [],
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

export const updateEntity = (id: Id, change: Patch<Entity>) =>
  db.transaction('rw', [db.entities, db.images, db.campaigns], async () => {
    const e = await db.entities.get(id);
    if (!e) return;
    const patch = resolvePatch(change, e);
    // evita ciclos na hierarquia
    if (patch.parentId && (await isDescendant(patch.parentId, id))) {
      throw new Error('Um local não pode ficar dentro de si mesmo ou de um sublocal seu.');
    }
    const { image, ...rest } = patch;
    if (image !== undefined) await writeImage(e, image);
    await db.entities.update(id, { ...rest, updatedAt: now() });
    await touchCampaign(e.campaignId);
  });

/** Imagens ficam em tabela própria (ver db.ts, versão 2). */
async function writeImage(e: Pick<Entity, 'id' | 'campaignId'>, data: string) {
  if (data) await db.images.put({ id: e.id, campaignId: e.campaignId, data, updatedAt: now() });
  else await db.images.delete(e.id);
}

/**
 * Depois de renomear um elemento, atualiza os [[links]] que citavam o nome antigo.
 * Se outro elemento ainda usa o nome antigo, os links continuam valendo para ele: nada muda.
 * Se outro já usa o nome NOVO, também nada muda (os links iriam para o elemento errado) e retorna null.
 */
export async function renameLinks(id: Id, oldName: string, newName: string): Promise<number | null> {
  const e = await db.entities.get(id);
  if (!e || linkKey(oldName) === linkKey(newName)) return 0;
  let changed = 0;
  let taken = false;
  await db.transaction('rw', [db.entities, db.sessions, db.campaigns, db.maps], async () => {
    const all = await db.entities.where('campaignId').equals(e.campaignId).toArray();
    if (all.some((o) => o.id !== id && linkKey(o.name) === linkKey(oldName))) return;
    if (all.some((o) => o.id !== id && linkKey(o.name) === linkKey(newName))) { taken = true; return; }
    const fix = (t: string) => renameInText(t, oldName, newName);
    for (const o of all) {
      const refs = new Set(KINDS[o.kind].fields.filter((f) => f.ref).map((f) => f.key));
      const patch: Partial<Entity> = {
        summary: fix(o.summary), content: fix(o.content), secret: fix(o.secret),
        fields: Object.fromEntries(Object.entries(o.fields).map(([k, v]) => [k, refs.has(k) ? v : fix(v)])),
        customFields: o.customFields.map((f) => ({ ...f, value: fix(f.value) })),
        secrets: secretsOf(o).map((x) => ({ ...x, text: fix(x.text) })),
      };
      if (JSON.stringify(patch) !== JSON.stringify({
        summary: o.summary, content: o.content, secret: o.secret, fields: o.fields, customFields: o.customFields, secrets: secretsOf(o),
      })) { await db.entities.update(o.id, patch); changed++; }
    }
    for (const s of await db.sessions.where('campaignId').equals(e.campaignId).toArray()) {
      const patch = {
        prep: fix(s.prep), notes: fix(s.notes), summary: fix(s.summary), highlights: fix(s.highlights),
        items: s.items.map((i) => ({ ...i, text: fix(i.text) })),
      };
      if (JSON.stringify(patch) !== JSON.stringify({ prep: s.prep, notes: s.notes, summary: s.summary, highlights: s.highlights, items: s.items })) {
        await db.sessions.update(s.id, patch); changed++;
      }
    }
    for (const m of await db.maps.where('campaignId').equals(e.campaignId).toArray()) {
      const description = fix(m.description); const pins = m.pins.map((p) => ({ ...p, note: fix(p.note) }));
      if (description !== m.description || pins.some((p, i) => p.note !== m.pins[i].note)) { await db.maps.update(m.id, { description, pins }); changed++; }
    }
  });
  return taken ? null : changed;
}

/** posição no mapa: não conta como "modificação" na atividade recente */
export const setPosition = (id: Id, pos: { x: number; y: number } | null) =>
  db.entities.update(id, { pos });

/** várias de uma vez: a tela atualiza uma vez só */
export const setPositions = (list: Iterable<[Id, { x: number; y: number }]>) =>
  db.transaction('rw', db.entities, async () => { for (const [id, pos] of list) await db.entities.update(id, { pos }); });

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
  await db.transaction('rw', [db.entities, db.images, db.relationships, db.sessions, db.campaigns, db.maps], async () => {
    await db.images.delete(id);
    // marcadores e local de mapas que apontavam para o elemento
    for (const m of await db.maps.where('campaignId').equals(e.campaignId).toArray()) {
      const patch: Partial<CampaignMap> = {};
      if (m.locationId === id) patch.locationId = null;
      if (m.pins.some((p) => p.entityId === id)) patch.pins = m.pins.map((p) => (p.entityId === id ? { ...p, entityId: null } : p));
      if (Object.keys(patch).length) await db.maps.update(m.id, patch);
    }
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
      const sec = secretsOf(o);
      if (sec.some((x) => x.clueIds.includes(id))) patch.secrets = sec.map((x) => ({ ...x, clueIds: x.clueIds.filter((c) => c !== id) }));
      if (Object.keys(patch).length) await db.entities.update(o.id, patch);
    }
    const sessions = await db.sessions.where('campaignId').equals(e.campaignId).toArray();
    for (const s of sessions) {
      const patch: Partial<Session> = {};
      if (s.linkedIds.includes(id)) patch.linkedIds = s.linkedIds.filter((x) => x !== id);
      if (s.turns?.list.some((f) => f.entityId === id)) patch.turns = { ...s.turns, list: s.turns.list.map((f) => (f.entityId === id ? { ...f, entityId: null, name: e.name } : f)) }; // o combate segue, só com o nome
      if (Object.keys(patch).length) await db.sessions.update(s.id, patch);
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
    date: localDay(), status: 'planned', items: [],
    prep: '', notes: '', summary: '', highlights: '', linkedIds: [],
    createdAt: now(), updatedAt: now(), ...patch,
  };
  await db.sessions.add(s);
  await touchCampaign(campaignId);
  return s;
}

export const updateSession = (id: Id, patch: Patch<Session>) =>
  db.transaction('rw', [db.sessions, db.campaigns], async () => {
    const s = await db.sessions.get(id);
    if (!s) return;
    await db.sessions.update(id, { ...resolvePatch(patch, s), updatedAt: now() });
    await touchCampaign(s.campaignId);
  });

/** Exclui a sessão; segredos revelados nela continuam revelados, só perdem a data. */
export async function deleteSession(id: Id) {
  const s = await db.sessions.get(id);
  if (!s) return;
  await db.transaction('rw', [db.entities, db.sessions], async () => {
    for (const o of await db.entities.where('campaignId').equals(s.campaignId).toArray()) {
      const sec = secretsOf(o);
      if (sec.some((x) => x.revealedIn === id)) await db.entities.update(o.id, { secrets: sec.map((x) => (x.revealedIn === id ? { ...x, revealedIn: null } : x)) });
    }
    await db.sessions.delete(id);
  });
  dropDrafts(id);
}

// ---------- Mapas ----------
export function blankMap(campaignId: Id, patch: Partial<CampaignMap> = {}): CampaignMap {
  return {
    id: uid(), campaignId, name: 'Novo mapa', description: '', locationId: null, image: '', imageW: 0, imageH: 0,
    scale: null, links: [], pins: [], createdAt: now(), updatedAt: now(), ...patch,
  };
}

export async function createMap(campaignId: Id, patch: Partial<CampaignMap> = {}) {
  const m = blankMap(campaignId, patch);
  await db.transaction('rw', [db.maps, db.mapImages, db.campaigns], async () => {
    await db.maps.add({ ...m, image: '' });
    if (m.image) await db.mapImages.put({ id: m.id, campaignId, data: m.image, updatedAt: now() });
    await touchCampaign(campaignId);
  });
  return m;
}

export async function updateMap(id: Id, patch: Patch<CampaignMap>) {
  await db.transaction('rw', [db.maps, db.mapImages, db.campaigns], async () => {
    const m = await db.maps.get(id); // lido e gravado na mesma transação: rótulo e nota juntos não se atropelam
    if (!m) throw new Error('Este mapa não existe mais: ele foi excluído, talvez em outra aba.');
    const { image, ...rest } = resolvePatch(patch, m);
    if (image !== undefined) {
      if (image) await db.mapImages.put({ id, campaignId: m.campaignId, data: image, updatedAt: now() });
      else await db.mapImages.delete(id);
    }
    await db.maps.update(id, { ...rest, updatedAt: now() });
    await touchCampaign(m.campaignId);
  });
}

/** Exclui o mapa; marcadores de outros mapas que levavam a ele deixam de levar. */
export async function deleteMap(id: Id) {
  const m = await db.maps.get(id);
  if (!m) return;
  await db.transaction('rw', [db.maps, db.mapImages, db.campaigns], async () => {
    for (const o of await db.maps.where('campaignId').equals(m.campaignId).toArray()) {
      if (o.pins.some((p) => p.mapId === id)) await db.maps.update(o.id, { pins: o.pins.map((p) => (p.mapId === id ? { ...p, mapId: null } : p)) });
    }
    const c = await db.campaigns.get(m.campaignId);
    if (c?.party?.mapId === id) await db.campaigns.update(c.id, { party: null });
    await db.mapImages.delete(id);
    await db.maps.delete(id);
    await touchCampaign(m.campaignId);
  });
}

/** Aceita só http(s): javascript:, data: e afins nunca viram link clicável. */
export function safeUrl(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch { return null; }
}
