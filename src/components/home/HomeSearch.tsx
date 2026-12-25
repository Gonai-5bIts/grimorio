import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { BookOpen, Search } from 'lucide-react';
import { db } from '../../db/db';
import type { EntityKind, Id } from '../../db/types';
import { hasKeyboard } from '../../lib/device';
import type { Glance } from '../../lib/home';
import { KINDS } from '../../lib/kinds';
import { openCampaign, type From } from '../../lib/open-campaign';
import { norm } from '../../lib/search';
import { useUI } from '../../lib/store';
import { KindIcon } from '../ui';

interface Hit { key: string; name: string; where: string; short: string; kind?: EntityKind; go: (from: From) => void }
interface Name { id: Id; campaignId: Id; name: string; kind: EntityKind; n: string }

function search(q: string, names: Name[], glances: Glance[]): Hit[] {
  const n = norm(q.trim()); if (!n) return [];
  const by = new Map(glances.map((g) => [g.campaign.id, g.campaign.name]));
  const rank = (s: string) => (s.startsWith(n) ? 0 : s.includes(` ${n}`) ? 1 : 2);
  const camps = glances.filter((g) => norm(g.campaign.name).includes(n)).slice(0, 4)
    .map((g): Hit => ({ key: g.campaign.id, name: g.campaign.name, where: 'Campanha', short: 'Campanha', go: (from) => openCampaign(from, g.campaign.id, 'visao') }));
  const ents = names.filter((e) => by.has(e.campaignId) && KINDS[e.kind] && e.n.includes(n)).sort((a, b) => rank(a.n) - rank(b.n) || a.n.length - b.n.length).slice(0, 8 - Math.min(camps.length, 3))
    .map((e): Hit => ({ key: e.id, name: e.name, where: `${KINDS[e.kind].label} em ${by.get(e.campaignId)}`, short: by.get(e.campaignId)!, kind: e.kind, go: (from) => openCampaign(from, e.campaignId, KINDS[e.kind].section, null, { abrir: e.id }) }));
  return [...camps, ...ents];
}

/** Procura campanhas e elementos de todas elas pelo nome. */
export function HomeSearch({ glances }: { glances: Glance[] }) {
  const [q, setQ] = useState(''); const [open, setOpen] = useState(false); const [active, setActive] = useState(0);
  const [names, setNames] = useState<Name[]>([]);
  const input = useRef<HTMLInputElement>(null); const id = useId();
  const dq = useDeferredValue(q);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k') return;
      e.preventDefault();
      const ui = useUI.getState(); if (ui.confirmReq || ui.importReport || document.querySelector('.modal-scrim')) return;
      input.current?.focus(); input.current?.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const hits = useMemo(() => search(dq, names, glances), [dq, names, glances]);
  const loading = useRef<Promise<Name[]>>(Promise.resolve([]));
  const load = () => {
    setOpen(true);
    loading.current = db.entities.toArray().then((all) => all.map(({ id: i, campaignId, name, kind }) => ({ id: i, campaignId, name, kind, n: norm(name) })));
    loading.current.then(setNames, console.error);
  };
  const cur = Math.min(active, Math.max(0, hits.length - 1));
  const shown = open && !!q.trim();
  useEffect(() => { if (shown) document.getElementById(`${id}-${cur}`)?.scrollIntoView({ block: 'nearest' }); }, [id, cur, shown]);
  /** Enter logo depois de colar: a lista na tela ainda é a do texto anterior, então procura de novo com o atual. */
  const submit = async () => {
    if (dq === q && hits.length) { hits[cur].go(document.getElementById(`${id}-${cur}`) ?? input.current); return; }
    search(q, await loading.current.catch(() => []), glances)[0]?.go(input.current);
  };

  return (
    <div className="home-search" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <form className="global-search" role="search" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Search size={15} aria-hidden />
        <input ref={input} value={q} placeholder="Buscar em tudo…" aria-label="Buscar campanhas e elementos de todas elas" title="Procura pelo nome em todas as campanhas"
          role="combobox" aria-expanded={shown} aria-controls={`${id}-l`} aria-autocomplete="list" aria-activedescendant={shown && hits.length ? `${id}-${cur}` : undefined}
          onFocus={load} onChange={(e) => { setQ(e.target.value); setActive(0); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { if (q) setQ(''); else input.current?.blur(); }
            if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && hits.length) { e.preventDefault(); setActive((cur + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length); }
          }} />
        {hasKeyboard() && <kbd>Ctrl K</kbd>}
      </form>
      {shown && (
        <div className="home-hits" id={`${id}-l`} role="listbox" aria-label="Resultados">
          {hits.map((h, i) => (
            <div key={h.key} id={`${id}-${i}`} role="option" aria-selected={i === cur} className="home-hit" title={`${h.name} (${h.where})`} aria-label={`${h.name}, ${h.where}`} style={h.kind && { '--k': KINDS[h.kind].color } as React.CSSProperties}
              onPointerDown={(e) => e.preventDefault()} onPointerMove={() => setActive(i)} onClick={(e) => h.go(e.currentTarget)}>
              {h.kind ? <KindIcon kind={h.kind} /> : <BookOpen size={16} />}
              <span className="home-hit-name truncate">{h.name}</span><span className="muted small truncate">{h.short}</span>
            </div>
          ))}
          {!hits.length && dq === q && <p className="muted small pad">Nada com esse nome. Para procurar dentro dos textos, abra a campanha e use a busca dela.</p>}
        </div>
      )}
    </div>
  );
}
