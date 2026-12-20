import Dexie, { type Table } from 'dexie';
import type { Backup, Campaign, Entity, Relationship, Session } from './types';

export class GrimorioDB extends Dexie {
  campaigns!: Table<Campaign, string>;
  entities!: Table<Entity, string>;
  relationships!: Table<Relationship, string>;
  sessions!: Table<Session, string>;
  backups!: Table<Backup, string>;

  constructor(name = 'grimorio') {
    super(name);
    this.version(1).stores({
      campaigns: 'id, updatedAt',
      entities: 'id, campaignId, [campaignId+kind], parentId, updatedAt',
      relationships: 'id, campaignId, sourceId, targetId',
      sessions: 'id, campaignId, [campaignId+number]',
      backups: 'id, campaignId, createdAt',
    });
  }
}

export const db = new GrimorioDB();

/** Pede ao navegador armazenamento persistente (não é apagado sob pressão de espaço). */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
