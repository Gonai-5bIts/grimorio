import { exportReadable, markExported, slug } from '../db/io';
import type { Id } from '../db/types';
import { isTouch } from './device';
import { useUI } from './store';

// Enviar: abre o "compartilhar" do aparelho (WhatsApp, Drive, e-mail) com o arquivo da campanha dentro.
// Vai como .txt porque o Chrome do Android recusa .json; o Importar lê os dois.

const asFile = (text: string, name: string) => new File([text], name, { type: 'text/plain' });
/** Este aparelho tem um "compartilhar" que aceita arquivos? No computador, Exportar é mais direto. */
export const canSend = () => { try { return isTouch() && !!navigator.canShare?.({ files: [asFile('x', 'x.txt')] }); } catch { return false; } };

function download(f: File) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(f); a.download = f.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Devolve `false` se nada foi enviado (a pessoa desistiu, ou o navegador pede outro toque). */
export async function sendCampaign(id: Id, name: string): Promise<boolean> {
  const f = asFile(JSON.stringify(await exportReadable(id)), `${slug(name)}-grimorio.txt`);
  if (f.size > 50 * 1048576) { // acima disso o Chrome recusa enviar
    download(f); markExported([id]);
    useUI.getState().toast('Esta campanha é grande demais para enviar direto. Baixei o arquivo: mande pelo Drive, por exemplo.', 'info');
    return false;
  }
  const share = async (retry: boolean): Promise<boolean> => {
    try { await navigator.share({ files: [f], title: name }); markExported([id]); if (!retry) useUI.getState().toast('Campanha enviada.'); return true; }
    catch (err) {
      const why = (err as { name?: string })?.name; const { toast } = useUI.getState();
      if (why === 'AbortError' || why === 'InvalidStateError') return false; // desistiu, ou a janela de enviar já está aberta
      // campanha pesada demora a virar arquivo, e o navegador só aceita enviar logo depois de um toque
      if (why === 'NotAllowedError' && retry) { toast('O arquivo está pronto.', 'info', { label: 'Enviar', run: () => void share(false) }); return false; }
      download(f); markExported([id]);
      toast('Este navegador não deixou enviar. Baixei o arquivo: mande por WhatsApp, e-mail ou Drive.', 'info');
      return false;
    }
  };
  return share(true);
}
