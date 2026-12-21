export type Theme = 'light' | 'dark';
const KEY = 'grimorio:tema';
const COLORS: Record<Theme, string> = { light: '#eef0e6', dark: '#14110e' };

export function getTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function setTheme(t: Theme) {
  if (t === 'dark') document.documentElement.dataset.theme = 'dark';
  else delete document.documentElement.dataset.theme;
  try { localStorage.setItem(KEY, t); } catch { /* sem armazenamento: vale só nesta visita */ }
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', COLORS[t]);
}
