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

/** Número curto para medidas: menos casas quanto maior. */
export const fmtNum = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: n < 10 ? 2 : n < 100 ? 1 : 0 });

/** "1 item", "3 itens". */
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Aviso de que os [[links]] acompanharam um nome trocado. */
export const relinked = (n: number, old: string) => `${plural(n, 'texto que citava', 'textos que citavam')} "${old}" ${n === 1 ? 'foi atualizado' : 'foram atualizados'}.`;

/** Transforma a dica de "segurar para confirmar" na pergunta de uma caixa de confirmação. */
export function holdQuestion(hint: string): { title: string; message: string; verb: string } {
  const t = hint.replace(/^Segure (o botão )?para /, '');
  const m = /^((?:"[^"]*"|[^."])+)\.?\s*([\s\S]*)$/.exec(t);
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  const title = cap((m?.[1] ?? t).trim());
  return { title: `${title}?`, message: m?.[2] || 'Confirme para continuar.', verb: title.split(' ')[0] };
}

/** Texto cortado para caber num aviso. */
export const short = (t: string, max = 40) => (t.length > max ? `${t.slice(0, max).trimEnd()}…` : t);
