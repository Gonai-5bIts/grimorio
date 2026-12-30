import { useState } from 'react';
import { CalendarDays, Plus, Star, Clock, NotebookPen, Swords, Users } from 'lucide-react';
import { localDay, showDay } from '../lib/format';
import { useCampaign } from '../lib/campaign';
import { KINDS, KIND_ORDER } from '../lib/kinds';
import { useUI } from '../lib/store';
import { save } from '../lib/save';
import { createEntity, createSession } from '../db/repo';
import { go, href } from '../lib/router';
import { useNarrow } from '../lib/narrow';
import { Menu } from '../components/Menu';
import { Avatar, Btn, KindIcon, relTime } from '../components/ui';
import type { EntityKind, Session } from '../db/types';
import { SecretsPanel } from '../components/Secrets';

export function Overview() {
  const { campaign, entities, sessions } = useCampaign();
  const openEntity = useUI((s) => s.openEntity);

  const quick = async (kind: EntityKind) => {
    const e = await save(() => createEntity(campaign.id, kind), true);
    if (e) openEntity(e.id);
  };
  const newSession = async () => { const s = await save(() => createSession(campaign.id), true); if (s) go(campaign.id, 'sessoes', s.id); };
  const narrow = useNarrow(640);
  const [whole, setWhole] = useState(false);
  const recent = [...entities].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, narrow ? 4 : 8);
  const notes = entities.filter((e) => e.kind === 'note').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4);
  const chars = entities.filter((e) => e.kind === 'character').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6);
  const today = localDay();
  const upcoming = sessions.filter((s) => s.status === 'planned').sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);
  const later = narrow ? upcoming.slice(1) : upcoming; // na tela estreita a primeira tem um cartão só dela
  const favorites = entities.filter((e) => e.favorite).slice(0, 8);

  return (
    <div className="page overview">
      <header className="page-head">
        <div>
          <p className="eyebrow">{campaign.system || 'Campanha'}</p>
          <h1>{campaign.name}</h1>
          {campaign.description && (narrow
            ? <button type="button" className={`lede lede-btn ${whole ? '' : 'clamp2'}`} aria-expanded={whole} title={whole ? 'Encolher a descrição' : 'Ler a descrição inteira'} onClick={() => setWhole(!whole)}>{campaign.description}</button>
            : <p className="lede">{campaign.description}</p>)}
        </div>
      </header>

      {narrow ? <>
        <NextSession s={upcoming[0]} today={today} plan={newSession} />
        <div className="create-row">
          <Menu icon={<Plus size={16} />} label="Criar" showLabel variant="primary" size="md" reveal className="create-menu">
            {(close) => <>
              {KIND_ORDER.map((k) => <Btn key={k} variant="ghost" icon={<KindIcon kind={k} size={17} />} style={{ '--k': KINDS[k].color } as React.CSSProperties} onClick={() => { close(); void quick(k); }}>{KINDS[k].label}</Btn>)}
              <Btn variant="ghost" icon={<CalendarDays size={17} />} onClick={() => { close(); void newSession(); }}>Sessão</Btn>
            </>}
          </Menu>
          <span className="muted small">Personagem, local, sessão…</span>
        </div>
      </> : <section className="quick-create" aria-label="Criar rapidamente">
        {KIND_ORDER.map((k) => (
          <button key={k} type="button" className="quick-btn" style={{ '--k': KINDS[k].color } as React.CSSProperties} onClick={() => quick(k)}>
            <KindIcon kind={k} size={18} /><span>{KINDS[k].label}</span><Plus size={14} className="quick-plus" />
          </button>
        ))}
        <button type="button" className="quick-btn" style={{ '--k': '#cfc6b6' } as React.CSSProperties} onClick={newSession}>
          <CalendarDays size={18} /><span>Sessão</span><Plus size={14} className="quick-plus" />
        </button>
      </section>}

      <div className="overview-grid">
        <section className="panel span-2">
          <h2><Clock size={16} /> Atividade recente</h2>
          {recent.length ? (
            <ul className="activity">
              {recent.map((e) => (
                <li key={e.id}>
                  <button type="button" className="link-row" onClick={() => openEntity(e.id)}>
                    <Avatar e={e} size={28} />
                    <span className="grow"><strong>{e.name}</strong> <span className="muted small">· {KINDS[e.kind].label}{e.category ? ` · ${e.category}` : ''}</span></span>
                    <span className="muted small">{relTime(e.updatedAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="muted">Nada criado ainda. Use {narrow ? 'o botão Criar' : 'os atalhos acima'}: cada elemento abre na hora para edição.</p>}
        </section>

        {(!narrow || later.length > 0) && <section className="panel">
          <h2><CalendarDays size={16} /> {narrow ? 'Depois dela' : 'Próximas sessões'}</h2>
          {upcoming.length ? (
            <ul className="link-list">
              {later.map((s) => (
                <li key={s.id}>
                  <a className="link-row" href={href(campaign.id, 'sessoes', s.id)}>
                    <span className="session-num">{s.number}</span>
                    <span className="grow">{s.title}<br /><span className="muted small">{s.date && s.date < today ? 'atrasada · ' : ''}{showDay(s.date, { weekday: 'short', day: '2-digit', month: 'short' })}</span></span>
                    <span className="muted small">{s.items.filter((i) => i.status === 'planned').length} pendentes</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : <p className="muted small">Nenhuma sessão planejada. <a href={href(campaign.id, 'sessoes')}>Planejar</a></p>}
        </section>}

        <section className="panel">
          <h2><NotebookPen size={16} /> Últimas anotações</h2>
          {notes.length ? (
            <ul className="note-previews">
              {notes.map((n) => (
                <li key={n.id}><button type="button" className="note-preview" onClick={() => openEntity(n.id)}>
                  <strong>{n.name}</strong><span className="muted small clamp2">{n.summary || n.content || 'Sem conteúdo'}</span>
                </button></li>
              ))}
            </ul>
          ) : <p className="muted small">Nenhuma anotação.</p>}
        </section>

        <section className="panel">
          <h2><Users size={16} /> Personagens modificados</h2>
          {chars.length ? (
            <ul className="avatar-list">
              {chars.map((c) => (
                <li key={c.id}><button type="button" className="avatar-item" onClick={() => openEntity(c.id)} title={c.name}>
                  <Avatar e={c} size={44} /><span className="small truncate">{c.name}</span>
                </button></li>
              ))}
            </ul>
          ) : <p className="muted small">Nenhum personagem.</p>}
        </section>

        <section className="panel">
          <h2><Star size={16} /> Favoritos</h2>
          {favorites.length ? (
            <ul className="chip-list">
              {favorites.map((f) => (
                <li key={f.id}><button type="button" className="chip chip-btn" style={{ '--k': KINDS[f.kind].color } as React.CSSProperties} onClick={() => openEntity(f.id)}>
                  <KindIcon kind={f.kind} size={12} />{f.name}
                </button></li>
              ))}
            </ul>
          ) : <p className="muted small">Favorite uma ficha (a estrela{narrow && ', nos três pontos dela'}) para fixá-la aqui.</p>}
        </section>

        <SecretsPanel />

        <section className="panel stats">
          {KIND_ORDER.map((k) => (
            <a key={k} href={href(campaign.id, KINDS[k].section)} className="stat" style={{ '--k': KINDS[k].color } as React.CSSProperties}>
              <span className="stat-n">{entities.filter((e) => e.kind === k).length}</span>
              <span className="stat-l">{KINDS[k].plural}</span>
            </a>
          ))}
        </section>
      </div>
    </div>
  );
}

/** O que o mestre mais procura ao abrir a campanha no celular: a próxima sessão, a um toque de jogar. */
function NextSession({ s, today, plan }: { s?: Session; today: string; plan: () => void }) {
  const { campaign } = useCampaign();
  if (!s) {
    return (
      <section className="panel next-session">
        <h2><CalendarDays size={16} /> Próxima sessão</h2>
        <p className="muted small">Nenhuma planejada. A sessão guarda o roteiro, quem aparece e o registro do jogo.</p>
        <Btn icon={<Plus size={16} />} onClick={plan}>Planejar sessão</Btn>
      </section>
    );
  }
  const left = s.items.filter((i) => i.status === 'planned').length;
  return (
    <section className="panel next-session">
      <h2><CalendarDays size={16} /> Próxima sessão</h2>
      <a className="next-title" href={href(campaign.id, 'sessoes', s.id)} title="Abrir para ver ou mudar o planejamento">
        <span className="session-num lg">{s.number}</span>
        <span className="grow"><strong>{s.title || `Sessão ${s.number}`}</strong>
          <span className="muted small block">{s.date && s.date < today ? 'atrasada · ' : ''}{showDay(s.date, { weekday: 'short', day: '2-digit', month: 'short' })}{left ? ` · ${left} no roteiro` : ''}</span></span>
      </a>
      <Btn variant="primary" icon={<Swords size={16} />} title="Abre o Modo mesa com esta sessão" onClick={() => go(campaign.id, 'mesa', null, { s: s.id })}>Jogar</Btn>
    </section>
  );
}
