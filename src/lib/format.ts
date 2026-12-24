/** Dia no fuso do aparelho, em AAAA-MM-DD. (toISOString usa UTC: à noite no Brasil já seria amanhã.) */
export function localDay(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Lê número digitado à brasileira: "1.500" = 1500, "1.500,5" = 1500.5, "2,5" e "2.5" = 2.5. */
export function parseNumber(raw: string): number {
  let t = raw.replace(/\s/g, '');
  if (!t) return NaN;
  const comma = t.lastIndexOf(','); const dot = t.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) t = comma > dot ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (comma >= 0) t = t.replace(',', '.');
  else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  return Number(t);
}

/** Data de sessão (AAAA-MM-DD) para mostrar; vazia ou inválida vira "sem data". */
export function showDay(day: string, opts: Intl.DateTimeFormatOptions): string {
  const d = new Date(`${day}T12:00`);
  return Number.isNaN(d.getTime()) ? 'sem data' : d.toLocaleDateString('pt-BR', opts);
}
