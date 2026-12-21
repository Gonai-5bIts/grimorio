// Modelo de dados. Todas as referências entre registros usam ids (UUID estáveis).
// Versão do formato de exportação; mude ao alterar a forma dos dados.
export const EXPORT_FORMAT = 'grimorio-campanha';
export const EXPORT_VERSION = 1;

export type Id = string;

export type EntityKind =
  | 'character'
  | 'location'
  | 'organization'
  | 'event'
  | 'item'
  | 'note'
  | 'quest';

export interface CustomField {
  id: Id;
  label: string;
  value: string;
  secret?: boolean;
}

/** Segredo da trama que os jogadores podem descobrir. Pistas = elementos onde ele pode ser achado
 *  (regra das 3 pistas: cada conclusão importante deve ter pelo menos três caminhos). */
export interface SecretItem {
  id: Id;
  text: string;
  clueIds: Id[];
  revealed: boolean;
  revealedIn: Id | null; // sessão em que foi revelado
}

export interface Campaign {
  id: Id;
  name: string;
  description: string;
  system: string; // texto livre: o app não depende de sistema
  relationTypes: RelationType[];
  createdAt: number;
  updatedAt: number;
}

export interface RelationType {
  id: Id;
  label: string; // ex.: "aliado de"
  color: string;
}

export interface Entity {
  id: Id;
  campaignId: Id;
  kind: EntityKind;
  name: string;
  category: string; // NPC, Cidade, Pista... depende do tipo
  image: string; // data URL. No banco fica vazio: a imagem mora na tabela images (ver campaign.tsx)
  summary: string; // descrição curta (aparece no cartão e no nó)
  fields: Record<string, string>; // campos padrão do tipo (ver kinds.ts)
  content: string; // texto longo (anotações) em markdown simples
  secret: string; // observações privadas do mestre
  secrets?: SecretItem[]; // ausente em dados antigos: use secretsOf(e)
  customFields: CustomField[];
  tags: string[];
  favorite: boolean;
  parentId: Id | null; // hierarquia (locais; organizações podem usar)
  pos: { x: number; y: number } | null; // posição no mapa mental
  createdAt: number;
  updatedAt: number;
}

export interface Relationship {
  id: Id;
  campaignId: Id;
  sourceId: Id;
  targetId: Id;
  typeId: Id | null; // RelationType da campanha; null = rótulo livre
  label: string; // rótulo personalizado (sobrepõe o do tipo)
  createdAt: number;
  updatedAt: number;
}

export type ItemStatus = 'planned' | 'done' | 'postponed';

export interface SessionItem {
  id: Id;
  kind: 'objective' | 'event';
  text: string;
  status: ItemStatus;
}

export interface Session {
  id: Id;
  campaignId: Id;
  number: number;
  title: string;
  date: string; // AAAA-MM-DD
  status: 'planned' | 'done';
  items: SessionItem[];
  prep: string;
  notes: string;
  summary: string;
  highlights: string;
  linkedIds: Id[];
  createdAt: number;
  updatedAt: number;
}

export interface Backup {
  id: Id;
  campaignId: Id;
  createdAt: number;
  label: string;
  data: string; // JSON de CampaignExport
  sig?: string; // assinatura barata do conteúdo (evita backup repetido)
}

/** Imagem de um elemento, guardada à parte (id = id do elemento). */
export interface EntityImage {
  id: Id;
  campaignId: Id;
  data: string; // data URL (webp reduzido)
  updatedAt: number;
}

export interface CampaignExport {
  format: typeof EXPORT_FORMAT;
  version: number;
  exportedAt: number;
  campaign: Campaign;
  entities: Entity[];
  relationships: Relationship[];
  sessions: Session[];
}
