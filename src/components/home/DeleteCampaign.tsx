import { useEffect, useRef, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { downloadCampaign, slug } from '../../db/io';
import { deleteCampaign } from '../../db/repo';
import type { Campaign } from '../../db/types';
import { setDeleteChoice, useDeleteChoice, type DeleteChoice } from '../../lib/delete-choice';
import { useBackLayer } from '../../lib/layers';
import { sampleId } from '../../lib/sample-campaign';
import { errorMessage, saved } from '../../lib/save';
import { useUI } from '../../lib/store';
import { HoldBtn } from '../motion';
import { trapTab } from '../Overlays';
import { Btn } from '../ui';

type How = Exclude<DeleteChoice, 'ask'>;

/** Exclui e devolve se deu certo. Se o backup falhar, nada é excluído. */
async function remove(c: Campaign, how: How): Promise<boolean> {
  const { toast } = useUI.getState();
  try { if (how === 'backup') await downloadCampaign(c.id, `${slug(c.name)}-antes-de-excluir.json`); }
  catch (e) { toast(`Nada foi excluído: ${errorMessage(e, 'o backup não pôde ser criado.')}`, 'error'); return false; }
  if (!(await saved(() => deleteCampaign(c.id)))) return false;
  toast(`Campanha excluída.${how === 'backup' ? ' O backup foi para os seus downloads.' : ''}${c.id === sampleId() ? ' Para ter o exemplo de volta: Configurações, aba Ajuda.' : ''}`, 'info');
  document.getElementById('campanhas')?.focus({ preventScroll: true }); // o cartão sumiu: o teclado não pode ficar perdido
  return true;
}

/** A lixeira do cartão. Pergunta sobre o backup; se a pessoa pediu para não perguntar, segurar já exclui. */
/** `ask` abre a pergunta; `named` escreve o nome do botão (dentro do menu do celular). */
export function DeleteCampaign({ c, ask, named }: { c: Campaign; ask: () => void; named?: boolean }) {
  const choice = useDeleteChoice((s) => s.choice);
  const look = named ? { variant: 'ghost' as const, className: 'danger-text' } : { size: 'sm' as const, variant: 'ghost' as const, className: 'trash' };
  return (
      choice === 'ask'
        ? <Btn {...look} icon={<Trash2 size={15} />} title="Excluir campanha: antes, pergunta se você quer guardar um backup" aria-label={`Excluir ${c.name}`} onClick={ask}>{named ? 'Excluir' : null}</Btn>
        : <HoldBtn {...look} icon={<Trash2 size={15} />} title="Excluir campanha" aria-label={`Excluir ${c.name} (segure)`}
            hint={`Segure para excluir a campanha inteira deste navegador. ${choice === 'backup' ? 'Um backup é baixado antes.' : 'Nenhum backup é baixado, e não dá para desfazer.'} Para voltar a ver a pergunta: Configurações, Seus dados.`}
            onConfirm={() => remove(c, choice)}>{named ? 'Segure para excluir' : null}</HoldBtn>
  );
}

export function AskDelete({ c, close }: { c: Campaign; close: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [never, setNever] = useState(false); const [busy, setBusy] = useState(false);
  const shut = useRef(close); shut.current = busy ? () => {} : close;
  useBackLayer(true, () => (busy ? false : close()));
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (useUI.getState().confirmReq) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut.current(); } else if (e.key === 'Tab' && box.current) trapTab(e, box.current);
    };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); if (prev && document.contains(prev)) prev.focus(); };
  }, []);
  const run = async (how: How) => {
    if (busy) return;
    setBusy(true);
    if (await remove(c, how)) { if (never) setDeleteChoice(how); } else setBusy(false); // só lembra do que deu certo
  };
  return (
    <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) shut.current(); }}>
      <div ref={box} className="modal del" role="dialog" aria-modal="true" aria-labelledby="del-t" aria-describedby="del-m" tabIndex={-1}>
        <h2 id="del-t"><Trash2 size={18} /> <span>Excluir {c.name}?</span></h2>
        <p id="del-m">A campanha inteira sai deste navegador, com fichas, mapas, sessões e os backups internos dela. Não dá para desfazer. Quer guardar um backup antes?</p>
        <p className="muted small">O backup é um arquivo no seu aparelho. Para ter a campanha de volta, use Importar. Se o navegador perguntar onde salvar e você cancelar, o arquivo não é guardado, mas a campanha é excluída mesmo assim.</p>
        {c.id === sampleId() && <p className="muted small">Esta é a campanha de exemplo. Sem as suas mudanças, ela pode voltar por Configurações, aba Ajuda.</p>}
        <label className="check"><input type="checkbox" checked={never} disabled={busy} onChange={(e) => setNever(e.target.checked)} /> Não perguntar novamente</label>
        {never && <p className="muted small">Das próximas vezes, segurar Excluir (a lixeira) apaga direto e repete o que você escolher agora. Dá para mudar em Configurações, na aba Seus dados.</p>}
        <div className="del-actions">
          <Btn variant="primary" icon={<Download size={16} />} disabled={busy} onClick={() => void run('backup')}>Guardar backup e excluir</Btn>
          <HoldBtn variant="danger" icon={<Trash2 size={16} />} disabled={busy} hint="Segure para excluir sem backup. Não dá para desfazer." onConfirm={() => run('direct')}>Segure: excluir sem backup</HoldBtn>
          <Btn variant="ghost" disabled={busy} onClick={close}>Cancelar</Btn>
        </div>
      </div>
    </div>
  );
}
