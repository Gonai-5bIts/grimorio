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
  pinStyles?: PinStyle[]; // modelos de marcador salvos pelo mestre
  cover?: CampaignCover | null; // capa na tela inicial; sem isto, o app escolhe
  party?: PartySpot | null; // onde o grupo está agora: um lugar só na campanha
  travel?: Travel; // ritmos de viagem; sem isto, os de fábrica (lib/travel.ts)
  origin?: Id; // a campanha de onde esta veio, em outro aparelho (lib: db/lineage.ts)
  versions?: string[]; // impressões digitais dos envios e chegadas, para saber qual cópia é a mais nova
  createdAt: number;
  updatedAt: number;
}

/** Ritmo de viagem: `speed` é quanto se anda numa hora, em `unit`. */
export interface Pace { id: Id; name: string; speed: number; unit: string }
export interface Travel { hours: number; paces: Pace[] } // hours: horas de viagem num dia

/** Capa do cartão na tela inicial. A imagem enviada mora na tabela images, com o id da campanha. */
export interface CampaignCover {
  kind: 'stars' | 'map' | 'image';
  mapId?: Id;
  x?: number; y?: number; // enquadramento, de 0 a 1; sem isto, o meio
  at?: number; // quando foi salva: renova a miniatura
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

/** Participante da ordem de iniciativa. */
export interface Fighter {
  id: Id;
  name: string; // vale quando não há ficha, ou se ela for excluída
  entityId: Id | null;
  init: number | null;
  note: string; // vida, condição: texto livre
  loose?: boolean; // número digitado que ainda não mudou a pessoa de lugar (a página fechou no meio)
  out?: boolean; // continua na lista, mas não tem turno
  copy?: number; // "Goblin 2": o número de quem entrou com nome repetido
}
/** Ordem de iniciativa. A ordem da lista é a que vale (lib/turns.ts). */
export interface Turns { round: number; at: Id | null; list: Fighter[]; low?: boolean } // at: de quem é a vez; low: o menor número age primeiro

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
  turns?: Turns | null; // iniciativa em andamento
  createdAt: number;
  updatedAt: number;
}

/** Um arquivo que foi para a IA: como a campanha estava, o que ela já escreveu depois e os ids que usou. Só textos. */
export interface AiSend { id: Id; campaignId: Id; createdAt: number; orig: CampaignExport; view: CampaignExport; ids: [string, string][] }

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

/** Link externo de um mapa (site onde o mapa vive, referência, imagem hospedada fora...). */
export interface MapLink {
  id: Id;
  label: string;
  url: string; // só http(s)
}

/** Marcador num mapa de imagem. x/y vão de 0 a 1 (fração da largura/altura da imagem),
 *  assim continuam no lugar com qualquer zoom ou tamanho de tela. */
export interface MapPin {
  id: Id;
  x: number;
  y: number;
  label: string; // texto livre (aparece quando não há elemento ou para sobrepor o nome)
  entityId: Id | null; // abre a ficha do elemento
  mapId: Id | null; // ou leva para outro mapa (ex.: reino › cidade)
  color: string; // #rrggbb
  note: string;
  known?: PinKnown; // o que o grupo sabe deste ponto; ausente = não anotado
  look?: PinLook; // ausente em marcadores antigos: círculo com o ícone automático
}

export type PinKnown = 'mestre' | 'ouviu' | 'foi';
/** Lugar do grupo num mapa, em fração da imagem (0 a 1), como os marcadores. */
export interface PartySpot { mapId: Id; x: number; y: number }

export type PinShape = 'alfinete' | 'circulo' | 'escudo' | 'losango' | 'bandeira' | 'icone';
export type PinSize = 'p' | 'm' | 'g';
/** Aparência do marcador. No meio vale, nesta ordem: foto, texto, ícone; sem nenhum, o ícone do que está ligado a ele. */
export interface PinLook {
  shape?: PinShape;
  icon?: string; // chave de ICONS (lib/pins.ts)
  text?: string; // até 3 caracteres
  photo?: boolean; // usa a imagem da ficha; é só um sinal, nunca uma cópia da imagem
  size?: PinSize;
}
/** Modelo de marcador. Aplicar copia cor e aparência para o marcador. */
export interface PinStyle { id: Id; name: string; color: string; look: PinLook }

export interface CampaignMap {
  id: Id;
  campaignId: Id;
  name: string;
  description: string;
  locationId: Id | null; // local que o mapa representa (opcional)
  image: string; // data URL. No banco fica vazio: mora na tabela mapImages (como as imagens dos elementos)
  imageW: number; // tamanho original, para manter a proporção
  imageH: number;
  scale: { units: number; label: string; px: number } | null; // régua: px da imagem = units label (ex.: 100 px = 5 km)
  links: MapLink[];
  pins: MapPin[];
  createdAt: number;
  updatedAt: number;
}

export interface MapImage {
  id: Id; // = id do mapa
  campaignId: Id;
  data: string;
  updatedAt: number;
}

/** Mapa mental em forma de árvore, como aparece no arquivo (nomes em português: é para ser lido). */
export interface MindTreeNode {
  id: Id;
  nome?: string;
  ligacao: string; // "→ lidera" (de cima para este) ou "← mora em" (deste para o de cima)
  filhos: MindTreeNode[];
}
export interface MindTree {
  posicoes: 'manter' | 'automaticas';
  centro: Id | null;
  ramos: MindTreeNode[];
  soltos: MindTreeNode[];
}

export interface CampaignExport {
  format: typeof EXPORT_FORMAT;
  version: number;
  exportedAt: number;
  campaign: Campaign & { coverImage?: string }; // a imagem da capa vai junto no arquivo
  entities: Entity[];
  relationships: Relationship[];
  sessions: Session[];
  maps?: CampaignMap[]; // ausente em arquivos antigos
  mapaMental?: MindTree | null; // só em arquivos baixados ou feitos por fora
}
