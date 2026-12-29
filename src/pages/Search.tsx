import { useDeferredValue, useMemo, useState } from 'react';
import { Search as SearchIcon, Star, CalendarDays, Hash } from 'lucide-react';
import { isTouch } from '../lib/device';
import { useCampaign } from '../lib/campaign';
import { useRoute, go, href } from '../lib/router';
import { useUI } from '../lib/store';
import { KINDS, KIND_ORDER } from '../lib/kinds';
import { searchAll } from '../lib/search';
import { Avatar, KindChip } from '../components/ui';

export function SearchPage() {
  const d = useCampaign();
  const { query } = useRoute();
  const q = query.get('q') ?? '';
  const openEntity = useUI((s) => s.openEntity);
  const [types, setTypes] = useState<string[]>([]);
  const [favOnly, setFavOnly] = useState(false);

  const dq = useDeferredValue(q);
  const hits = useMemo(() => searchAll(dq, d.entities, d.sessions), [dq, d.entities, d.sessions]);
  const shown = hits.filter((h) => {
    const t = h.type === 'session' ? 'session' : h.entity!.kind;
    if (types.length && !types.includes(t)) return false;
    if (favOnly && !(h.entity?.favorite)) return false;
    return true;
  });
  const tagCounts = useMemo(() => {
    const m = new Map<string, number>();
    d.entities.forEach((e) => e.tags.forEach((t) => m.set(t, (m.get(t) ?? 0) + 1)));
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [d.entities]);
  const toggle = (t: string) => setTypes((ts) => (ts.includes(t) ? ts.filter((x) => x !== t) : [...ts, t]));
  const countOf = (t: string) => hits.filter((h) => (h.type === 'session' ? 'session' : h.entity!.kind) === t).length;

  return (
    <div className="page search-page">
      <header className="page-head">
        <div><p className="eyebrow">Busca global</p><h1>{q ? <>Resultados para “{q}”</> : 'Buscar na campanha'}</h1></div>
      </header>
      {!q && <p className="muted">{isTouch() ? 'Digite na busca do alto da tela.' : <>Digite na barra superior (<kbd>Ctrl K</kbd>).</>} Busca em nomes, descrições, campos, textos de notas, segredos e sessões. Use <code>#etiqueta</code> para buscar só etiquetas.</p>}

      {q && (
        <div className="filter-chips" role="group" aria-label="Filtrar por tipo">
          {KIND_ORDER.filter((k) => countOf(k) || types.includes(k)).map((k) => (
            <button key={k} type="button" className="chip chip-btn" aria-pressed={types.includes(k)} style={{ '--k': KINDS[k].color } as React.CSSProperties} onClick={() => toggle(k)}>
              {KINDS[k].plural} <span className="count">{countOf(k)}</span>
            </button>
          ))}
          {(countOf('session') > 0 || types.includes('session')) && (
            <button type="button" className="chip chip-btn" aria-pressed={types.includes('session')} style={{ '--k': '#cfc6b6' } as React.CSSProperties} onClick={() => toggle('session')}>
              Sessões <span className="count">{countOf('session')}</span>
            </button>
          )}
          <button type="button" className="chip chip-btn" aria-pressed={favOnly} style={{ '--k': '#e0c060' } as React.CSSProperties} onClick={() => setFavOnly(!favOnly)}>
            <Star size={12} /> Favoritos
          </button>
        </div>
      )}

      {q && (shown.length ? (
        <ul className="results">
          {shown.map((h) => h.entity ? (
            <li key={h.entity.id}>
              <button type="button" className="result" onClick={() => openEntity(h.entity!.id, true)}>
                <Avatar e={h.entity} size={36} />
                <span className="grow">
                  <span className="row gap-sm"><strong>{h.entity.name}</strong><KindChip kind={h.entity.kind} text={h.entity.category || KINDS[h.entity.kind].label} />{h.entity.favorite && <Star size={12} className="fav-mark" fill="currentColor" />}</span>
                  {h.matchedTag && <span className="tag sm">#{h.matchedTag}</span>}
                  {h.snippet && <span className="muted small block">{h.snippet}</span>}
                  {h.secret && <span className="muted small block">Encontrado em um segredo do mestre. Abra a ficha para ler.</span>}
                </span>
              </button>
            </li>
          ) : (
            <li key={h.session!.id}>
              <a className="result" href={href(d.campaign.id, 'sessoes', h.session!.id)}>
                <span className="avatar" style={{ width: 36, height: 36 }}><CalendarDays size={16} /></span>
                <span className="grow">
                  <span className="row gap-sm"><strong>Sessão {h.session!.number}: {h.session!.title}</strong><span className="chip">Sessão</span></span>
                  {h.snippet && <span className="muted small block">{h.snippet}</span>}
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : hits.length ? (
        <p className="muted pad">Os filtros escondem {hits.length === 1 ? 'o único resultado' : `os ${hits.length} resultados`}. <button type="button" className="linklike" onClick={() => { setTypes([]); setFavOnly(false); }}>Limpar filtros</button></p>
      ) : <p className="muted pad"><SearchIcon size={16} /> Nada encontrado para “{q}”.</p>)}

      {tagCounts.length > 0 && (
        <section className="block">
          <h4><Hash size={14} /> Etiquetas da campanha</h4>
          <ul className="chip-list">
            {tagCounts.map(([t, n]) => (
              <li key={t}><button type="button" className="tag chip-btn" onClick={() => go(d.campaign.id, 'busca', null, { q: `#${t}` })}>#{t} <span className="count">{n}</span></button></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
