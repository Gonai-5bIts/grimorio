import type { Id } from '../db/types';

// A campanha de exemplo já vem no site: aparece sozinha na primeira visita e nunca mais.
// Quem excluir pode pôr outra pelas Configurações da tela inicial.
const KEY = 'grimorio:exemplo'; // a id do último exemplo criado, ou "visto" para quem já tinha campanhas
const read = () => { try { return localStorage.getItem(KEY); } catch { return 'visto'; } }; // sem onde anotar, ela voltaria a cada visita
const write = (v: string) => { try { localStorage.setItem(KEY, v); } catch { /* sem armazenamento */ } };

/** A id do exemplo, se foi este navegador que o criou. */
export const sampleId = (): Id | null => { const v = read(); return v === 'visto' ? null : v; };
export const firstVisit = () => read() === null;

// o conteúdo do exemplo só é baixado quando for usado
const maker = () => import('../db/sample');
export async function newSample(): Promise<Id> {
  const id = await (await maker()).createSample();
  write(id);
  return id;
}

let planting: Promise<void> | null = null;
/** Primeira visita: põe o exemplo, se não houver campanha nenhuma. Se falhar, o app segue com as boas-vindas e tenta na próxima. */
export function plantSample(): Promise<void> {
  if (!firstVisit()) return Promise.resolve();
  planting ??= maker().then((m) => m.createSampleIfEmpty()).then((id) => write(id ?? 'visto')).catch((e) => { console.error(e); }).finally(() => { planting = null; });
  return planting;
}
