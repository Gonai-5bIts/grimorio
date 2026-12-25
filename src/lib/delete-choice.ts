import { create } from 'zustand';

/** O que fazer ao excluir uma campanha. ask: perguntar sempre. backup: baixar um arquivo antes. direct: só excluir. */
export type DeleteChoice = 'ask' | 'backup' | 'direct';
const KEY = 'grimorio:excluir';
const read = (): DeleteChoice => { try { const v = localStorage.getItem(KEY); return v === 'backup' || v === 'direct' ? v : 'ask'; } catch { return 'ask'; } };

export const useDeleteChoice = create<{ choice: DeleteChoice }>(() => ({ choice: read() }));
export function setDeleteChoice(choice: DeleteChoice) {
  try { if (choice === 'ask') localStorage.removeItem(KEY); else localStorage.setItem(KEY, choice); } catch { /* sem armazenamento: vale só nesta visita */ }
  useDeleteChoice.setState({ choice });
}
