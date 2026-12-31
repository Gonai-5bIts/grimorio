import { useState } from 'react';
import { Bot, ClipboardPaste, FileDown } from 'lucide-react';
import type { Campaign } from '../db/types';
import { downloadForAi } from '../db/io';
import { useDraft } from '../lib/draft';
import { isTouch } from '../lib/device';
import { ImportBtn, useImporter } from './ImportReport';
import { ProgressBtn } from './motion';
import { Btn } from './ui';

/** Completar a campanha com uma IA: o arquivo leve na ida, e a resposta dela na volta. */
export function AiPanel({ campaign }: { campaign: Campaign }) {
  const [text, setText] = useDraft(campaign.id, 'resposta-ia');
  const [open, setOpen] = useState(!!text.trim());
  const [byHand, setByHand] = useState(false); // com uma resposta guardada, abrir as Configurações não pode pular para cá
  const { run, importing } = useImporter();
  const check = async () => { if (await run(async () => text)) { setText(''); setOpen(false); } };
  return (
    <section className="panel ai-panel">
      <h2><Bot size={18} /> Completar com uma IA</h2>
      <p className="muted small">Para textos longos que você não quer escrever à mão. A IA lê a campanha e devolve só o que mudou; o Grimório mostra as mudanças e você decide se aceita. Ela não consegue apagar nada.</p>
      <ol className="ai-steps">
        <li>
          <strong>Baixe o arquivo e anexe na conversa com a IA</strong>
          <span className="muted small">Vai leve, só com os textos: imagens e mapas ficam aqui. Os segredos do mestre vão junto.</span>
          <ProgressBtn variant="primary" icon={<FileDown size={16} />} doneLabel="Baixado" run={() => downloadForAi(campaign.id, campaign.name)}>Exportar para IA</ProgressBtn>
        </li>
        <li>
          <strong>Diga o que você quer</strong>
          <span className="muted small">Por exemplo: "Escreva a história e a personalidade do Miko e da Lira, em tom sombrio, dois parágrafos cada". As instruções de formato já vão no arquivo.</span>
        </li>
        <li>
          <strong>Traga a resposta de volta, neste mesmo navegador</strong>
          <span className="muted small">Se ela deu um arquivo, importe. Se escreveu na conversa, copie tudo e cole, mesmo que tenha vindo em partes. Antes de mudar qualquer coisa, guardo um backup.</span>
          <div className="row gap wrap">
            <ImportBtn>Importar a resposta</ImportBtn>
            <Btn icon={<ClipboardPaste size={16} />} aria-expanded={open} onClick={() => { setByHand(true); setOpen(!open); }}>Colar a resposta</Btn>
          </div>
          {open && (
            <form className="ai-paste" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !importing) void check(); }}>
              <textarea className="input" rows={6} value={text} spellCheck={false} aria-label="Resposta da IA" autoFocus={byHand && !isTouch()} placeholder="Cole aqui o que a IA respondeu. Pode vir com texto em volta: eu acho a parte que interessa." onChange={(e) => setText(e.target.value)} />
              <div className="row gap wrap">
                <Btn type="submit" variant="primary" disabled={!text.trim() || importing}>{importing ? 'Lendo…' : 'Ver o que mudou'}</Btn>
                {text && <Btn variant="ghost" onClick={() => setText('')}>Limpar</Btn>}
              </div>
            </form>
          )}
        </li>
      </ol>
    </section>
  );
}
