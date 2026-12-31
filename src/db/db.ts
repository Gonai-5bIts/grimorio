import Dexie, { type Table } from 'dexie';
import type { AiSend, Backup, Campaign, CampaignMap, Entity, EntityImage, MapImage, Relationship, Session } from './types';

export class GrimorioDB extends Dexie {
  campaigns!: Table<Campaign, string>;
  entities!: Table<Entity, string>;
  images!: Table<EntityImage, string>;
  relationships!: Table<Relationship, string>;
  sessions!: Table<Session, string>;
  backups!: Table<Backup, string>;
  maps!: Table<CampaignMap, string>;
  mapImages!: Table<MapImage, string>;
  aiSends!: Table<AiSend, string>;

  constructor(name = 'grimorio') {
    super(name);
    // Migrações: nunca altere uma versão já publicada; crie a próxima com .upgrade().
    this.version(1).stores({
      campaigns: 'id, updatedAt',
      entities: 'id, campaignId, [campaignId+kind], parentId, updatedAt',
      relationships: 'id, campaignId, sourceId, targetId',
      sessions: 'id, campaignId, [campaignId+number]',
      backups: 'id, campaignId, createdAt',
    });
    // v2: imagens saem da tabela de elementos. Assim editar um texto não relê
    // todas as imagens da campanha (as consultas reativas releem a tabela toda).
    this.version(2).stores({ images: 'id, campaignId' }).upgrade(async (tx) => {
      const ents = tx.table<Entity, string>('entities');
      const withImg = (await ents.toArray()).filter((e) => e.image);
      await tx.table<EntityImage, string>('images').bulkPut(
        withImg.map((e) => ({ id: e.id, campaignId: e.campaignId, data: e.image, updatedAt: e.updatedAt })),
      );
      await ents.toCollection().modify((e) => { if (e.image) e.image = ''; });
    });
    // v3: mapas (imagem + marcadores + links externos); a imagem fica à parte, como em v2
    this.version(3).stores({ maps: 'id, campaignId', mapImages: 'id, campaignId' });
    // v4: o que foi mandado para uma IA, para comparar quando a resposta voltar
    this.version(4).stores({ aiSends: 'id, campaignId' });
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
