import { create } from 'zustand';

// Aparência deste navegador: tema e quantidade de animação. O index.html aplica as duas antes da primeira
// pintura (senão a tela piscaria); se mudar uma chave ou um valor aqui, mude lá também.
export type Theme = 'light' | 'dark';
export type ThemePref = Theme | 'system';
/** full: tudo. calm: só a resposta aos cliques, nada se mexe sozinho. off: sem animação. */
export type Motion = 'full' | 'calm' | 'off';

const KEY = 'grimorio:tema';
const MOTION_KEY = 'grimorio:movimento';
const COLORS: Record<Theme, string> = { light: '#eef0e6', dark: '#121826' };
const media = (q: string) => (typeof matchMedia === 'function' ? matchMedia(q) : undefined);
const systemDark = media('(prefers-color-scheme: dark)');
const systemCalm = media('(prefers-reduced-motion: reduce)');

const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* sem armazenamento: vale só nesta visita */ } };
const themePref = (v: string | null): ThemePref => (v === 'dark' || v === 'system' ? v : 'light');
const motionPref = (v: string | null): Motion => (v === 'calm' || v === 'off' ? v : 'full');
const resolve = (p: ThemePref): Theme => (p === 'system' ? (systemDark?.matches ? 'dark' : 'light') : p);

interface Look {
  pref: ThemePref; theme: Theme;
  motionPref: Motion;
  /** o que vale de verdade: o pedido do sistema por menos movimento ganha da escolha daqui */
  motion: Motion;
  systemCalm: boolean;
}
const compute = (pref: ThemePref, m: Motion): Look => {
  const calm = !!systemCalm?.matches;
  return { pref, theme: resolve(pref), motionPref: m, motion: calm ? 'off' : m, systemCalm: calm };
};
export const useLook = create<Look>(() => compute(themePref(read(KEY)), motionPref(read(MOTION_KEY))));

function apply() {
  const { theme, motion } = useLook.getState();
  const root = document.documentElement;
  if (theme === 'dark') root.dataset.theme = 'dark'; else delete root.dataset.theme;
  if (motion === 'full') delete root.dataset.motion; else root.dataset.motion = motion;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', COLORS[theme]);
}
const update = (pref: ThemePref, m: Motion) => { useLook.setState(compute(pref, m)); apply(); };

export function setTheme(p: ThemePref) { write(KEY, p); update(p, useLook.getState().motionPref); }
export function setMotion(m: Motion) { write(MOTION_KEY, m); update(useLook.getState().pref, m); }
export const motionLevel = () => useLook.getState().motion;

if (typeof document !== 'undefined') {
  apply();
  const again = () => { const s = useLook.getState(); update(s.pref, s.motionPref); };
  systemDark?.addEventListener('change', again);
  systemCalm?.addEventListener('change', again);
}
