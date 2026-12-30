import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, FolderCheck, FolderSync, Plus, Settings, Sparkles, Swords } from 'lucide-react';
import { createCampaign } from '../db/repo';
import { Candle } from '../components/home/Candle';
import { CampaignCard } from '../components/home/CampaignCard';
import { Constellation } from '../components/home/Constellation';
import { HomeSearch } from '../components/home/HomeSearch';
import { HomeSettings, type SettingsTab } from '../components/home/HomeSettings';
import { FolderBar } from '../components/FolderCopy';
import { ImportBtn } from '../components/ImportReport';
import { Loading } from '../components/motion';
import { ThemeToggle } from '../components/Shell';
import { Btn, relTime } from '../components/ui';
import { canUseFolder, useFolder } from '../lib/folder';
import { plural, showDay } from '../lib/format';
import { lastOpened, useGlances, type Glance } from '../lib/home';
import { KINDS } from '../lib/kinds';
import { lessMotion, isTouch } from '../lib/device';
import { openCampaign, openSample } from '../lib/open-campaign';
import { firstVisit, plantSample, sampleId } from '../lib/sample-campaign';
import { save } from '../lib/save';
import type { Sky } from '../lib/stars';

/** Céu de quem ainda não tem campanha: mostra a ideia, sem nomes. */
const WELCOME: Sky = {
  stars: ([[0.5, 0.42, 'character', 1], [0.22, 0.25, 'location', 0.6], [0.8, 0.2, 'organization', 0.7], [0.3, 0.78, 'quest', 0.5], [0.72, 0.74, 'item', 0.4], [0.95, 0.52, 'event', 0.5], [0.04, 0.55, 'note', 0.3]] as const)
    .map(([x, y, kind, weight], i) => ({ id: `bem-vindo-${i}`, name: KINDS[kind].plural, kind, x, y, weight })),
  links: [[0, 1], [0, 2], [0, 3], [0, 4], [2, 5], [1, 6], [3, 4]],
};

export function CampaignsPage() {
  const found = useGlances();
  const [ready, setReady] = useState(() => !firstVisit());
  useEffect(() => { let on = true; void plantSample().then(() => { if (on) setReady(true); }); return () => { on = false; }; }, []);
  const glances = ready ? found : undefined;
  const [creating, setCreating] = useState(false);
  const [settings, setSettings] = useState<SettingsTab | null>(null);
  const last = useMemo(() => (glances ? lastOpened(glances) : undefined), [glances]);
  const [asked, setAsked] = useState(0); // pedir de novo com o formulário aberto leva até ele
  const newBtn = useRef<HTMLButtonElement>(null);
  const create = () => { setCreating(true); setAsked((n) => n + 1); };

  return (
    <div className="home">
      <Candle />
      <header className="home-top">
        <div className="brand"><BookOpen size={22} strokeWidth={1.5} /><span>Grimório</span></div>
        <span className="grow" />
        {glances && glances.length > 0 && <HomeSearch glances={glances} />}
        <ThemeToggle />
        <Btn icon={<Settings size={16} />} aria-haspopup="dialog" title="Tema, animações, cópia de segurança e ajuda" onClick={() => setSettings('visual')}>Configurações</Btn>
      </header>
      <FolderBar />
      {!glances ? <Loading label={ready ? 'Abrindo suas campanhas…' : 'Preparando uma campanha de exemplo…'} /> : (
        <main>
          {last ? <Hero g={last} create={create} /> : <Welcome create={create} />}
          <section className="home-main" aria-labelledby="campanhas">
            <div className="home-row">
              <h2 className="home-title" id="campanhas" tabIndex={-1}>Campanhas</h2>
              <span className="grow" />
              <ImportBtn>Importar</ImportBtn>
              <Btn ref={newBtn} variant={last ? 'primary' : 'subtle'} icon={<Plus size={16} />} onClick={create}>Nova campanha</Btn>
            </div>
            {creating && <CreateForm asked={asked} close={() => { setCreating(false); newBtn.current?.focus(); }} />}
            <ul className="ccards">
              {glances.map((g, i) => <CampaignCard key={g.campaign.id} g={g} i={i} />)}
              {!creating && (
                <li className="ccard" style={{ '--i': Math.min(glances.length, 8) } as React.CSSProperties}>
                  <button type="button" className="ccard-new" onClick={create}>
                    <Plus size={22} strokeWidth={1.6} /><strong>{glances.length ? 'Começar outra história' : 'Começar a primeira história'}</strong>
                    <span className="muted small">Só o nome é obrigatório.</span>
                  </button>
                </li>
              )}
            </ul>
            <CopyStatus open={() => setSettings('dados')} other={() => { setSettings('dados'); setTimeout(() => document.getElementById('outro-aparelho')?.scrollIntoView({ block: 'start', behavior: lessMotion() ? 'auto' : 'smooth' }), 120); }} />
          </section>
        </main>
      )}
      {settings && <HomeSettings tab={settings} setTab={setSettings} close={() => setSettings(null)} />}
    </div>
  );
}

function Hero({ g, create }: { g: Glance; create: () => void }) {
  const c = g.campaign;
  const sample = c.id === sampleId();
  const title = g.next?.title.trim(); // sessão nova já se chama "Sessão 3": não repete o número
  const next = g.next && (!title ? `Sessão ${g.next.number}` : title === `Sessão ${g.next.number}` ? title : `${g.next.number}, ${title}`);
  return (
    <section className="hero" aria-label={`Continuar: ${c.name}`}>
      <Constellation id={c.id} sky={g.sky} onPick={(i, at) => { const s = g.sky.stars[i]; if (s && KINDS[s.kind]) openCampaign(at, c.id, KINDS[s.kind].section, null, { abrir: s.id }); }} />
      <div className="hero-text">
        <p className="hero-kicker">{sample ? 'Uma campanha pronta para explorar' : 'Continuar de onde parou'}</p>
        <h1>{c.name}</h1>
        {c.description && <p className="hero-lede">{c.description.slice(0, 600)}</p>}
        <p className="hero-next">
          {g.next ? <>Próxima sessão: <strong>{next}</strong>{g.next.date ? ` (${showDay(g.next.date, { day: 'numeric', month: 'long' })})` : ''}</>
            : <>Nenhuma sessão planejada. Mexida {relTime(c.updatedAt)}.</>}
        </p>
        <div className="row gap wrap hero-go">
          <Btn variant="primary" onClick={(e) => openCampaign(e.currentTarget, c.id, 'visao')}>Abrir campanha</Btn>
          <Btn icon={<Swords size={16} />} title="A tela para usar durante o jogo: sessão, cenas e segredos a revelar" onClick={(e) => openCampaign(e.currentTarget, c.id, 'mesa')}>Modo mesa</Btn>
          {sample && <Btn variant="ghost" icon={<Plus size={16} />} title="Começa uma campanha sua, em branco" onClick={create}>Criar a minha</Btn>}
        </div>
        {sample && <p className="hero-sample">É um exemplo: mexa sem medo. Para tirar daqui, use Excluir no cartão dele (a lixeira; no celular, dentro dos três pontos). Para ter de volta, Configurações, aba Ajuda.</p>}
      </div>
      <p className="hero-legend">
        {g.count === 0 ? 'Crie o primeiro personagem ou local e ele aparece aqui como uma estrela.'
          : <>{plural(g.sky.stars.length, 'ponto', 'pontos')} e {plural(g.links, 'ligação', 'ligações')}{g.count > g.sky.stars.length ? `, os mais conectados de ${g.count}` : ''}. {isTouch() ? 'Toque' : 'Clique'} num ponto para abrir a ficha.</>}
      </p>
    </section>
  );
}

function Welcome({ create }: { create: () => void }) {
  return (
    <section className="hero" aria-label="Boas-vindas">
      <Constellation id="bem-vindo" sky={WELCOME} onPick={create} />
      <div className="hero-text">
        <h1>Toda campanha começa com um primeiro ponto</h1>
        <p className="hero-lede">Crie personagens, lugares, tramas e sessões, ligue uns aos outros e veja a sua história tomar forma. Tudo fica salvo neste navegador, sem conta e sem internet.</p>
        <div className="row gap wrap hero-go">
          <Btn variant="primary" icon={<Plus size={16} />} onClick={create}>Nova campanha</Btn>
          <Btn icon={<Sparkles size={16} />} title="Põe na lista uma campanha completa, com mapas e sessões, para você explorar. Dá para excluir depois." onClick={() => void openSample()}>Abrir exemplo</Btn>
        </div>
      </div>
    </section>
  );
}

function CreateForm({ asked, close }: { asked: number; close: () => void }) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.scrollIntoView({ block: 'center', behavior: lessMotion() ? 'auto' : 'smooth' });
    form.current?.querySelector('input')?.focus({ preventScroll: true });
  }, [asked]);
  const [name, setName] = useState(''); const [system, setSystem] = useState(''); const [desc, setDesc] = useState('');
  const busy = useRef(false);
  const create = async () => {
    if (busy.current) return; // Enter duas vezes não cria duas
    busy.current = true;
    try { const c = await save(() => createCampaign(name, desc, system)); if (c) openCampaign(form.current, c.id, 'visao'); } finally { busy.current = false; }
  };
  return (
    <form ref={form} className="card create-card" onSubmit={(e) => { e.preventDefault(); void create(); }} onKeyDown={(e) => { if (e.key === 'Escape') close(); }}>
      <div className="field"><label htmlFor="cn">Nome</label><input id="cn" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="A Queda de Valmora" required /></div>
      <div className="field"><label htmlFor="cs">Sistema (opcional)</label><input id="cs" className="input" value={system} onChange={(e) => setSystem(e.target.value)} placeholder="Qualquer um: D&D, Tormenta, Ordem Paranormal, próprio…" /></div>
      <div className="field span2"><label htmlFor="cd">Premissa (opcional)</label><textarea id="cd" className="input" rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Do que se trata a campanha, em uma frase" /></div>
      <div className="row gap span2 end">
        <Btn variant="ghost" onClick={close}>Cancelar</Btn>
        <Btn variant="primary" type="submit">Criar campanha</Btn>
      </div>
    </form>
  );
}

/** Uma linha sobre a cópia de segurança. Quando ela falha, quem avisa é a faixa do topo. */
function CopyStatus({ open, other }: { open: () => void; other: () => void }) {
  const { status, name, at } = useFolder();
  if (status !== 'on' && status !== 'off') return null;
  return (
    <p className="copy-status">
      {status === 'on' ? <FolderCheck size={16} /> : <FolderSync size={16} />}
      <span>{status === 'on' ? <>Cópia automática ligada na pasta <strong>{name}</strong>{at ? `, a última ${relTime(at)}` : ''}.</> : 'Suas campanhas existem só neste navegador.'}</span>
      <button type="button" className="linklike" onClick={open}>{status === 'on' ? 'Ver detalhes' : canUseFolder() ? 'Ligar a cópia automática' : 'Fazer uma cópia'}</button>
      <button type="button" className="linklike" title="Os passos para levar uma campanha do computador ao celular, e trazer de volta" onClick={other}>Usar em outro aparelho</button>
    </p>
  );
}
