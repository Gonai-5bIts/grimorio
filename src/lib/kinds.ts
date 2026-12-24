import type { EntityKind } from '../db/types';
import {
  User, MapPin, Shield, CalendarClock, Gem, NotebookPen, Flag, type LucideIcon,
} from 'lucide-react';

export interface FieldDef {
  key: string;
  label: string;
  multiline?: boolean;
  /** campo que guarda o id de outra entidade (ex.: localização atual) */
  ref?: EntityKind;
}

export interface KindDef {
  kind: EntityKind;
  label: string;
  plural: string;
  section: string; // rota
  icon: LucideIcon;
  color: string; // cor do tipo (nó, chip, borda)
  categories: string[];
  /** categoria de um elemento novo; sem isto, a primeira da lista */
  defaultCategory?: string;
  fields: FieldDef[];
  hasContent?: boolean; // texto longo
  hierarchical?: boolean;
}

export const KINDS: Record<EntityKind, KindDef> = {
  character: {
    kind: 'character', label: 'Personagem', plural: 'Personagens', section: 'personagens',
    icon: User, color: '#e0a045',
    categories: ['NPC', 'Antagonista', 'Aliado', 'Personagem de jogador', 'Secundário'],
    fields: [
      { key: 'age', label: 'Idade' },
      { key: 'occupation', label: 'Ocupação' },
      { key: 'locationId', label: 'Localização atual', ref: 'location' },
      { key: 'appearance', label: 'Descrição física', multiline: true },
      { key: 'personality', label: 'Personalidade', multiline: true },
      { key: 'history', label: 'História', multiline: true },
      { key: 'goals', label: 'Objetivos', multiline: true },
      { key: 'motivation', label: 'Motivação', multiline: true },
    ],
  },
  location: {
    kind: 'location', label: 'Local', plural: 'Locais', section: 'locais',
    icon: MapPin, color: '#6fb38a', hierarchical: true,
    defaultCategory: '',
    categories: ['Reino', 'Região', 'Cidade', 'Vila', 'Distrito', 'Floresta', 'Masmorra', 'Construção', 'Sala', 'Estabelecimento', 'Outro'],
    fields: [
      { key: 'history', label: 'História', multiline: true },
      { key: 'features', label: 'Características importantes', multiline: true },
    ],
  },
  organization: {
    kind: 'organization', label: 'Organização', plural: 'Organizações', section: 'organizacoes',
    icon: Shield, color: '#6f9fd8', hierarchical: true,
    categories: ['Facção', 'Guilda', 'Culto', 'Governo', 'Família', 'Bando', 'Outra'],
    fields: [
      { key: 'goals', label: 'Objetivos', multiline: true },
      { key: 'resources', label: 'Recursos', multiline: true },
      { key: 'headquartersId', label: 'Sede', ref: 'location' },
    ],
  },
  event: {
    kind: 'event', label: 'Evento', plural: 'Eventos', section: 'eventos',
    icon: CalendarClock, color: '#d9705f',
    categories: ['Passado', 'Em andamento', 'Futuro', 'Planejado'],
    fields: [
      { key: 'when', label: 'Quando' },
      { key: 'locationId', label: 'Onde', ref: 'location' },
      { key: 'consequences', label: 'Consequências', multiline: true },
    ],
  },
  item: {
    kind: 'item', label: 'Objeto', plural: 'Objetos', section: 'objetos',
    icon: Gem, color: '#b48ad0',
    defaultCategory: '',
    categories: ['Arma', 'Artefato', 'Documento', 'Chave', 'Tesouro', 'Outro'],
    fields: [
      { key: 'ownerId', label: 'Portador', ref: 'character' },
      { key: 'properties', label: 'Propriedades', multiline: true },
    ],
  },
  quest: {
    kind: 'quest', label: 'Missão', plural: 'Missões', section: 'missoes',
    icon: Flag, color: '#d6c15a',
    categories: ['Principal', 'Secundária', 'Pessoal', 'Concluída', 'Falhou'],
    fields: [
      { key: 'giverId', label: 'Quem ofereceu', ref: 'character' },
      { key: 'reward', label: 'Recompensa' },
      { key: 'steps', label: 'Etapas', multiline: true },
    ],
  },
  note: {
    kind: 'note', label: 'Anotação', plural: 'Anotações', section: 'anotacoes',
    icon: NotebookPen, color: '#a8a296', hasContent: true,
    categories: ['Ideia', 'Segredo', 'Pista', 'Teoria', 'História', 'Descrição', 'Mundo', 'Planejamento', 'Livre'],
    fields: [],
  },
};

/** Ligação mais provável entre dois tipos, na ordem em que a frase se lê ("Mira mora em Taverna"). */
const LIKELY: Partial<Record<`${EntityKind}>${EntityKind}`, string>> = {
  'character>location': 'mora em', 'event>location': 'aconteceu em', 'character>organization': 'trabalha para',
  'character>event': 'participou de', 'organization>event': 'participou de', 'item>character': 'pertence a',
  'item>organization': 'pertence a', 'location>organization': 'pertence a', 'character>note': 'citado em',
  'location>note': 'citado em', 'organization>note': 'citado em', 'item>note': 'citado em', 'event>note': 'citado em', 'quest>note': 'citado em',
};
/** `swap`: a frase começa pelo segundo. Sem palpite (dois personagens, por exemplo), a pessoa escolhe. */
export function likelyRelation(a: EntityKind, b: EntityKind): { label: string; swap: boolean } | null {
  const direct = LIKELY[`${a}>${b}`]; if (direct) return { label: direct, swap: false };
  const back = LIKELY[`${b}>${a}`]; return back ? { label: back, swap: true } : null;
}

export const KIND_ORDER: EntityKind[] = ['character', 'location', 'organization', 'event', 'item', 'quest', 'note'];

export const kindBySection = (s: string) => KIND_ORDER.find((k) => KINDS[k].section === s);

export const DEFAULT_RELATION_TYPES: { label: string; color: string }[] = [
  { label: 'aliado de', color: '#6fb38a' },
  { label: 'amigo de', color: '#8cc7a0' },
  { label: 'rival de', color: '#e0a045' },
  { label: 'inimigo de', color: '#d9705f' },
  { label: 'parente de', color: '#c99be0' },
  { label: 'lidera', color: '#6f9fd8' },
  { label: 'trabalha para', color: '#8fb0d8' },
  { label: 'mora em', color: '#9bbf7a' },
  { label: 'aconteceu em', color: '#d99a7a' },
  { label: 'participou de', color: '#d98f8f' },
  { label: 'pertence a', color: '#b48ad0' },
  { label: 'citado em', color: '#a8a296' },
];
