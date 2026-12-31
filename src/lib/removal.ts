import type { Id } from '../db/types';
import { undoable } from './history';
import { save, settled } from './save';
import { useUI } from './store';

/** Remove e mostra um aviso com "Desfazer", que devolve só isto, mesmo que haja outras mudanças depois. */
export async function removeWithUndo(campaignId: Id, text: string, remove: () => Promise<unknown>) {
  await settled(); // o que ainda estava sendo digitado entra antes, senão não voltaria junto
  const back = await save(() => undoable(campaignId, remove));
  if (!back) return; // falhou (já avisado) ou não havia o que remover
  const { toast } = useUI.getState();
  toast(text, 'ok', { label: 'Desfazer', run: async () => {
    await settled();
    const done = await save(back);
    if (done === undefined) return;
    useUI.getState().markRestored();
    if (done === 'before') toast('Isso já tinha sido desfeito.', 'info');
    if (done === 'gone') toast('Não há mais onde devolver: o lugar de onde isto saiu foi excluído ou mudou.', 'info');
  } });
}
