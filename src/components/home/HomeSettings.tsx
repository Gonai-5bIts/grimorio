import { useEffect, useRef, useState } from 'react';
import { HardDrive, HelpCircle, Palette, Settings, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, requestPersistence } from '../../db/db';
import { downloadAll } from '../../db/io';
import { setDeleteChoice, useDeleteChoice, type DeleteChoice } from '../../lib/delete-choice';
import { openSample } from '../../lib/open-campaign';
import { sampleId } from '../../lib/sample-campaign';
import { useUI } from '../../lib/store';
import { setMotion, setTheme, useLook, type Motion, type ThemePref } from '../../lib/theme';
import { iosBrowser, isTouch } from '../../lib/device';
import { useBackLayer } from '../../lib/layers';
import { canUseFolder } from '../../lib/folder';
import { FolderPanel } from '../FolderCopy';
import { ImportBtn } from '../ImportReport';
import { AiGuideBtn, ProgressBtn, Segmented } from '../motion';
import { trapTab } from '../Overlays';
import { Btn } from '../ui';

export type SettingsTab = 'visual' | 'dados' | 'ajuda';

const THEMES: { v: ThemePref; label: string; about: string }[] = [
  { v: 'light', label: 'Claro', about: 'Papel de caderno, melhor em lugar iluminado.' },
  { v: 'dark', label: 'Escuro', about: 'Noite azul, cansa menos na mesa à meia-luz.' },
  { v: 'system', label: 'Do sistema', about: 'Acompanha o tema do aparelho, inclusive se ele trocar sozinho à noite.' },
];
const MOTIONS: { v: Motion; label: string; about: string }[] = [
  { v: 'full', label: 'Completas', about: 'Constelação viva, luz de vela, GIF nas capas, cartões que inclinam e a campanha que se abre.' },
  { v: 'calm', label: 'Discretas', about: 'Nada se mexe sozinho, nem GIF de capa. Os botões continuam respondendo ao toque.' },
  { v: 'off', label: 'Desligadas', about: 'Tudo parado. Bom para aparelho lento ou para quem enjoa com movimento.' },
];

function Choice<T extends string>({ title, options, value, set }: { title: string; options: { v: T; label: string; about: string }[]; value: T; set: (v: T) => void }) {
  return (
    <section className="hs-row">
      <h3>{title}</h3>
      <Segmented label={title}>
        {options.map((o) => <button key={o.v} type="button" aria-pressed={value === o.v} title={o.about} onClick={() => set(o.v)}>{o.label}</button>)}
      </Segmented>
      <p className="muted small" aria-live="polite">{options.find((o) => o.v === value)!.about}</p>
    </section>
  );
}

function Look() {
  const { pref, motionPref, systemCalm } = useLook();
  return (
    <>
      <Choice title="Tema" options={THEMES} value={pref} set={setTheme} />
      <Choice title="Animações" options={MOTIONS} value={motionPref} set={setMotion} />
      {systemCalm && <p className="small hs-note">O seu sistema está com "reduzir movimento" ligado, e ele tem a palavra final: as animações ficam desligadas seja qual for a escolha aqui.</p>}
      <p className="muted small">Estas escolhas valem para este navegador e para todas as campanhas.</p>
    </>
  );
}

function Storage() {
  const toast = useUI((s) => s.toast);
  const [st, setSt] = useState<{ used: number; quota: number; safe: boolean }>();
  const read = async () => {
    const e = await navigator.storage?.estimate?.(); const safe = !!(await navigator.storage?.persisted?.());
    setSt({ used: e?.usage ?? 0, quota: e?.quota ?? 0, safe });
  };
  useEffect(() => { void read().catch(() => {}); }, []);
  if (!st) return null;
  const pct = st.quota ? Math.min(100, (st.used / st.quota) * 100) : 0;
  return (
    <section className="hs-row">
      <h3>Espaço no navegador</h3>
      {st.quota > 0 && <div className="hs-bar" role="img" aria-label={`${pct.toFixed(0)}% do espaço usado`}><i style={{ scale: `${Math.max(0.006, pct / 100)} 1` }} /></div>}
      <p className="muted small">{(st.used / 1048576).toFixed(1).replace('.', ',')} MB usados{st.quota ? ` de ${(st.quota / 1073741824).toFixed(0)} GB que o navegador reservou` : ''}.{' '}
        {st.safe ? 'Os dados estão protegidos: o navegador não apaga sozinho se faltar espaço.' : 'Se faltar espaço no disco, o navegador pode apagar os dados sem perguntar.'}</p>
      {iosBrowser() && <p className="small hs-note">No iPhone e no iPad há outro motivo: o sistema pode apagar as campanhas se você usar o navegador por 7 dias sem abrir o Grimório. Exporte de vez em quando. O app da Tela de Início não tem esse limite, mas <strong>começa vazio</strong>: exporte aqui antes, instale (Compartilhar, Adicionar à Tela de Início) e importe o arquivo lá dentro. O que está aqui continua aqui.</p>}
      {!st.safe && <div className="row"><Btn size="sm" icon={<ShieldCheck size={15} />} title="Pede ao navegador para não apagar os dados do Grimório" onClick={async () => {
        const ok = await requestPersistence(); await read().catch(() => {});
        toast(ok ? 'Pronto: o navegador prometeu guardar os dados.' : iosBrowser() ? 'O navegador não aceitou agora. Guarde uma cópia: use Backup de tudo, logo acima.' : 'O navegador não aceitou agora. Instalar o app pelo menu do navegador costuma resolver.', ok ? 'ok' : 'info');
      }}>Pedir proteção</Btn></div>}
    </section>
  );
}

const DELETES: { v: DeleteChoice; label: string; about: string }[] = [
  { v: 'ask', label: 'Perguntar', about: 'Clicar na lixeira abre uma pergunta: guardar um backup ou excluir direto.' },
  { v: 'backup', label: 'Com backup', about: 'Sem pergunta: segurar a lixeira baixa um backup e exclui.' },
  { v: 'direct', label: 'Sem backup', about: 'Sem pergunta: segurar a lixeira exclui direto. Não dá para desfazer.' },
];

function OtherDevice() {
  return (
    <section className="hs-row">
      <h3>Usar em outro aparelho</h3>
      <p className="muted small">A campanha feita no computador não aparece sozinha no celular, nem o contrário. Para levar:</p>
      <ol className="hs-steps small">
        <li>No aparelho onde ela está, toque em <strong>Exportar</strong> no cartão da campanha (a seta para baixo).</li>
        <li>Mande o arquivo para você mesmo: WhatsApp, e-mail ou Drive.</li>
        <li>No outro aparelho, abra o Grimório e toque em <strong>Importar</strong>.</li>
      </ol>
      <p className="muted small">Depois disso são duas cópias separadas: o que mudar em uma não muda na outra, e importar de novo cria mais uma.</p>
    </section>
  );
}

function Data() {
  const choice = useDeleteChoice((s) => s.choice);
  const folder = canUseFolder(); // sem suporte (celular), a cópia em pasta só ocuparia o alto da tela
  return (
    <>
      <p className="muted small">Suas campanhas moram só neste navegador. Nada vai para a internet, então a cópia de segurança é com você.</p>
      {folder ? <FolderPanel /> : <OtherDevice />}
      <section className="hs-row">
        <h3>Guardar e trazer arquivos</h3>
        <p className="muted small"><strong>Backup de tudo</strong> baixa um arquivo com todas as campanhas. <strong>Importar</strong> lê esse arquivo, ou o de uma campanha só, e cria campanhas novas: nada do que você já tem é trocado.</p>
        <div className="row gap wrap">
          <ProgressBtn icon={<HardDrive size={16} />} doneLabel="Backup baixado" run={downloadAll}>Backup de tudo</ProgressBtn>
          <ImportBtn>Importar arquivo</ImportBtn>
        </div>
      </section>
      {folder && <OtherDevice />}
      <Choice title="Ao excluir uma campanha" options={DELETES} value={choice} set={setDeleteChoice} />
      <Storage />
      {!folder && <FolderPanel />}
    </>
  );
}

function Help() {
  const has = useLiveQuery(async () => { const id = sampleId(); return !!id && !!(await db.campaigns.get(id)); }, []);
  return (
    <>
      <section className="hs-row">
        <h3>Como o Grimório funciona</h3>
        <dl className="hs-dl">
          <dt>Campanha</dt><dd>É o caderno de uma história. Cada uma tem seus personagens, locais, mapas e sessões, separados das outras.</dd>
          <dt>Elementos e ligações</dt><dd>Crie personagens, locais, missões e o que mais precisar, e ligue uns aos outros. As ligações viram o mapa mental.</dd>
          <dt>Constelação</dt><dd>É a sua campanha vista de longe: cada ponto é um elemento e cada linha, uma ligação. {isTouch() ? 'Toque num ponto para abrir a ficha.' : 'Passe o mouse para ver o nome; clique para abrir a ficha.'}</dd>
          <dt>Modo mesa</dt><dd>A tela para usar durante o jogo: a sessão de hoje, as cenas e o que revelar aos jogadores.</dd>
          <dt>Configurações de uma campanha</dt><dd>A engrenagem no cartão dela: nome, sistema, tipos de ligação e backups.</dd>
        </dl>
      </section>
      <section className="hs-row">
        <h3>Criar com ajuda de uma IA</h3>
        <p className="muted small">O botão copia as instruções e um modelo de arquivo. Cole na conversa com a IA, conte a sua ideia e depois importe aqui o arquivo que ela fizer.</p>
        <div className="row"><AiGuideBtn /></div>
      </section>
      <section className="hs-row">
        <h3>Campanha de exemplo</h3>
        <p className="muted small">Uma campanha completa, com personagens, segredos, três mapas e seis sessões, para ver tudo que o Grimório faz. {has ? 'A sua continua na lista: o botão cria outra, nova em folha, sem mexer nela.' : 'O botão põe uma na sua lista e abre. As suas campanhas não mudam.'} Dá para excluir quando quiser.</p>
        <div className="row"><Btn icon={<Sparkles size={16} />} onClick={() => void openSample()}>{has ? 'Criar outro exemplo' : 'Colocar o exemplo de volta'}</Btn></div>
      </section>
    </>
  );
}

const TABS: { v: SettingsTab; label: string; icon: React.ReactNode }[] = [
  { v: 'visual', label: 'Aparência', icon: <Palette size={15} /> },
  { v: 'dados', label: 'Seus dados', icon: <ShieldCheck size={15} /> },
  { v: 'ajuda', label: 'Ajuda', icon: <HelpCircle size={15} /> },
];

/** Painel que nasce do botão de Configurações da tela inicial. */
export function HomeSettings({ tab, setTab, close }: { tab: SettingsTab; setTab: (t: SettingsTab) => void; close: () => void }) {
  const box = useRef<HTMLDivElement>(null); const body = useRef<HTMLDivElement>(null);
  const shut = useRef(close); shut.current = close;
  useBackLayer(true, close);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      const ui = useUI.getState(); if (ui.confirmReq || ui.importReport) return;
      if (e.key === 'Escape') { e.preventDefault(); shut.current(); } else if (e.key === 'Tab' && box.current) trapTab(e, box.current);
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); if (prev && document.contains(prev)) prev.focus(); };
  }, []);
  useEffect(() => { body.current?.scrollTo(0, 0); }, [tab]);
  return (
    <div className="modal-scrim hs-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div ref={box} className="hs" role="dialog" aria-modal="true" aria-labelledby="hs-t" tabIndex={-1}>
        <header className="hs-head">
          <h2 id="hs-t"><Settings size={18} /> Configurações</h2>
          <Btn size="sm" variant="ghost" icon={<X size={16} />} aria-label="Fechar configurações" title="Fechar (Esc)" onClick={close} />
        </header>
        <Segmented label="Partes das configurações" className="hs-tabs">
          {TABS.map((t) => <button key={t.v} type="button" aria-pressed={tab === t.v} onClick={() => setTab(t.v)}>{t.icon} {t.label}</button>)}
        </Segmented>
        <div className="hs-body" ref={body} key={tab}>
          {tab === 'visual' ? <Look /> : tab === 'dados' ? <Data /> : <Help />}
        </div>
      </div>
    </div>
  );
}
