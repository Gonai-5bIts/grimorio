import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  LayoutDashboard, Network, CalendarDays, Settings, Search, BookOpen, Menu, Check, Loader2, AlertTriangle, ChevronsUpDown,
} from 'lucide-react';
import { useCampaign } from '../lib/campaign';
import { KINDS, KIND_ORDER } from '../lib/kinds';
import { href, go, useRoute } from '../lib/router';
import { useUI } from '../lib/store';

export function Shell({ children }: { children: ReactNode }) {
  const { campaign, entities, sessions } = useCampaign();
  const route = useRoute();
  const { sidebarOpen, setSidebarOpen } = useUI();
  const counts = Object.fromEntries(KIND_ORDER.map((k) => [k, entities.filter((e) => e.kind === k).length]));
  useEffect(() => { setSidebarOpen(false); }, [route.section, route.sub, setSidebarOpen]);

  const item = (section: string, icon: ReactNode, label: string, count?: number) => (
    <a key={section} href={href(campaign.id, section)} className={`nav-item ${route.section === section ? 'active' : ''}`}
      aria-current={route.section === section ? 'page' : undefined}>
      {icon}<span className="grow">{label}</span>{count !== undefined && count > 0 && <span className="nav-count">{count}</span>}
    </a>
  );

  return (
    <div className={`shell ${route.section === 'mapa' ? 'is-map' : ''}`}>
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <a href="#/" className="brand" title="Todas as campanhas">
          <BookOpen size={20} strokeWidth={1.6} />
          <span>Grimório</span>
        </a>
        <a href="#/" className="campaign-switch" title="Trocar de campanha">
          <span className="grow truncate">{campaign.name}</span>
          <ChevronsUpDown size={14} />
        </a>
        <nav className="nav" aria-label="Seções">
          {item('visao', <LayoutDashboard size={17} />, 'Visão geral')}
          {item('mapa', <Network size={17} />, 'Mapa mental')}
          <div className="nav-sep">Biblioteca</div>
          {KIND_ORDER.map((k) => {
            const I = KINDS[k].icon;
            return item(KINDS[k].section, <I size={17} style={{ color: KINDS[k].color }} />, KINDS[k].plural, counts[k]);
          })}
          <div className="nav-sep">Mesa</div>
          {item('sessoes', <CalendarDays size={17} />, 'Sessões', sessions.length)}
          {item('busca', <Search size={17} />, 'Busca')}
          {item('config', <Settings size={17} />, 'Configurações')}
        </nav>
      </aside>
      {sidebarOpen && <div className="sidebar-scrim" onClick={() => setSidebarOpen(false)} />}
      <div className="main">
        <Topbar />
        <main className="content">{children}</main>
      </div>
    </div>
  );
}

function SaveIndicator() {
  const s = useUI((x) => x.saveState);
  if (s === 'idle') return null;
  return (
    <span className={`save-ind save-${s}`} role="status" aria-live="polite">
      {s === 'saving' && <><Loader2 size={13} className="spin" /> Salvando…</>}
      {s === 'saved' && <><Check size={13} /> Salvo</>}
      {s === 'error' && <><AlertTriangle size={13} /> Erro ao salvar</>}
    </span>
  );
}

function Topbar() {
  const { campaign } = useCampaign();
  const route = useRoute();
  const setSidebarOpen = useUI((s) => s.setSidebarOpen);
  const [q, setQ] = useState(route.section === 'busca' ? route.query.get('q') ?? '' : '');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus(); input.current?.select(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { if (route.section !== 'busca') setQ(''); }, [route.section]);
  return (
    <header className="topbar">
      <button type="button" className="btn btn-ghost btn-md btn-icon menu-btn" aria-label="Abrir menu" onClick={() => setSidebarOpen(true)}><Menu size={18} /></button>
      <form className="global-search" role="search" onSubmit={(e) => { e.preventDefault(); go(campaign.id, 'busca', null, { q }); }}>
        <Search size={15} aria-hidden />
        <input ref={input} value={q} placeholder="Buscar na campanha…" aria-label="Busca global"
          onChange={(e) => {
            setQ(e.target.value);
            // busca instantânea: digitar já leva aos resultados
            const url = href(campaign.id, 'busca', null, { q: e.target.value });
            if (route.section === 'busca') location.replace(url); else location.hash = url;
          }} />
        <kbd>Ctrl K</kbd>
      </form>
      <span className="grow" />
      <SaveIndicator />
    </header>
  );
}
