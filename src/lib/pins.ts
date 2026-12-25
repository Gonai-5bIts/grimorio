import {
  Anchor, Axe, Bed, Beer, Bird, BookOpen, Bug, Castle, Church, CircleQuestionMark, Coins, Compass, Crown, DoorOpen, Eye, Fish, Flag, Flame,
  FlaskConical, Footprints, Gem, Ghost, Hammer, HeartPulse, House, KeyRound, Landmark, LockKeyhole, MapPin as PinIcon, Moon, Mountain, Music, Package, PawPrint,
  Pickaxe, Ear, ScrollText, Shield, Ship, Skull, Snowflake, Sparkles, Star, Store, Sun, Swords, Tent, Trees, TriangleAlert, User, Users, Waves, Wheat,
  type LucideIcon,
} from 'lucide-react';
import { KINDS } from './kinds';
import type { CampaignMap, Entity, EntityKind, Id, MapPin, PinKnown, PinLook, PinShape, PinSize, PinStyle } from '../db/types';

// Aparência dos marcadores: formatos, ícones, cores e modelos prontos.
// No arquivo vão só as nossas chaves ("castelo"), nunca o nome do ícone na biblioteca, que pode mudar.

export const SHAPES: { id: PinShape; label: string }[] = [
  { id: 'alfinete', label: 'Alfinete' }, { id: 'circulo', label: 'Círculo' }, { id: 'escudo', label: 'Escudo' },
  { id: 'losango', label: 'Losango' }, { id: 'bandeira', label: 'Bandeira' }, { id: 'icone', label: 'Só o ícone' },
];
export const SIZES: { id: PinSize; label: string; px: number }[] = [
  { id: 'p', label: 'Pequeno', px: 24 }, { id: 'm', label: 'Médio', px: 32 }, { id: 'g', label: 'Grande', px: 44 },
];

interface IconDef { label: string; icon: LucideIcon; words?: string }
/** Por tema, na ordem em que aparecem. `words`: outras palavras que a busca aceita. */
export const ICON_GROUPS: { label: string; icons: Record<string, IconDef> }[] = [
  { label: 'Lugares', icons: {
    castelo: { label: 'Castelo', icon: Castle, words: 'cidade fortaleza forte' }, casa: { label: 'Casa', icon: House, words: 'vila aldeia' },
    taverna: { label: 'Taverna', icon: Beer, words: 'bar cerveja estalagem' }, loja: { label: 'Loja', icon: Store, words: 'mercado comercio' },
    templo: { label: 'Templo', icon: Church, words: 'igreja santuario' }, ruina: { label: 'Ruína', icon: Landmark, words: 'monumento antigo governo' },
    oficina: { label: 'Oficina', icon: Hammer, words: 'ferreiro forja' }, mina: { label: 'Mina', icon: Pickaxe, words: 'caverna' },
    fazenda: { label: 'Fazenda', icon: Wheat, words: 'campo plantacao' }, porto: { label: 'Porto', icon: Anchor, words: 'ancora docas' },
    acampamento: { label: 'Acampamento', icon: Tent, words: 'barraca descanso' }, descanso: { label: 'Descanso', icon: Bed, words: 'cama hospedaria pousada' },
    porta: { label: 'Porta', icon: DoorOpen, words: 'entrada saida masmorra passagem' },
  } },
  { label: 'Natureza', icons: {
    floresta: { label: 'Floresta', icon: Trees, words: 'arvore mata bosque' }, montanha: { label: 'Montanha', icon: Mountain, words: 'serra pico' },
    agua: { label: 'Água', icon: Waves, words: 'mar rio lago' }, fogo: { label: 'Fogo', icon: Flame, words: 'vulcao chama' },
    gelo: { label: 'Gelo', icon: Snowflake, words: 'neve frio' }, sol: { label: 'Sol', icon: Sun, words: 'deserto dia' }, lua: { label: 'Lua', icon: Moon, words: 'noite' },
  } },
  { label: 'Perigos', icons: {
    caveira: { label: 'Caveira', icon: Skull, words: 'morte perigo chefe' }, combate: { label: 'Combate', icon: Swords, words: 'batalha espadas luta emboscada' },
    alerta: { label: 'Alerta', icon: TriangleAlert, words: 'perigo armadilha cuidado' }, fantasma: { label: 'Fantasma', icon: Ghost, words: 'assombracao espirito' },
    monstro: { label: 'Monstro', icon: Bug, words: 'inseto praga criatura' }, fera: { label: 'Fera', icon: PawPrint, words: 'animal pata lobo' }, machado: { label: 'Machado', icon: Axe, words: 'bandido barbaro' },
  } },
  { label: 'Pessoas', icons: {
    pessoa: { label: 'Pessoa', icon: User, words: 'npc personagem' }, grupo: { label: 'Grupo', icon: Users, words: 'faccao gangue povo' },
    coroa: { label: 'Coroa', icon: Crown, words: 'rei rainha nobre' }, guarda: { label: 'Guarda', icon: Shield, words: 'escudo defesa soldado' },
    curandeiro: { label: 'Curandeiro', icon: HeartPulse, words: 'cura hospital' }, musica: { label: 'Música', icon: Music, words: 'bardo festa' },
  } },
  { label: 'Tesouros e pistas', icons: {
    tesouro: { label: 'Tesouro', icon: Gem, words: 'joia gema' }, ouro: { label: 'Ouro', icon: Coins, words: 'moeda dinheiro' }, chave: { label: 'Chave', icon: KeyRound },
    missao: { label: 'Missão', icon: ScrollText, words: 'pergaminho quest contrato' }, livro: { label: 'Livro', icon: BookOpen, words: 'biblioteca saber' },
    magia: { label: 'Magia', icon: Sparkles, words: 'encanto brilho' }, pocao: { label: 'Poção', icon: FlaskConical, words: 'alquimia laboratorio' }, carga: { label: 'Carga', icon: Package, words: 'caixa bau item' },
    pista: { label: 'Pista', icon: Eye, words: 'olho segredo vigia' }, misterio: { label: 'Mistério', icon: CircleQuestionMark, words: 'duvida desconhecido rumor' },
  } },
  { label: 'Viagem e sinais', icons: {
    local: { label: 'Local', icon: PinIcon, words: 'ponto marcador' }, bandeira: { label: 'Bandeira', icon: Flag, words: 'territorio objetivo' }, estrela: { label: 'Estrela', icon: Star, words: 'favorito importante' },
    navio: { label: 'Navio', icon: Ship, words: 'barco' }, trilha: { label: 'Trilha', icon: Footprints, words: 'pegadas rastro' }, bussola: { label: 'Bússola', icon: Compass, words: 'exploracao' },
    ave: { label: 'Ave', icon: Bird, words: 'passaro corvo' }, peixe: { label: 'Peixe', icon: Fish, words: 'pesca' },
  } },
];
export const ICONS: Record<string, IconDef> = Object.assign(Object.create(null), ...ICON_GROUPS.map((g) => g.icons));

/** Paleta com nome: leitor de tela e dica dizem "Azul", não "#5b8fd0". */
export const PIN_COLORS: { hex: string; label: string }[] = [
  { hex: '#d9a648', label: 'Ouro' }, { hex: '#c8613c', label: 'Ferrugem' }, { hex: '#b03a3a', label: 'Vermelho' }, { hex: '#8a5a83', label: 'Ameixa' }, { hex: '#6d5bb0', label: 'Roxo' },
  { hex: '#2f6ea8', label: 'Azul' }, { hex: '#2f8f8b', label: 'Água' }, { hex: '#4a8347', label: 'Verde' }, { hex: '#7a5a3c', label: 'Couro' }, { hex: '#33373d', label: 'Carvão' }, { hex: '#ece4d6', label: 'Osso' },
];

/** Jeito de um marcador: é copiado para ele ao aplicar, então mudar um modelo não mexe nos marcadores prontos. */
export type Brush = Pick<PinStyle, 'color' | 'look'>;
export const PRESETS: PinStyle[] = [
  { id: 'cidade', name: 'Cidade', color: '#2f6ea8', look: { shape: 'escudo', icon: 'castelo', size: 'g' } },
  { id: 'taverna', name: 'Taverna', color: '#d9a648', look: { shape: 'alfinete', icon: 'taverna' } },
  { id: 'masmorra', name: 'Masmorra', color: '#33373d', look: { shape: 'losango', icon: 'porta' } },
  { id: 'perigo', name: 'Perigo', color: '#b03a3a', look: { shape: 'losango', icon: 'caveira' } },
  { id: 'tesouro', name: 'Tesouro', color: '#d9a648', look: { shape: 'circulo', icon: 'tesouro' } },
  { id: 'missao', name: 'Missão', color: '#6d5bb0', look: { shape: 'bandeira', icon: 'missao' } },
  { id: 'acampamento', name: 'Acampamento', color: '#4a8347', look: { shape: 'alfinete', icon: 'acampamento' } },
  { id: 'porto', name: 'Porto', color: '#2f8f8b', look: { shape: 'alfinete', icon: 'porto' } },
];
/** Marcador novo sem modelo escolhido: o ícone segue o que for ligado a ele. */
export const DEFAULT_BRUSH: Brush = { color: PIN_COLORS[0].hex, look: { shape: 'alfinete' } };

/** Ainda com a cara de fábrica, assume a cor do tipo do elemento; aparência escolhida à mão fica. */
export const colorFor = (b: { color: string; look?: PinLook }, kind: EntityKind) =>
  (b.color === DEFAULT_BRUSH.color && !b.look?.icon && !b.look?.text ? KINDS[kind].color : b.color);

/** O que o grupo sabe de um ponto. Anotação do mestre: não esconde nada de ninguém. */
export const KNOWN: { id: PinKnown; label: string; short: string; icon: LucideIcon }[] = [
  { id: 'mestre', label: 'Só eu sei', short: 'Só eu sei', icon: LockKeyhole },
  { id: 'ouviu', label: 'O grupo ouviu falar', short: 'Ouviu falar', icon: Ear },
  { id: 'foi', label: 'O grupo já foi', short: 'Já foi', icon: Footprints },
];
export const cleanKnown = (v: unknown): PinKnown | undefined => KNOWN.find((k) => k.id === v)?.id;

/** Filtro de "Mostrar". Lista vazia ou texto vazio = não filtra por aquilo. */
export interface PinFilter { kinds: (EntityKind | 'solto')[]; known: (PinKnown | 'nada')[]; tag: string }
export const NO_FILTER: PinFilter = { kinds: [], known: [], tag: '' };
export const isFiltering = (f: PinFilter) => f.kinds.length > 0 || f.known.length > 0 || !!f.tag;
export function passes(p: MapPin, e: Entity | undefined, f: PinFilter): boolean {
  return (!f.kinds.length || f.kinds.includes(e?.kind ?? 'solto')) && (!f.known.length || f.known.includes(p.known ?? 'nada')) && (!f.tag || !!e?.tags.includes(f.tag));
}

/** Lê uma aparência de qualquer origem (arquivo, navegador): valor desconhecido cai no padrão. */
export function cleanLook(v: unknown): PinLook | undefined {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const look: PinLook = {};
  if (SHAPES.some((s) => s.id === o.shape)) look.shape = o.shape as PinShape;
  if (typeof o.icon === 'string' && o.icon in ICONS) look.icon = o.icon;
  if (typeof o.text === 'string' && o.text.trim()) look.text = [...o.text.trim()].slice(0, 3).join('');
  if (o.photo === true) look.photo = true;
  if (SIZES.some((s) => s.id === o.size)) look.size = o.size as PinSize;
  return Object.keys(look).length ? look : undefined;
}
export const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
export function cleanStyles(v: unknown, newId: () => string): PinStyle[] {
  const seen = new Set<string>();
  return (Array.isArray(v) ? v : []).flatMap((x) => {
    if (typeof x !== 'object' || x === null || typeof x.name !== 'string' || !x.name.trim() || !isHex(x.color)) return [];
    const id = typeof x.id === 'string' && x.id && !seen.has(x.id) ? x.id : newId();
    seen.add(id);
    return [{ id, name: x.name.trim().slice(0, 40), color: x.color, look: cleanLook(x.look) ?? {} }];
  }).slice(0, 60);
}

/** Tinta clara ou escura por cima da cor escolhida, a que contrastar mais (razão de contraste da WCAG). */
export function inkFor(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (l + 0.05) / 0.0585 >= 1.05 / (l + 0.05) ? '#17120c' : '#ffffff';
}

export const pinPx = (p: Pick<MapPin, 'look'>) => SIZES.find((s) => s.id === (p.look?.size ?? 'm'))!.px;
/** Do ponto marcado até o meio do desenho, em px de tela (o alfinete encosta a ponta, o ícone solto fica em cima). */
export function pinCenter(p: Pick<MapPin, 'look'>): { x: number; y: number } {
  const s = pinPx(p);
  switch (p.look?.shape) {
    case 'icone': return { x: 0, y: 0 };
    case 'alfinete': return { x: 0, y: -s * 0.58 };
    case 'bandeira': return { x: s * 0.336, y: -s * 0.61 };
    default: return { x: 0, y: -(s / 2 + 6) };
  }
}

/** Nome mostrado do marcador: o próprio, senão o do elemento, senão o do mapa ligado. */
export const pinName = (p: MapPin, byId: Map<Id, Entity>, maps: CampaignMap[]) =>
  p.label.trim() || (p.entityId && byId.get(p.entityId)?.name) || (p.mapId && maps.find((m) => m.id === p.mapId)?.name) || '';
/** O mesmo, com algo para listas e leitor de tela quando não há nome. */
export const pinTitle = (...a: Parameters<typeof pinName>) => pinName(...a) || (a[0].look?.text ? `Marcador ${a[0].look.text}` : 'Marcador');

/** Próximo da série ao duplicar: "3" vira "4", "A" vira "B"; outro texto fica igual. */
export function nextText(t: string): string {
  if (/^\d{1,3}$/.test(t)) return t === '999' ? t : String(Number(t) + 1);
  if (/^[A-Ya-y]$/.test(t)) return String.fromCharCode(t.charCodeAt(0) + 1);
  return t;
}
