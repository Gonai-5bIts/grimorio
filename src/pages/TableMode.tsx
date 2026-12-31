import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { flushSync } from 'react-dom';
import { useDeferredValue, useMemo, useRef, useState, type ReactNode } from 'react';
import { Map as MapIcon, Swords, Check, Clock, PauseCircle, Plus, X, Send, Flag, Search as SearchIcon, Eye, EyeOff, Sun, SunDim } from 'lucide-react';
import type { ItemStatus, Session } from '../db/types';
import { pickSession, useCampaign, useResolve } from '../lib/campaign';
import { KINDS } from '../lib/kinds';
import { useUI } from '../lib/store';
import { save, saved } from '../lib/save';
import { hasKeyboard, isTouch } from '../lib/device';
import { useDraft } from '../lib/draft';
import { useNarrow } from '../lib/narrow';
import { canWake, useWake } from '../lib/wake';
import { removeWithUndo } from '../lib/removal';
import { createSession, uid, updateSession, type Patch } from '../db/repo';
import { go, useRoute } from '../lib/router';
import { Markdown } from '../lib/markdown';
import { searchAll } from '../lib/search';
import { Avatar, Btn, Empty, KindChip } from '../components/ui';
import { Segmented } from '../components/motion';
import { TurnBar, TurnOrder } from '../components/TurnOrder';
import { SessionSecrets, sessionSecrets, Veil } from '../components/Secrets';

const STATUS: Record<ItemStatus, { label: string; icon: typeof Check; next: ItemStatus }> = {
  planned: { label: 'Planejado', icon: Clock, next: 'done' },
  done: { label: 'Realizado', icon: Check, next: 'postponed' },
  postponed: { label: 'Adiado', icon: PauseCircle, next: 'planned' },
};

// No celular a tela mostra uma parte por vez. A escolhida fica lembrada: sair para o mapa e voltar não perde o lugar.
type Tab = 'roteiro' | 'registro' | 'cena' | 'consulta';
const TABS: [Tab, string, string][] = [
  ['roteiro', 'Roteiro', 'O que você planejou, a preparação e o fim da sessão'], ['registro', 'Registro', 'Anotar o que acontece, com a hora'],
  ['cena', 'Em cena', 'Quem e o que está na cena, com os segredos e a iniciativa'], ['consulta', 'Consulta', 'Achar qualquer ficha pelo nome'],
];
const TAB_KEY = 'grimorio:mesa-aba';
const lastTab = (): Tab => { try { const t = sessionStorage.getItem(TAB_KEY); return TABS.find(([k]) => k === t)?.[0] ?? 'roteiro'; } catch { return 'roteiro'; } };

/** Tela para usar durante o jogo: checklist, registro ao vivo e consulta rápida. */
export function TableModePage() {
  const d = useCampaign();
  const route = useRoute();
  const s = pickSession(d.sessions, route.query.get('s'));
  const create = async () => { const n = await save(() => createSession(d.campaign.id), true); if (n) go(d.campaign.id, 'mesa', null, { s: n.id }); };

  if (!s) {
    return (
      <div className="page">
        <Empty icon={<Swords size={28} />} title="Nenhuma sessão para jogar">
          <p className="muted">O modo mesa usa uma sessão: objetivos, elementos em cena e um registro do que acontece.</p>
          <Btn variant="primary" icon={<Plus size={16} />} onClick={create}>Criar sessão</Btn>
        </Empty>
      </div>
    );
  }
  return <Table s={s} key={s.id} />;
}

function Table({ s }: { s: Session }) {
  const d = useCampaign();
  const { openEntity, confirm, toast } = useUI();
  const up = (patch: Patch<Session>) => saved(() => updateSession(s.id, patch));
  const maps = useLiveQuery(() => db.maps.where('campaignId').equals(d.campaign.id).toArray(), [d.campaign.id]);
  const partyMap = maps?.find((m) => m.id === d.campaign.party?.mapId);
  // sem grupo no mapa: com um mapa só, já abre pedindo o lugar; com vários, deixa escolher
  const toParty = () => { const m = partyMap ?? (maps?.length === 1 ? maps[0] : null); if (m) go(d.campaign.id, 'mapas', m.id, { grupo: '1' }); else go(d.campaign.id, 'mapas'); };
  const [log, setLog] = useDraft(s.id, 'registro');
  const [newItem, setNewItem] = useDraft(s.id, 'roteiro');
  const [kept] = useState(!!log.trim()); // já havia texto esperando ao abrir a tela
  const [q, setQ] = useState('');
  const [secrets, setSecrets] = useState(false);
  const scene = s.linkedIds.map((id) => d.byId.get(id)).filter((e): e is NonNullable<typeof e> => !!e);
  const resolve = useResolve();
  const inPlay = sessionSecrets(d.entities, s);
  const anyVeil = inPlay.here.length > 0 || scene.some((e) => e.secret.trim());
  const dq = useDeferredValue(q);
  const hits = useMemo(() => searchAll(dq, d.entities, []).slice(0, 8), [dq, d.entities]);
  const narrow = useNarrow();
  const [tab, setTab] = useState(lastTab);
  const off = (t: Tab) => narrow && tab !== t; // as partes escondidas continuam montadas: nada do que foi digitado se perde
  const bar = useRef<HTMLDivElement>(null); const search = useRef<HTMLInputElement>(null);
  const show = (t: Tab) => {
    flushSync(() => setTab(t));
    try { sessionStorage.setItem(TAB_KEY, t); } catch { /* vale só nesta tela */ }
    const box = bar.current?.closest('.content');
    if (box && bar.current) box.scrollTop = Math.min(box.scrollTop, box.scrollTop + bar.current.getBoundingClientRect().top - box.getBoundingClientRect().top); // começa no alto, com as abas no mesmo lugar
    if (t === 'consulta' && !q) search.current?.focus({ preventScroll: true }); // no mesmo toque: é o que deixa o teclado abrir
  };
  const [awake, setAwake] = useWake(() => toast('O aparelho não deixou manter a tela acesa agora, talvez pela bateria fraca. Tento de novo quando você tocar na tela.', 'info'));
  const toggleAwake = () => { setAwake(!awake); toast(awake ? 'A tela volta a apagar no tempo normal do aparelho.' : 'A tela fica acesa enquanto o Modo mesa estiver aberto. Gasta mais bateria.', 'info'); };
  const wakeable = canWake() && (narrow || isTouch() || awake); // ligado, há sempre onde desligar
  // sem nada escrito, a Consulta já oferece quem costuma ser procurado
  const handy = useMemo(() => (narrow ? d.entities.filter((e) => e.favorite || e.kind === 'character').sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.updatedAt - a.updatedAt).slice(0, 8) : []), [narrow, d.entities]);
  const found = q.trim() ? hits.flatMap((h) => h.entity ?? []) : handy;
  // guardados prontos: com registro e roteiro longos, refazer tudo a cada letra ou troca de aba travaria a tela
  const logLines = useMemo(() => s.notes.split('\n').filter((l) => l.trim()), [s.notes]);
  const logList = useMemo(() => <ul className="live-log">{[...logLines].reverse().map((l, i) => <li key={logLines.length - i}><Markdown text={l.replace(/^- /, '')} resolve={resolve} open={(e) => openEntity(e.id, true)} /></li>)}</ul>, [logLines, resolve, openEntity]);
  const prepText = useMemo(() => <Markdown text={s.prep} resolve={resolve} open={(e) => openEntity(e.id, true)} />, [s.prep, resolve, openEntity]);
  const itemsKey = JSON.stringify(s.items); // cada gravação relê a sessão inteira: a lista é outra, mas o conteúdo costuma ser o mesmo
  const plan = useMemo(() => s.items.map((i) => {
    const st = STATUS[i.status]; const I = st.icon;
    return (
      <li key={i.id} className={`check-item st-${i.status}`}>
        <button type="button" className="status-btn" onClick={() => void saved(() => updateSession(s.id, (c) => ({ items: c.items.map((x) => (x.id === i.id ? { ...x, status: st.next } : x)) })))}
          aria-label={`${i.text || 'Item'}: ${st.label}. Mudar`} title={`${st.label}: ${isTouch() ? 'toque' : 'clique'} para mudar`}><I size={15} /><span>{st.label}</span></button>
        <span className="grow check-text">{i.text || <em className="muted">sem descrição</em>}</span>
      </li>
    );
  }), [itemsKey, s.id]);

  // se a gravação falhar, o texto volta para o campo, junto do que já tiver sido escrito depois
  const typed = useRef({ log, item: newItem }); typed.current = { log, item: newItem };
  const giveBack = (t: string, now: string) => [t, now.trim()].filter(Boolean).join(' ');
  const addLog = () => {
    const t = log.trim(); if (!t) return;
    const hh = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    setLog('');
    void up((c) => ({ notes: `${c.notes.trimEnd()}${c.notes.trim() ? '\n' : ''}- [${hh}] ${t}` })).then((ok) => { if (!ok) setLog(giveBack(t, typed.current.log)); });
  };
  const addItem = () => {
    const t = newItem.trim(); if (!t) return;
    setNewItem('');
    void up((c) => ({ items: [...c.items, { id: uid(), kind: 'event', text: t, status: 'planned' }] })).then((ok) => { if (!ok) setNewItem(giveBack(t, typed.current.item)); });
  };
  const toggleScene = (id: string) => up((c) => ({ linkedIds: c.linkedIds.includes(id) ? c.linkedIds.filter((x) => x !== id) : [...c.linkedIds, id] }));
  const finish = async () => {
    const ok = await confirm({ title: 'Encerrar a sessão?', message: 'Ela fica marcada como jogada. Em seguida você escreve o resumo; dá para começar pelo registro ao vivo.', confirmLabel: 'Encerrar' });
    if (!ok) return;
    if (!(await up({ status: 'done' }))) return;
    toast(`Sessão ${s.number} encerrada.`, 'ok');
    go(d.campaign.id, 'sessoes', s.id, { resumo: '1' });
  };

  const picker = (
    <select className="input auto" aria-label="Trocar de sessão" value={s.id} onChange={(e) => go(d.campaign.id, 'mesa', null, { s: e.target.value })}>
      {[...d.sessions].sort((a, b) => b.number - a.number).map((x) => <option key={x.id} value={x.id}>Sessão {x.number}{x.title ? ` · ${x.title}` : ''}{x.status === 'done' ? ' (jogada)' : ''}</option>)}
    </select>
  );
  const mark: Partial<Record<Tab, ReactNode>> = {
    registro: log.trim() && tab !== 'registro' ? <i className="tab-dot" role="img" aria-label="há texto por registrar" /> : null,
    cena: scene.length ? <span className="count">{scene.length}</span> : null,
  };

  return (
    <div className="page table-mode">
      {narrow ? (
        <header className="mesa-head">
          <h1 className="sr-only">Modo mesa: sessão {s.number}{s.title ? `, ${s.title}` : ''}</h1>
          {d.sessions.length > 1 ? picker : <strong className="grow truncate">Sessão {s.number}{s.title ? ` · ${s.title}` : ''}</strong>}
          {!!maps?.length && <button type="button" className="mini-btn" onClick={toParty} title={partyMap ? `Abre o mapa onde o grupo está: ${partyMap.name}` : 'Escolha no mapa onde o grupo está'}><MapIcon size={18} /><span>Mapa</span></button>}
          {wakeable && <button type="button" className="mini-btn" aria-pressed={awake} onClick={toggleAwake} title="Impede a tela de apagar enquanto o Modo mesa estiver aberto">{awake ? <Sun size={18} /> : <SunDim size={18} />}<span>Tela acesa</span></button>}
        </header>
      ) : <header className="page-head">
        <div className="grow">
          <p className="eyebrow"><Swords size={13} /> Modo mesa</p>
          <h1><span className="session-num lg">{s.number}</span> {s.title || `Sessão ${s.number}`}</h1>
        </div>
        {d.sessions.length > 1 && picker}
        {!!maps?.length && <Btn icon={<MapIcon size={16} />} onClick={toParty} title={partyMap ? `O grupo está em ${partyMap.name}` : 'Escolha no mapa onde o grupo está'}>{partyMap ? 'Onde o grupo está' : 'Pôr o grupo no mapa'}</Btn>}
        {s.status === 'planned'
          ? <Btn variant="primary" icon={<Flag size={16} />} onClick={finish}>Encerrar sessão</Btn>
          : <span className="chip">Jogada</span>}
        {wakeable && <Btn icon={awake ? <Sun size={16} /> : <SunDim size={16} />} aria-pressed={awake} onClick={toggleAwake} title="Impede a tela de apagar enquanto o Modo mesa estiver aberto">{awake ? 'Tela acesa' : 'Manter tela acesa'}</Btn>}
      </header>}
      {narrow && (
        <><div ref={bar} /><div className="mesa-tabs">
          <Segmented label="Partes do Modo mesa">
            {TABS.map(([t, name, tip]) => <button key={t} type="button" aria-pressed={tab === t} title={tip} onClick={() => show(t)}>{name}{mark[t]}</button>)}
          </Segmented>
          <TurnBar s={s} />
        </div></>
      )}

      {/* na tela larga, a parte em uso vira a aba da vez: estreitar ou girar não esconde o campo onde a pessoa escreve */}
      <div className="table-cols" onFocusCapture={(ev) => { const t = !narrow && (ev.target as HTMLElement).closest<HTMLElement>('[data-tab]')?.dataset.tab; if (t) setTab(t as Tab); }}>
        <div className="stack">
          <section className="panel" data-tab="roteiro" hidden={off('roteiro')}>
            <h2>Roteiro</h2>
            {s.items.length === 0 && <p className="muted small">Sem objetivos ou eventos planejados.</p>}
            <ul className="checklist">
              {plan}
            </ul>
            <form className="row gap-sm" onSubmit={(e) => { e.preventDefault(); addItem(); }}>
              <input className="input grow" value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Algo que surgiu na mesa…" aria-label="Novo item do roteiro" />
              <Btn type="submit" size="sm" icon={<Plus size={14} />} disabled={!newItem.trim()}>Adicionar</Btn>
            </form>
          </section>

          <section className="panel" data-tab="registro" hidden={off('registro')}>
            <h2>Registro ao vivo</h2>
            <form className="row gap-sm" onSubmit={(e) => { e.preventDefault(); addLog(); }}>
              <input className="input grow" value={log} onChange={(e) => setLog(e.target.value)} placeholder="O que acabou de acontecer?" aria-label="Registrar acontecimento" autoFocus={hasKeyboard()} />
              <Btn type="submit" size="sm" variant="primary" icon={<Send size={14} />} disabled={!log.trim()} aria-label="Registrar" />
            </form>
            {kept && log.trim() && <p className="muted small">Você escreveu isto e ainda não registrou. O texto fica guardado neste aparelho até enviar.</p>}
            {logLines.length === 0
              ? <p className="muted small">{isTouch() ? 'Escreva e toque em enviar.' : <>Escreva e aperte <kbd>Enter</kbd>.</>} Cada linha vai para as anotações da sessão, com a hora.</p>
              : logList}
          </section>

          {s.prep.trim() && (
            <details className="panel" hidden={off('roteiro')}><summary><h2>Preparação</h2></summary>{prepText}</details>
          )}
          {narrow && tab === 'roteiro' && (s.status === 'planned'
            ? <Btn icon={<Flag size={16} />} onClick={finish} title="Marca a sessão como jogada e abre o resumo">Encerrar sessão</Btn>
            : <p className="muted small">Esta sessão já foi jogada.</p>)}
        </div>

        <div className="stack">
          <div className="turns-slot" data-tab="cena" hidden={off('cena')}><TurnOrder s={s} scene={scene} bar={!narrow} visible={!off('cena')} /></div>
          <section className="panel" data-tab="cena" hidden={off('cena')}>
            <div className="row gap-sm"><h2 className="grow">Em cena</h2>
              {anyVeil && <Btn size="sm" variant="ghost" icon={secrets ? <EyeOff size={14} /> : <Eye size={14} />} aria-pressed={secrets} onClick={() => setSecrets(!secrets)}>{secrets ? 'Cobrir segredos' : 'Descobrir segredos'}</Btn>}
            </div>
            {scene.length === 0 && <p className="muted small">{narrow ? <>Na aba <button type="button" className="linklike" onClick={() => show('consulta')}>Consulta</button>, procure e toque em Pôr em cena.</> : 'Busque abaixo e ponha personagens, locais e itens em cena.'}</p>}
            <ul className="scene-grid">
              {scene.map((e) => (
                <li key={e.id} className="scene-card" style={{ '--k': KINDS[e.kind].color } as React.CSSProperties}>
                  <button type="button" className="scene-open" onClick={() => openEntity(e.id, true)}>
                    <Avatar e={e} size={36} />
                    <span className="grow">
                      <strong>{e.name}</strong>
                      <span className="muted small block">{e.category || KINDS[e.kind].label}</span>
                    </span>
                  </button>
                  {e.summary && <p className="small">{e.summary}</p>}
                  {e.secret.trim() && <Veil text={e.secret} label="Só o mestre sabe" openAll={secrets} />}
                  <button type="button" className="scene-remove" aria-label={`Tirar "${e.name}" de cena`} title="Tirar de cena" onClick={() => void removeWithUndo(s.campaignId, `"${e.name}" saiu de cena.`, () => updateSession(s.id, (c) => ({ linkedIds: c.linkedIds.filter((x) => x !== e.id) })))}><X size={13} /></button>
                </li>
              ))}
            </ul>
            <SessionSecrets s={s} veiled openAll={secrets} />
          </section>

          <section className="panel" data-tab="consulta" hidden={off('consulta')}>
            <h2>Consulta rápida</h2>
            <div className="field icon-field">
              <SearchIcon size={15} aria-hidden />
              <input ref={search} className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, etiqueta (#), texto…" aria-label="Consulta rápida" />
            </div>
            {!q.trim() && found.length > 0 && <p className="muted small">Favoritos e personagens editados por último:</p>}
            {q.trim() && hits.length === 0 && <p className="muted small">Nada encontrado.</p>}
            <ul className="quick-hits">
              {found.map((e) => (
                <li key={e.id} className="row gap-sm">
                  <button type="button" className="quick-hit grow" onClick={() => openEntity(e.id, true)}>
                    <Avatar e={e} size={22} /><strong>{e.name}</strong><KindChip kind={e.kind} text={e.category || KINDS[e.kind].label} />
                  </button>
                  <Btn size="sm" variant={s.linkedIds.includes(e.id) ? 'subtle' : 'ghost'} onClick={() => toggleScene(e.id)}>
                    {s.linkedIds.includes(e.id) ? 'Em cena' : 'Pôr em cena'}
                  </Btn>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
