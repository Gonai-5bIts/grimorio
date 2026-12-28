import { CalendarDays, Eye, KeyRound, Lock, Quote } from 'lucide-react';
import type { Entity } from '../db/types';
import { pickSession, useCampaign, useResolve, type Connection } from '../lib/campaign';
import { KINDS } from '../lib/kinds';
import { secretsOf } from '../lib/links';
import { Markdown } from '../lib/markdown';
import { openSession } from '../lib/open-session';
import { useRoute } from '../lib/router';
import { useUI } from '../lib/store';
import { OnMaps } from './OnMaps';
import { setSecret, Veil } from './Secrets';
import { Avatar, Btn } from './ui';

/** A ficha para consultar durante o jogo: só o que está preenchido, com os segredos (cobertos) no topo. */
export function SheetReader({ e, conns }: { e: Entity; conns: Connection[] }) {
  const d = useCampaign();
  const route = useRoute();
  const resolve = useResolve();
  const { openEntity, toast } = useUI();
  const def = KINDS[e.kind];
  const playing = route.section === 'mesa' ? pickSession(d.sessions, route.query.get('s')) : undefined;
  const rich = (t: string) => <Markdown text={t} resolve={resolve} open={(x) => openEntity(x.id)} />;

  const secrets = secretsOf(e).filter((x) => x.text.trim());
  const hidden = secrets.filter((x) => !x.revealed);
  const known = secrets.filter((x) => x.revealed);
  const secretFields = e.customFields.filter((f) => f.secret && f.value.trim());
  const filled = def.fields.filter((f) => (f.ref ? d.byId.has(e.fields[f.key]) : e.fields[f.key]?.trim()));
  const short = filled.filter((f) => !f.multiline);
  const long = filled.filter((f) => f.multiline);
  const custom = e.customFields.filter((f) => !f.secret && f.value.trim());
  const hasSecret = !!e.secret.trim() || hidden.length > 0 || secretFields.length > 0;
  const cited = d.mentions.get(e.id)?.entities ?? [];
  const sessions = d.sessions.filter((s) => s.linkedIds.includes(e.id));
  const blank = !e.summary.trim() && !e.content.trim() && !filled.length && !custom.length && !secrets.length && !hasSecret && !conns.length;

  const reveal = async (id: string) => {
    await setSecret(e, id, { revealed: true, revealedIn: playing?.id ?? null });
    toast(playing ? 'Segredo revelado nesta sessão.' : 'Segredo marcado como revelado.', 'ok', { label: 'Desfazer', run: () => void setSecret(e, id, { revealed: false, revealedIn: null }) });
  };

  return (
    <div className="reader">
      <div className="sheet-head">
        <Avatar e={e} size={64} />
        <div className="grow">
          <h2>{e.name}</h2>
          <p className="reader-cat">{e.category || def.label}</p>
          {e.tags.length > 0 && <p className="chip-list">{e.tags.map((t) => <span key={t} className="tag sm">#{t}</span>)}</p>}
        </div>
      </div>

      {e.summary.trim() && <div className="reader-summary">{rich(e.summary)}</div>}

      {hasSecret && (
        <section className="block secret">
          <h4><Lock size={14} /> Só o mestre sabe</h4>
          {e.secret.trim() && <Veil text={e.secret} label="Observações" />}
          {secretFields.map((f) => <Veil key={f.id} text={`**${f.label}:** ${f.value}`} label={f.label} />)}
          {hidden.map((x, i) => (
            <div key={x.id} className="row gap-sm reader-secret">
              <div className="grow"><Veil text={x.text} label={hidden.length > 1 ? `Segredo ${i + 1}` : 'Segredo a descobrir'} /></div>
              <Btn size="sm" icon={<Eye size={14} />} onClick={() => reveal(x.id)}>Revelar</Btn>
            </div>
          ))}
        </section>
      )}
      {known.length > 0 && (
        <section className="block">
          <h4><KeyRound size={14} /> Os jogadores já sabem</h4>
          {known.map((x) => <div key={x.id}>{rich(x.text)}</div>)}
        </section>
      )}

      {(short.length > 0 || custom.length > 0) && (
        <dl className="reader-facts">
          {short.map((f) => {
            const other = f.ref ? d.byId.get(e.fields[f.key]) : undefined;
            return <div key={f.key}><dt>{f.label}</dt><dd>{other ? <button type="button" className="linklike" onClick={() => openEntity(other.id)}>{other.name}</button> : e.fields[f.key]}</dd></div>;
          })}
          {custom.map((f) => <div key={f.id}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}
        </dl>
      )}
      {long.map((f) => <section key={f.key} className="block"><h4>{f.label}</h4>{rich(e.fields[f.key])}</section>)}
      {e.content.trim() && <div className="md-box">{rich(e.content)}</div>}

      {conns.length > 0 && (
        <section className="block">
          <h4>Conexões <span className="count">{conns.length}</span></h4>
          <ul className="link-list">
            {conns.map((c) => (
              <li key={c.key}><button type="button" className="link-row" onClick={() => openEntity(c.other.id)}>
                <span className="conn-label" style={{ '--c': c.color } as React.CSSProperties}>{c.outgoing ? c.label : `← ${c.label}`}</span>
                <Avatar e={c.other} size={22} /><span className="grow">{c.other.name}</span>
              </button></li>
            ))}
          </ul>
        </section>
      )}
      <OnMaps e={e} quiet />
      {cited.length > 0 && (
        <section className="block">
          <h4><Quote size={14} /> Citado em</h4>
          <ul className="link-list">{cited.map((o) => (
            <li key={o.id}><button type="button" className="link-row" onClick={() => openEntity(o.id)}><Avatar e={o} size={22} /><span className="grow">{o.name}</span></button></li>
          ))}</ul>
        </section>
      )}
      {sessions.length > 0 && (
        <section className="block">
          <h4><CalendarDays size={14} /> Sessões</h4>
          <ul className="link-list">{sessions.map((s) => (
            <li key={s.id}><button type="button" className="link-row" onClick={() => openSession(e.campaignId, s.id)}><span className="session-num">{s.number}</span><span className="grow">{s.title}</span></button></li>
          ))}</ul>
        </section>
      )}
      {blank && <p className="muted">Esta ficha ainda está vazia. Toque em Editar para preencher.</p>}
    </div>
  );
}
