import { useEffect, useRef, type ReactNode } from 'react';
import { AlertTriangle, ClipboardCopy, Upload, Wrench } from 'lucide-react';
import { commitImport, readImport, swapBack, type ImportReport, type Swapped } from '../db/io';
import type { ImportNote } from '../db/repair';
import { useBackLayer } from '../lib/layers';
import { go } from '../lib/router';
import { errorMessage } from '../lib/save';
import { plural } from '../lib/format';
import { useUI } from '../lib/store';
import { ProgressBtn } from './motion';
import { aiSummary } from './AiChanges';
import { trapTab } from './Overlays';
import { Btn } from './ui';

const totals = (r: ImportReport) => `${plural(r.entities, 'elemento', 'elementos')}, ${plural(r.relationships, 'ligação', 'ligações')} e ${plural(r.sessions, 'sessão', 'sessões')}`;

/** Volta à versão de antes da troca. As sessões e os mapas ganham ids novos: a tela aberta volta ao começo da campanha. */
function goBack(s: Swapped) {
  const { toast, closeDrawer } = useUI.getState();
  void swapBack(s).then(() => {
    closeDrawer(); if (location.hash.includes(s.id)) go(s.id, 'visao');
    toast('Pronto: a campanha voltou a ser a de antes.');
  }, (err) => toast(errorMessage(err, 'Não deu para voltar.'), 'error'));
}

/** Lê, pergunta, importa e abre a campanha. Se algo foi ajustado ou ficou de fora, mostra o relatório. `run` diz se importou. */
export function useImporter() {
  const { toast, setImportReport, askImport, closeDrawer } = useUI();
  const importing = useUI((s) => s.importing);
  const run = async (text: () => Promise<string>): Promise<boolean> => {
    if (useUI.getState().importing) return false;
    useUI.setState({ importing: true });
    try {
      const read = await readImport(await text());
      if (read.items.every((x) => x.ai && !x.ai.changes.length && !x.ai.links.length && !x.ai.types.length)) {
        if (read.notes.some((n) => n.tone === 'lost')) { setImportReport({ campaigns: 0, entities: 0, relationships: 0, sessions: 0, redrawn: 0, notes: read.notes, ai: read.items[0].ai, nothing: true }); return false; }
        toast(read.items.some((x) => x.ai?.gone.length) ? 'A IA só mexeu em fichas que você já excluiu. Nada mudou.' : 'Não achei nenhuma mudança nesta resposta: está tudo igual ao que você já tem.', 'info');
        return false;
      }
      if (read.items.every((x) => x.twins[0]?.relation === 'same')) {
        toast(read.items.length === 1 ? 'Você já tem esta campanha, igualzinha. Nada mudou.' : 'Você já tem todas estas campanhas, iguaizinhas. Nada mudou.', 'info');
        return false;
      }
      const choices = read.items.some((x) => x.twins.length) ? await askImport(read.items) : [];
      if (!choices) return false;
      const { ids, swapped, report } = await commitImport(read, choices);
      if (!ids.length) return false;
      if (swapped.length) closeDrawer(); // as fichas abertas eram da versão antiga
      const undo = swapped.length === 1 && ids.length === 1 ? () => goBack(swapped[0]) : undefined;
      if (report.notes.length) setImportReport({ ...report, undo }); // com o relatório aberto, a volta fica nele
      else if (undo) {
        toast(report.ai ? `Pronto: ${aiSummary(report.ai)}. Como estava antes, está nos backups.` : 'Trocada pela do arquivo. A de antes está nos backups dela.', 'ok', {
          label: 'Voltar à de antes', run: undo,
        });
      } else toast(`${ids.length > 1 ? `${ids.length} campanhas importadas` : 'Campanha importada'}: ${totals(report)}.${report.redrawn ? ' O mapa mental foi montado a partir das ligações.' : ''}`);
      if (ids.length === 1) go(ids[0], 'visao');
      return true;
    } catch (err) { toast(errorMessage(err, 'Falha ao importar.'), 'error'); return false; } finally { useUI.setState({ importing: false }); }
  };
  return { run, importing };
}

export function ImportBtn({ children }: { children: ReactNode }) {
  const file = useRef<HTMLInputElement>(null);
  const { run, importing } = useImporter();
  return (
    <>
      <Btn icon={<Upload size={16} />} aria-busy={importing} onClick={() => { if (!importing) file.current?.click(); }}>{importing ? 'Lendo o arquivo…' : children}</Btn>
      <input ref={file} type="file" accept=".json,.txt,application/json,text/plain" hidden aria-label="Arquivo da campanha"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run(() => f.text()); }} />
    </>
  );
}

const SHOWN = 6;
export function Notes({ list }: { list: ImportNote[] }) {
  return (
    <ul className="report-list">
      {list.map((x) => (
        <li key={x.text}>
          <strong>{x.text}</strong> <span className="count">{x.count}</span>
          {x.samples.length > 0 && (
            <ul className="muted small">
              {x.samples.slice(0, SHOWN).map((s, i) => <li key={i}>{s}</li>)}
              {x.count > SHOWN && <li>e mais {x.count - SHOWN}</li>}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

/** O relatório em texto, pronto para colar na conversa com a IA que fez o arquivo. */
export const reportText = (r: ImportReport) => [
  r.ai ? 'Importei sua resposta no Grimório e ele apontou estes problemas. Corrija só estes pontos e mande apenas as fichas mudadas, no mesmo formato.' : 'Importei o arquivo no Grimório e ele apontou estes problemas. Corrija e mande o JSON completo de novo.',
  ...(['lost', 'fixed'] as const).flatMap((tone) => {
    const list = r.notes.filter((x) => x.tone === tone);
    return list.length ? ['', tone === 'lost' ? 'FICOU DE FORA:' : 'O APP AJUSTOU SOZINHO (faça certo da próxima vez):', ...list.map((x) => `- ${x.text} (${x.count}): ${x.samples.slice(0, 40).join('; ')}`)] : [];
  }),
].join('\n');

export function ImportReportDialog() {
  const r = useUI((s) => s.importReport);
  const close = useUI((s) => s.setImportReport);
  const box = useRef<HTMLDivElement>(null);
  useBackLayer(!!r, () => close(null));
  useEffect(() => {
    if (!r) return;
    const t = setTimeout(() => box.current?.focus(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(null); } else if (e.key === 'Tab' && box.current) trapTab(e, box.current);
    };
    window.addEventListener('keydown', onKey, true);
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey, true); };
  }, [r, close]);
  if (!r) return null;
  const lost = r.notes.filter((x) => x.tone === 'lost');
  const fixed = r.notes.filter((x) => x.tone === 'fixed');
  return (
    <div className="modal-scrim" onMouseDown={() => close(null)}>
      <div ref={box} className="modal import-report" role="dialog" aria-modal="true" aria-labelledby="ir-t" tabIndex={-1} onMouseDown={(e) => e.stopPropagation()}>
        <h2 id="ir-t">{r.nothing ? 'Nada mudou' : lost.length ? 'Importado, com partes de fora' : 'Importado, com ajustes'}</h2>
        <p>{r.nothing ? 'Não deu para aproveitar o que a IA mandou, e a sua campanha ficou como estava.' : r.ai ? `Entrou o que a IA mudou: ${aiSummary(r.ai)}.` : `Entraram ${totals(r)}.`}{r.redrawn ? ' O mapa mental foi montado a partir das ligações.' : ''}</p>
        <div className="report-body">
          {lost.length > 0 && <section><h3 className="lost"><AlertTriangle size={16} /> Ficou de fora</h3><Notes list={lost} /></section>}
          {fixed.length > 0 && <section><h3><Wrench size={16} /> Ajustei para caber</h3><Notes list={fixed} /></section>}
        </div>
        <p className="small">Foi uma IA que fez o arquivo? Copie este relatório e cole na conversa com ela.</p>
        <div className="modal-actions">
          <ProgressBtn icon={<ClipboardCopy size={16} />} doneLabel="Copiado" run={() => navigator.clipboard.writeText(reportText(r))}>Copiar relatório</ProgressBtn>
          {r.undo && <Btn onClick={() => { close(null); r.undo!(); }}>Voltar à de antes</Btn>}
          <Btn variant="primary" onClick={() => close(null)}>{r.campaigns === 1 ? 'Ver a campanha' : 'Fechar'}</Btn>
        </div>
      </div>
    </div>
  );
}
