import { CalendarDays, Plus, Star, Clock, NotebookPen, Users } from 'lucide-react';
import { localDay } from '../lib/format';
import { useCampaign } from '../lib/campaign';
import { KINDS, KIND_ORDER } from '../lib/kinds';
import { useUI } from '../lib/store';
import { save } from '../lib/save';
import { createEntity, createSession } from '../db/repo';
import { go, href } from '../lib/router';
import { Avatar, KindIcon, relTime } from '../components/ui';
import type { EntityKind } from '../db/types';
import { SecretsPanel } from '../components/Secrets';

export function Overview() {
  const { campaign, entities, sessions } = useCampaign();
  const openEntity = useUI((s) => s.openEntity);

  const quick = async (kind: EntityKind) => {
    const e = await save(() => createEntity(campaign.id, kind));
    if (e) openEntity(e.id);
  };
  const recent = [...entities].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8);
  const notes = entities.filter((e) => e.kind === 'note').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4);
  const chars = entities.filter((e) => e.kind === 'character').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6);
  const today = localDay();
  const upcoming = sessions.filter((s) => s.status === 'planned').sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);
  const favorites = entities.filter((e) => e.favorite).slice(0, 8);

  return (
    <div className="page overview">
      <header className="page-head">
        <div>
          <p className="eyebrow">{campaign.system || 'Campanha'}</p>
          <h1>{campaign.name}</h1>
          {campaign.description && <p className="lede">{campaign.description}</p>}
        </div>
      </header>

      <section className="quick-create" aria-label="Criar rapidamente">
        {KIND_ORDER.map((k) => (
          <button key={k} type="button" className="quick-btn" style={{ '--k': KINDS[k].color } as React.CSSProperties} onClick={() => quick(k)}>
            <KindIcon kind={k} size={18} /><span>{KINDS[k].label}</span><Plus size={14} className="quick-plus" />
          </button>
        ))}
        <button type="button" className="quick-btn" style={{ '--k': '#cfc6b6' } as React.CSSProperties}
          onClick={async () => { const s = await save(() => createSession(campaign.id)); if (s) go(campaign.id, 'sessoes', s.id); }}>
          <CalendarDays size={18} /><span>Sessão</span><Plus size={14} className="quick-plus" />
        </button>
      </section>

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
          ) : <p className="muted">Nada criado ainda. Use os atalhos acima: cada elemento abre na hora para edição.</p>}
        </section>

        <section className="panel">
          <h2><CalendarDays size={16} /> Próximas sessões</h2>
          {upcoming.length ? (
            <ul className="link-list">
              {upcoming.map((s) => (
                <li key={s.id}>
                  <a className="link-row" href={href(campaign.id, 'sessoes', s.id)}>
                    <span className="session-num">{s.number}</span>
                    <span className="grow">{s.title}<br /><span className="muted small">{s.date < today ? 'atrasada · ' : ''}{new Date(`${s.date}T12:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' })}</span></span>
                    <span className="muted small">{s.items.filter((i) => i.status === 'planned').length} pendentes</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : <p className="muted small">Nenhuma sessão planejada. <a href={href(campaign.id, 'sessoes')}>Planejar</a></p>}
        </section>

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
          ) : <p className="muted small">Marque elementos com a estrela para fixá-los aqui.</p>}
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
