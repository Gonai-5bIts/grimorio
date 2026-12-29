import { useEffect, useState } from 'react';
import { AlertTriangle, FolderCheck, FolderOpen, FolderSync, Save, X } from 'lucide-react';
import { COPIES_DIR, KEEP_DAYS } from '../db/copies';
import type { Id } from '../db/types';
import { canUseFolder, chooseFolder, copyNow, lastCopy, resumeFolder, stopFolder, useFolder } from '../lib/folder';
import { errorMessage } from '../lib/save';
import { useUI } from '../lib/store';
import { ProgressBtn } from './motion';
import { Btn } from './ui';

/** Os cliques que falam com o navegador, com o aviso certo para cada resultado. */
function useFolderActions() {
  const toast = useUI((s) => s.toast);
  const [busy, setBusy] = useState(false);
  const act = (fn: () => Promise<void>) => async () => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { toast(errorMessage(e, 'O navegador não abriu a pasta.'), 'error'); } finally { setBusy(false); }
  };
  return {
    busy,
    choose: act(async () => { if (await chooseFolder()) toast(`Pronto: suas campanhas já estão na pasta "${useFolder.getState().name}".`); }), // null: desistiu de escolher
    resume: act(async () => { if (await resumeFolder()) toast('Cópia automática de volta.'); else toast('A cópia automática continua pausada.', 'info'); }),
    stop: act(async () => { await stopFolder(); toast('Cópia automática desligada. Os arquivos continuam na pasta.', 'info'); }),
  };
}

const problem = (status: string, name: string, error: string) =>
  status === 'ask' ? `A cópia automática está pausada: o navegador precisa que você libere a pasta "${name}" de novo.`
    : status === 'lost' ? `A pasta "${name}" não foi encontrada. Ela pode ter mudado de lugar ou estar num pendrive desconectado.`
      : `A última cópia automática não foi gravada. ${error}`;

const HowItWorks = ({ on }: { on: boolean }) => (
  <details className="how">
    <summary>Como funciona</summary>
    <dl>
      <dt>O que é copiado</dt><dd>Tudo de cada campanha: fichas, imagens, mapas, sessões e também os segredos do mestre. Não use uma pasta que os jogadores enxergam.</dd>
      <dt>Quando</dt><dd>Na hora em que você escolhe a pasta. Depois, a campanha aberta é copiada a cada 5 minutos se algo mudou, e quando você troca de aba.</dd>
      <dt>Quantas cópias ficam</dt><dd>Uma por dia, as {KEEP_DAYS} últimas de cada campanha. Se você apagar algo sem querer hoje, a cópia de ontem ainda tem.</dd>
      <dt>Como recuperar</dt><dd>Toque em Importar arquivo, abra a pasta "{COPIES_DIR}" e escolha a campanha e o dia. Ela entra como campanha nova, sem mexer nas outras.</dd>
      <dt>Se o navegador pedir a pasta de novo</dt><dd>É uma proteção dele. Aparece uma faixa no topo com o botão Liberar a pasta. Se houver a opção de permitir em todas as visitas, escolha essa.</dd>
      {on && <><dt>Copiar agora</dt><dd>Copia todas as campanhas neste momento, sem esperar.</dd>
        <dt>Trocar pasta</dt><dd>Passa a copiar para outro lugar. O que já está na pasta antiga continua lá.</dd>
        <dt>Desligar</dt><dd>Para de copiar. Nenhum arquivo é apagado.</dd></>}
    </dl>
  </details>
);

/** Configurações: ligar, ver quando copiou e desligar. Sem `campaignId`, fala de todas. */
export function FolderPanel({ campaignId }: { campaignId?: Id }) {
  const { status, name, error, at } = useFolder();
  const a = useFolderActions();
  const [last, setLast] = useState<number>();
  useEffect(() => { if (!campaignId) return; let on = true; void lastCopy(campaignId).then((r) => { if (on) setLast(r?.at); }, () => {}); return () => { on = false; }; }, [campaignId, at, status]);
  if (!canUseFolder()) {
    return (
      <section className="panel">
        <h2><FolderSync size={18} /> Cópia automática em arquivo</h2>
        <p className="muted small">Este navegador não deixa o site gravar numa pasta sozinho. No computador, o Chrome e o Edge costumam deixar. Aqui, o Grimório avisa quando for hora de guardar uma cópia, e o botão do aviso faz isso.</p>
      </section>
    );
  }
  const bad = status === 'ask' || status === 'lost' || status === 'error';
  return (
    <section className="panel">
      <h2>{status === 'on' ? <FolderCheck size={18} /> : <FolderSync size={18} />} Cópia automática em arquivo</h2>
      {status === 'off' || status === 'loading' ? (
        <>
          <p className="muted small">Escolha uma pasta do computador e o Grimório passa a guardar nela uma cópia de todas as campanhas, enquanto você usa o app. Se os dados do navegador forem apagados, é só importar o arquivo de volta. Uma pasta do OneDrive ou do Google Drive protege também se o computador quebrar.</p>
          <div className="row"><Btn variant="primary" icon={<FolderOpen size={16} />} disabled={a.busy || status === 'loading'} onClick={a.choose}>Escolher pasta</Btn></div>
        </>
      ) : (
        <>
          {bad ? <p className="folder-bad" role="status"><AlertTriangle size={16} /> {problem(status, name, error)}</p>
            : <p>Copiando para <strong>{name} › {COPIES_DIR}</strong>.{last ? <span className="muted"> Última cópia desta campanha: {new Date(last).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.</span> : null}</p>}
          <div className="row gap wrap">
            {status === 'ask' ? <Btn variant="primary" icon={<FolderCheck size={16} />} disabled={a.busy} onClick={a.resume}>Liberar a pasta</Btn>
              : <ProgressBtn icon={<Save size={16} />} doneLabel="Copiado" run={async () => { if (!(await copyNow())) throw new Error('Não deu para copiar agora.'); }}>Copiar agora</ProgressBtn>}
            <Btn icon={<FolderOpen size={16} />} variant={status === 'lost' ? 'primary' : 'subtle'} disabled={a.busy} onClick={a.choose}>Trocar pasta</Btn>
            <Btn variant="ghost" disabled={a.busy} onClick={a.stop}>Desligar</Btn>
          </div>
        </>
      )}
      <HowItWorks on={status !== 'off' && status !== 'loading'} />
    </section>
  );
}

/** Faixa no topo quando a cópia parou: falhar calado seria pior do que não ter. */
export function FolderBar() {
  const { status, name, error } = useFolder();
  const a = useFolderActions();
  const [hidden, setHidden] = useState(''); // fechada: volta se o problema mudar ou na próxima visita
  if (status !== 'ask' && status !== 'lost' && status !== 'error') return null;
  if (hidden === status) return null;
  return (
    <div className="export-reminder" role="status">
      {status === 'ask' ? <FolderSync size={16} /> : <AlertTriangle size={16} />}
      <span className="grow">{problem(status, name, error)}</span>
      {status === 'ask' ? <Btn size="sm" variant="primary" disabled={a.busy} onClick={a.resume}>Liberar a pasta</Btn>
        : status === 'lost' ? <Btn size="sm" variant="primary" disabled={a.busy} onClick={a.choose}>Escolher pasta</Btn>
          : <ProgressBtn size="sm" variant="primary" doneLabel="Copiado" run={async () => { if (!(await copyNow())) throw new Error('Ainda não deu para copiar.'); }}>Tentar de novo</ProgressBtn>}
      <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Fechar aviso" title="Fechar" onClick={() => setHidden(status)}><X size={15} /></button>
    </div>
  );
}
