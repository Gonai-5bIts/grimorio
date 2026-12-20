import { db } from './db';
import { uid } from './repo';
import {
  EXPORT_FORMAT, EXPORT_VERSION, type CampaignExport, type Entity, type Id,
} from './types';
import { KINDS, KIND_ORDER } from '../lib/kinds';
import { withoutHistory } from '../lib/history';

export async function exportCampaign(campaignId: Id): Promise<CampaignExport> {
  const campaign = await db.campaigns.get(campaignId);
  if (!campaign) throw new Error('Campanha não encontrada.');
  const [entities, relationships, sessions] = await Promise.all([
    db.entities.where('campaignId').equals(campaignId).toArray(),
    db.relationships.where('campaignId').equals(campaignId).toArray(),
    db.sessions.where('campaignId').equals(campaignId).toArray(),
  ]);
  return { format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: Date.now(), campaign, entities, relationships, sessions };
}

export async function exportAll(): Promise<CampaignExport[]> {
  const cs = await db.campaigns.toArray();
  return Promise.all(cs.map((c) => exportCampaign(c.id)));
}

const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null;

/** Valida a estrutura mínima; lança erro legível se algo estiver errado. */
export function validateExport(v: unknown): CampaignExport {
  if (!isObj(v) || v.format !== EXPORT_FORMAT) throw new Error('Arquivo não é uma campanha exportada pelo Grimório.');
  if (typeof v.version !== 'number' || v.version > EXPORT_VERSION) throw new Error('Arquivo criado por uma versão mais nova do app.');
  if (!isObj(v.campaign) || typeof v.campaign.name !== 'string') throw new Error('Dados da campanha ausentes.');
  for (const k of ['entities', 'relationships', 'sessions'] as const) {
    if (!Array.isArray(v[k])) throw new Error(`Lista "${k}" ausente ou inválida.`);
  }
  for (const e of v.entities) {
    if (!isObj(e) || typeof e.id !== 'string' || !KIND_ORDER.includes(e.kind)) throw new Error('Elemento inválido no arquivo.');
  }
  return v as CampaignExport;
}

/**
 * Importa como campanha NOVA, gerando ids novos (evita colisão ao importar
 * duas vezes o mesmo arquivo) e remapeando todas as referências.
 */
export const importCampaign = (raw: unknown, nameSuffix = ''): Promise<Id> => withoutHistory(() => importCampaignRaw(raw, nameSuffix));
async function importCampaignRaw(raw: unknown, nameSuffix: string): Promise<Id> {
  const data = validateExport(raw);
  const map = new Map<Id, Id>();
  const m = (id: Id | null | undefined) => (id ? map.get(id) ?? null : null);
  const campaignId = uid();
  data.entities.forEach((e) => map.set(e.id, uid()));
  const relTypes = (data.campaign.relationTypes ?? []).map((t) => {
    const nid = uid(); map.set(t.id, nid); return { ...t, id: nid };
  });

  const entities: Entity[] = data.entities.map((e) => {
    const fields = { ...(e.fields ?? {}) };
    KINDS[e.kind].fields.filter((f) => f.ref).forEach((f) => { if (fields[f.key]) fields[f.key] = m(fields[f.key]) ?? ''; });
    return {
      ...e,
      id: map.get(e.id)!, campaignId, fields,
      parentId: m(e.parentId),
      tags: e.tags ?? [], customFields: e.customFields ?? [],
      content: e.content ?? '', secret: e.secret ?? '', image: e.image ?? '', summary: e.summary ?? '',
      favorite: !!e.favorite, pos: e.pos ?? null,
    };
  });
  const relationships = data.relationships
    .filter((r) => map.has(r.sourceId) && map.has(r.targetId))
    .map((r) => ({ ...r, id: uid(), campaignId, sourceId: map.get(r.sourceId)!, targetId: map.get(r.targetId)!, typeId: m(r.typeId) }));
  const sessions = data.sessions.map((s) => ({
    ...s, id: uid(), campaignId,
    linkedIds: (s.linkedIds ?? []).map((x) => map.get(x)).filter(Boolean) as Id[],
    items: s.items ?? [],
  }));

  await db.transaction('rw', [db.campaigns, db.entities, db.relationships, db.sessions], async () => {
    await db.campaigns.add({
      ...data.campaign, id: campaignId, relationTypes: relTypes,
      name: data.campaign.name + nameSuffix, updatedAt: Date.now(),
    });
    await db.entities.bulkAdd(entities);
    await db.relationships.bulkAdd(relationships);
    await db.sessions.bulkAdd(sessions);
  });
  return campaignId;
}

/** Aceita um arquivo de campanha ou um backup completo (lista). Retorna ids criados. */
export async function importFile(text: string): Promise<Id[]> {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new Error('O arquivo não é um JSON válido.'); }
  const list = Array.isArray(parsed) ? parsed : [parsed];
  if (!list.length) throw new Error('O arquivo está vazio.');
  list.forEach(validateExport); // valida tudo antes de gravar qualquer coisa
  const ids: Id[] = [];
  for (const item of list) ids.push(await importCampaign(item));
  return ids;
}

// ---------- Backups automáticos (dentro do IndexedDB) ----------
const MAX_BACKUPS = 10;

export async function createBackup(campaignId: Id, label = 'Automático') {
  const data = JSON.stringify(await exportCampaign(campaignId));
  const last = await db.backups.where('campaignId').equals(campaignId).sortBy('createdAt');
  if (label === 'Automático' && last.length && last[last.length - 1].data === data) return; // nada mudou
  await db.backups.add({ id: uid(), campaignId, createdAt: Date.now(), label, data });
  const all = await db.backups.where('campaignId').equals(campaignId).sortBy('createdAt');
  const excess = all.length - MAX_BACKUPS;
  if (excess > 0) await db.backups.bulkDelete(all.slice(0, excess).map((b) => b.id));
}

/** Restaura como cópia, sem sobrescrever a campanha atual. */
export const restoreBackup = (backupId: Id) => withoutHistory(() => restoreBackupRaw(backupId));
async function restoreBackupRaw(backupId: Id) {
  const b = await db.backups.get(backupId);
  if (!b) throw new Error('Backup não encontrado.');
  const when = new Date(b.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  return importCampaign(JSON.parse(b.data), ` (restaurada ${when})`);
}

export function downloadJSON(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const slug = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'campanha';

// ---------- lembrete de exportação ----------
const EXP_KEY = (id: Id) => `grimorio:exportado:${id}`;
export const lastExported = (id: Id) => Number(localStorage.getItem(EXP_KEY(id))) || 0;
const markExported = (ids: Id[]) => ids.forEach((id) => localStorage.setItem(EXP_KEY(id), String(Date.now())));

/** Exporta e baixa uma campanha, registrando a data (usada pelo lembrete). */
export async function downloadCampaign(id: Id, filename: string) {
  downloadJSON(await exportCampaign(id), filename);
  markExported([id]);
}
export async function downloadAll() {
  const all = await exportAll();
  downloadJSON(all, `grimorio-backup-${new Date().toISOString().slice(0, 10)}.json`);
  markExported(all.map((c) => c.campaign.id));
}
