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

/** A campanha foi trocada por outra versão: o que estava escrito passa para a mesma sessão da versão nova. */
export function moveDrafts(from: Id, to: Id) {
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith(`${PREFIX}${from}:`)) continue;
      const v = read(k); localStorage.removeItem(k);
      if (v) localStorage.setItem(`${PREFIX}${to}:${k.slice(PREFIX.length + from.length + 1)}`, v);
    }
  } catch { /* sem armazenamento */ }
}
