import type { Pace, Travel } from '../db/types';
import { norm } from './search';

// Viagem nos mapas: quanto tempo um caminho leva. O mapa pode estar em km, léguas ou qualquer nome que o mestre invente.

/** Metros de cada unidade que o app sabe converter. Uma légua varia por época e lugar: aqui vale 6 km. */
const METERS: [string[], number][] = [
  [['m', 'metro', 'metros'], 1], [['km', 'quilometro', 'quilometros'], 1000], [['mi', 'milha', 'milhas'], 1609.344],
  [['legua', 'leguas'], 6000], [['pe', 'pes', 'ft'], 0.3048],
];
const meters = (unit: string) => METERS.find(([names]) => names.includes(norm(unit.trim())))?.[1];
export const UNITS = ['km', 'm', 'milhas', 'léguas'];

/** Converte entre unidades; null quando uma delas é inventada (hexágonos, dias de marcha) e a outra é diferente. */
export function convert(v: number, from: string, to: string): number | null {
  if (norm(from.trim()) === norm(to.trim())) return v;
  const a = meters(from); const b = meters(to);
  return a && b ? (v * a) / b : null;
}

export const DEFAULT_TRAVEL: Travel = {
  hours: 8,
  paces: [
    { id: 'pe', name: 'A pé', speed: 4, unit: 'km' }, { id: 'cavalo', name: 'A cavalo', speed: 7, unit: 'km' },
    { id: 'carroca', name: 'Carroça', speed: 3, unit: 'km' }, { id: 'barco', name: 'Barco', speed: 9, unit: 'km' },
  ],
};

/** Horas para andar a distância nesse ritmo; null se as unidades não se convertem. */
export function hoursFor(distance: number, unit: string, pace: Pace): number | null {
  const d = convert(distance, unit, pace.unit);
  return d === null ? null : d / pace.speed;
}
/** Quanto se anda num dia de viagem, na unidade do mapa. */
export function perDay(t: Travel, pace: Pace, unit: string): number | null {
  return convert(pace.speed * t.hours, pace.unit, unit);
}

/** "40 min", "3 h 20 min", "2 dias e 3 h". O dia tem as horas de viagem da campanha, não 24. */
export function timeText(hours: number, dayHours: number): string {
  if (hours * 60 < 1) return 'menos de 1 min';
  let min = Math.round(hours * 60); const day = Math.round(dayHours * 60);
  if (min > day) min = Math.round(min / 60) * 60; // viagem de dias: minuto não importa
  const days = min >= day ? Math.floor(min / day) : 0; const rest = min - days * day;
  const h = Math.floor(rest / 60); const m = rest % 60;
  const short = [h ? `${h} h` : '', m && !(days && h) ? `${m} min` : ''].filter(Boolean).join(' ');
  if (!days) return short;
  return `${days.toLocaleString('pt-BR')} ${days === 1 ? 'dia' : 'dias'}${short ? ` e ${short}` : ''}`;
}

/** Passo "redondo" (1, 2, 5, 10…) para o controle do alcance. */
export function niceStep(max: number): number {
  const raw = max / 200; const p = 10 ** Math.floor(Math.log10(raw)); const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

const good = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max;
/** Lê os ritmos de qualquer origem; sem nenhum aproveitável, a campanha volta aos de fábrica. */
export function cleanTravel(v: unknown, newId: () => string): Travel | undefined {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>; const seen = new Set<string>();
  const paces = (Array.isArray(o.paces) ? o.paces : []).flatMap((x) => {
    if (typeof x !== 'object' || x === null || typeof x.name !== 'string' || !x.name.trim() || !good(x.speed, 1e6)) return [];
    const id = typeof x.id === 'string' && x.id && !seen.has(x.id) ? x.id : newId(); seen.add(id);
    return [{ id, name: x.name.trim().slice(0, 30), speed: x.speed, unit: typeof x.unit === 'string' && x.unit.trim() ? x.unit.trim().slice(0, 20) : 'km' }];
  }).slice(0, 12);
  return paces.length ? { hours: good(o.hours, 24) ? o.hours : DEFAULT_TRAVEL.hours, paces } : undefined;
}
