import { useState } from 'react';
import type { Id } from '../db/types';

// Texto digitado e ainda não enviado (Modo mesa). Fica no aparelho até enviar: no celular é comum sair para
// olhar o mapa, e o sistema pode fechar a página em segundo plano.
const PREFIX = 'grimorio:rascunho:';
const read = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };

export function useDraft(owner: Id, field: string): [string, (v: string) => void] {
  const key = `${PREFIX}${owner}:${field}`;
  const [text, setText] = useState(() => read(key));
  return [text, (v) => {
    setText(v);
    // apaga antes de gravar: se o novo não couber, um texto antigo não pode voltar no lugar dele
    try { localStorage.removeItem(key); if (v) localStorage.setItem(key, v); } catch { /* sem espaço: vale só nesta tela */ }
  }];
}

/** A sessão foi excluída: o que estava escrito para ela vai junto. */
export function dropDrafts(owner: Id) {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith(`${PREFIX}${owner}:`)) localStorage.removeItem(k); } catch { /* sem armazenamento */ }
}

type Dated = { id: Id; createdAt: number; number: number };
const dated = (campaign: Id, s: Dated, exact: boolean) => `${campaign}@${s.createdAt}${exact ? `#${s.number}` : ''}`;

function move(from: string, to: string) {
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith(`${PREFIX}${from}:`)) continue;
    const v = read(k); localStorage.removeItem(k);
    try { if (v) localStorage.setItem(`${PREFIX}${to}:${k.slice(PREFIX.length + from.length + 1)}`, v); } catch { localStorage.setItem(k, v); }
  }
}
/** O conteúdo da campanha vai ser trocado e as sessões ganham ids novos: guarda o que estava escrito pela data de criação delas. */
export function stashDrafts(campaign: Id, old: Dated[]) {
  try { for (const s of old) move(s.id, dated(campaign, s, old.filter((x) => x.createdAt === s.createdAt).length > 1)); } catch { /* sem armazenamento */ }
}
/** Devolve às sessões da versão nova. O que não tem sessão nela espera guardado: volta se a pessoa voltar à versão de antes. */
export function restoreDrafts(campaign: Id, now: Dated[]) {
  try { for (const s of now) { move(dated(campaign, s, true), s.id); move(dated(campaign, s, false), s.id); } } catch { /* sem armazenamento */ }
}
/** A campanha foi excluída: os guardados dela também vão. */
export function dropStash(campaign: Id) {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith(`${PREFIX}${campaign}@`)) localStorage.removeItem(k); } catch { /* sem armazenamento */ }
}
