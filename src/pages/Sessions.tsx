import { useEffect, useRef, useState } from 'react';
import {
  CalendarDays, Plus, Trash2, ArrowLeft, Check, Clock, PauseCircle, X, Target, Zap, History, Link2, Swords, ListPlus,
} from 'lucide-react';
import type { ItemStatus, Session, SessionItem } from '../db/types';
import { useCampaign, useLinkSuggest } from '../lib/campaign';
import { useUI } from '../lib/store';
import { flushPending, save, saved } from '../lib/save';
import { plural, short, showDay } from '../lib/format';
import { createSession, deleteSession, updateSession, uid, type Patch } from '../db/repo';
import { go, href, useRoute } from '../lib/router';
import { isTouch, lessMotion } from '../lib/device';
import { useNarrow } from '../lib/narrow';
import { removeWithUndo } from '../lib/removal';
import { AutoText, Avatar, Btn, Empty } from '../components/ui';
import { EntityPicker } from '../components/EntityPicker';
import { HoldBtn, Segmented } from '../components/motion';
import { SessionSecrets } from '../components/Secrets';

const STATUS: Record<ItemStatus, { label: string; icon: typeof Check; next: ItemStatus }> = {
  planned: { label: 'Planejado', icon: Clock, next: 'done' },
  done: { label: 'Realizado', icon: Check, next: 'postponed' },
  postponed: { label: 'Adiado', icon: PauseCircle, next: 'planned' },
};

export function SessionsPage() {
  const { campaign, sessions } = useCampaign();
  const { sub } = useRoute();
  const current = sub ? sessions.find((s) => s.id === sub) : undefined;
  const create = async () => { const s = await save(() => createSession(campaign.id), true); if (s) go(campaign.id, 'sessoes', s.id); };
  const sorted = [...sessions].sort((a, b) => b.number - a.number);

  return (
    <div className={`page sessions ${current ? 'has-editor' : ''}`}>
      <div className="sessions-list">
        <header className="page-head">
          <div><p className="eyebrow">Mesa</p><h1>Sessões <span className="count big">{sessions.length}</span></h1></div>
          <Btn variant="primary" icon={<Plus size={16} />} onClick={create}>Nova sessão</Btn>
        </header>
        {sessions.length === 0 ? (
          <Empty icon={<CalendarDays size={28} />} title="Nenhuma sessão">
            <p className="muted">Planeje objetivos e eventos, ligue personagens e locais, e registre o que aconteceu.</p>
            <Btn variant="primary" icon={<Plus size={16} />} onClick={create}>Planejar a primeira</Btn>
          </Empty>
        ) : (
          <ul className="session-cards">
            {sorted.map((s) => {
              const done = s.items.filter((i) => i.status === 'done').length;
              return (
                <li key={s.id}>
                  <a href={href(campaign.id, 'sessoes', s.id)} className={`session-card ${s.id === sub ? 'active' : ''}`} aria-current={s.id === sub ? 'page' : undefined}>
                    <span className="session-num lg">{s.number}</span>
                    <span className="grow">
                      <strong>{s.title}</strong>
                      <span className="muted small block">{showDay(s.date, { day: '2-digit', month: 'short', year: 'numeric' })} · {s.items.length ? `${done}/${s.items.length} ${s.items.length === 1 ? 'item' : 'itens'}` : 'sem itens'}</span>
                    </span>
                    <span className={`pill ${s.status}`}>{s.status === 'done' ? 'Jogada' : 'Planejada'}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {current ? <SessionEditor s={current} key={current.id} /> : sub && <p className="muted pad">Sessão não encontrada.</p>}
    </div>
  );
}

function SessionEditor({ s }: { s: Session }) {
  const d = useCampaign();
  const openEntity = useUI((x) => x.openEntity); const toast = useUI((x) => x.toast); // só as funções: assinar tudo redesenharia a sessão a cada letra
  const [linking, setLinking] = useState(false);
  const up = (patch: Patch<Session>) => saved(() => updateSession(s.id, patch));
  const suggest = useLinkSuggest();
  const prev = d.sessions.filter((x) => x.number < s.number).sort((a, b) => b.number - a.number)[0];
  const linked = s.linkedIds.map((id) => d.byId.get(id)).filter(Boolean) as NonNullable<ReturnType<typeof d.byId.get>>[];

  const setItem = (id: string, patch: Partial<SessionItem>) => up((c) => ({ items: c.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));
  const dropItem = (i: SessionItem) => {
    const rest = (c: Session) => ({ items: c.items.filter((x) => x.id !== i.id) });
    if (i.text.trim()) void removeWithUndo(s.campaignId, `Item removido: ${short(i.text)}`, () => updateSession(s.id, rest)); else void up(rest); // item em branco não faz falta
  };
  const addItem = (kind: SessionItem['kind']) => up((c) => ({ items: [...c.items, { id: uid(), kind, text: '', status: 'planned' }] }));

  const carry = async () => {
    if (!prev) return;
    const pending = prev.items.filter((i) => i.status !== 'done' && !s.items.some((x) => x.text === i.text));
    const links = prev.linkedIds.filter((id) => !s.linkedIds.includes(id));
    if (!pending.length && !links.length) { toast('Nada pendente na sessão anterior.', 'info'); return; }
    const ok = await up((c) => ({
      items: [...c.items, ...pending.map((i) => ({ ...i, id: uid(), status: 'planned' as const }))],
      linkedIds: [...new Set([...c.linkedIds, ...links])],
    }));
    if (ok) toast(`Trouxe da sessão ${prev.number}: ${plural(pending.length, 'item', 'itens')} e ${plural(links.length, 'vínculo', 'vínculos')}.`);
  };

  // veio de "Encerrar sessão": leva direto ao resumo
  const toSummary = useRoute().query.get('resumo') === '1';
  const summaryBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!toSummary) return;
    const t = setTimeout(() => {
      summaryBox.current?.scrollIntoView({ block: 'center', behavior: lessMotion() ? 'auto' : 'smooth' });
      summaryBox.current?.querySelector('textarea')?.focus({ preventScroll: true });
    }, 60);
    return () => clearTimeout(t);
  }, [toSummary]);
  const log = s.notes.split('\n').flatMap((l) => { const m = /^- \[\d{1,2}:\d{2}\]\s*(.+)$/.exec(l.trim()); return m ? [`- ${m[1]}`] : []; });
  const logUsed = log.length > 0 && log.every((l) => s.summary.includes(l));
  const useLog = () => {
    flushPending(`${s.id}:summary`);
    void up((c) => ({ summary: [c.summary.trimEnd(), ...log.filter((l) => !c.summary.includes(l))].filter(Boolean).join('\n') }));
  };
  const play = () => { flushPending(`${s.id}:`); go(d.campaign.id, 'mesa', null, { s: s.id }); };

  const remove = async () => {
    if (await saved(() => deleteSession(s.id))) go(d.campaign.id, 'sessoes');
  };

  const itemList = (kind: SessionItem['kind'], title: string, Icon: typeof Target) => {
    const list = s.items.filter((i) => i.kind === kind);
    return (
      <section className="block">
        <div className="block-head">
          <h4><Icon size={14} /> {title}</h4>
          <Btn size="sm" variant="ghost" icon={<Plus size={14} />} onClick={() => addItem(kind)}>Adicionar</Btn>
        </div>
        {list.length === 0 && <p className="muted small">Nenhum.</p>}
        <ul className="checklist">
          {list.map((i) => {
            const st = STATUS[i.status]; const I = st.icon;
            return (
              <li key={i.id} className={`check-item st-${i.status}`}>
                <button type="button" className="status-btn" onClick={() => setItem(i.id, { status: st.next })} title={`${st.label}: ${isTouch() ? 'toque' : 'clique'} para mudar`} aria-label={`Status: ${st.label}. Mudar`}>
                  <I size={15} /><span>{st.label}</span>
                </button>
                <AutoText wrap value={i.text} saveKey={`${s.id}:item:${i.id}`} onCommit={(text) => setItem(i.id, { text })} className="grow" placeholder="Descreva…" autoFocus={!i.text} />
                <Btn size="sm" variant="ghost" icon={<X size={14} />} aria-label="Remover item" title="Remover" onClick={() => dropItem(i)} />
              </li>
            );
          })}
        </ul>
      </section>
    );
  };

  const narrow = useNarrow();
  const title = <AutoText wrap value={s.title} saveKey={`${s.id}:title`} onCommit={(t) => up({ title: t })} inputClass="title-input" className="grow" ariaLabel="Título da sessão" />;

  return (
    <article className="session-editor" aria-label={`Sessão ${s.number}`}>
      <header className="sheet-top">
        <Btn variant="ghost" className="only-sm" icon={<ArrowLeft size={16} />} aria-label="Voltar à lista" onClick={() => go(d.campaign.id, 'sessoes')} />
        {narrow ? <strong className="grow truncate">Sessão {s.number}</strong> : <><span className="session-num lg">{s.number}</span>{title}</>}
        {s.status === 'planned' && <Btn variant="primary" icon={<Swords size={16} />} title="Abrir esta sessão no modo mesa" onClick={play}>Jogar</Btn>}
        <HoldBtn variant="ghost" icon={<Trash2 size={16} />} aria-label="Excluir sessão (segure)" title="Excluir sessão" onConfirm={remove}
          hint={`Segure para excluir a sessão ${s.number}. Ela e todas as anotações serão apagadas.`} />
      </header>
      <div className="sheet-body">
        {narrow && title}
        <div className="row gap wrap">
          <AutoText label="Data" type="date" value={s.date} saveKey={`${s.id}:date`} onCommit={(date) => up({ date })} />
          <div className="field"><label htmlFor="sn">Número</label><input id="sn" type="number" min={0} className="input num-input" defaultValue={s.number} key={s.number} onBlur={(e) => {
            const n = e.target.value.trim() === '' ? NaN : Number(e.target.value);
            if (!Number.isInteger(n) || n < 0) e.target.value = String(s.number); // vazio ou inválido: volta ao número que estava
            else if (n !== s.number) up({ number: n });
          }} /></div>
          <Segmented className="labeled" label="Estado da sessão">
            <button type="button" aria-pressed={s.status === 'planned'} onClick={() => up({ status: 'planned' })}>Planejada</button>
            <button type="button" aria-pressed={s.status === 'done'} onClick={() => up({ status: 'done' })}>Jogada</button>
          </Segmented>
          <span className="grow" />
          {prev && <Btn icon={<History size={15} />} onClick={carry} title="Copia objetivos/eventos não realizados e vínculos da sessão anterior">Trazer pendências da sessão {prev.number}</Btn>}
        </div>

        {prev?.summary && (
          <details className="prev-summary">
            <summary>Resumo da sessão {prev.number}: {prev.title}</summary>
            <p>{prev.summary}</p>
          </details>
        )}

        <div className="session-cols">
          <div>
            {itemList('objective', 'Objetivos', Target)}
            {itemList('event', 'Eventos planejados', Zap)}
            <AutoText label="Preparação" multiline rows={4} value={s.prep} saveKey={`${s.id}:prep`} onCommit={(prep) => up({ prep })} suggest={suggest} placeholder="Mapas, música, falas de NPC, estatísticas…" />
          </div>
          <div>
            <section className="block">
              <div className="block-head">
                <h4><Link2 size={14} /> Personagens, locais e notas</h4>
                <Btn size="sm" variant={linking ? 'ghost' : 'subtle'} icon={linking ? <X size={14} /> : <Plus size={14} />} onClick={() => setLinking(!linking)}>{linking ? 'Fechar' : 'Vincular'}</Btn>
              </div>
              {linking && <EntityPicker exclude={s.linkedIds} onPick={(e) => up((c) => ({ linkedIds: [...new Set([...c.linkedIds, e.id])] }))} />}
              {linked.length ? (
                <ul className="linked-chips">
                  {linked.map((e) => (
                    <li key={e.id} className="linked-chip">
                      <button type="button" onClick={() => openEntity(e.id)}><Avatar e={e} size={22} />{e.name}</button>
                      <button type="button" className="x" aria-label={`Desvincular ${e.name}`} title="Desvincular" onClick={() => void removeWithUndo(s.campaignId, `"${e.name}" saiu da sessão.`, () => updateSession(s.id, (c) => ({ linkedIds: c.linkedIds.filter((x) => x !== e.id) })))}><X size={12} /></button>
                    </li>
                  ))}
                </ul>
              ) : !linking && <p className="muted small">Nada vinculado.</p>}
            </section>
            <SessionSecrets s={s} />
            <AutoText label="Anotações do mestre" multiline rows={4} value={s.notes} saveKey={`${s.id}:notes`} onCommit={(notes) => up({ notes })} suggest={suggest} />
          </div>
        </div>

        <div className="session-cols">
          <div ref={summaryBox} className="summary-box">
            <AutoText label="Resumo da sessão" multiline rows={4} value={s.summary} saveKey={`${s.id}:summary`} onCommit={(summary) => up({ summary })} suggest={suggest} placeholder="O que aconteceu (preencha depois de jogar)" />
            {log.length > 0 && !logUsed && <Btn size="sm" icon={<ListPlus size={14} />} onClick={useLog}>Usar o registro ao vivo ({log.length})</Btn>}
          </div>
          <AutoText label="Acontecimentos importantes" multiline rows={4} value={s.highlights} saveKey={`${s.id}:hl`} onCommit={(highlights) => up({ highlights })} suggest={suggest} placeholder="Decisões, mortes, segredos revelados…" />
        </div>
      </div>
    </article>
  );
}
