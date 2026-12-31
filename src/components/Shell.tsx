import { useEffect, useRef, useState, type ReactNode } from 'react';
import { setTheme, useLook, type Theme } from '../lib/theme';
import { remember } from '../lib/remember';
import {
  LayoutDashboard, Network, CalendarDays, Settings, Search, BookOpen, Menu, Check, Loader2, AlertTriangle, ChevronsUpDown,
  Undo2, Redo2, GanttChart, Swords, Download, X, Map as MapIcon, Moon, Sun,
} from 'lucide-react';
import { redo, undo, useHistory } from '../lib/history';
import { downloadCampaign, lastExported, slug } from '../db/io';
import { useCampaign } from '../lib/campaign';
import { KINDS, KIND_ORDER } from '../lib/kinds';
import { href, go, swap, useRoute } from '../lib/router';
import { iosBrowser, isNarrow } from '../lib/device';
import { sampleId } from '../lib/sample-campaign';
import { canSend } from '../lib/send';
import { useBackLayer, useScrollMemory } from '../lib/layers';
import { useUI } from '../lib/store';
import { save, settled } from '../lib/save';
import { canUseFolder, useFolder } from '../lib/folder';
import { FolderBar } from './FolderCopy';
import { ProgressBtn, useSlide } from './motion';
import { SendBtn } from './SendBtn';

export function Shell({ children }: { children: ReactNode }) {
  const { campaign, entities, sessions } = useCampaign();
  const route = useRoute();
  const { sidebarOpen, setSidebarOpen } = useUI();
  const counts = Object.fromEntries(KIND_ORDER.map((k) => [k, entities.filter((e) => e.kind === k).length]));
  useEffect(() => { setSidebarOpen(false); }, [route.section, route.sub, setSidebarOpen]);
  const nav = useSlide<HTMLElement>('.nav-item.active');
  const content = useRef<HTMLElement>(null); const side = useRef<HTMLElement>(null);
  useScrollMemory(content, route);
  // em tela estreita a lateral é um menu que cobre a tela
  useBackLayer(sidebarOpen, () => setSidebarOpen(false));
  useEffect(() => {
    if (!sidebarOpen) return;
    const prev = document.activeElement as HTMLElement | null;
    (side.current?.querySelector<HTMLElement>('.nav-item.active') ?? side.current?.querySelector('a'))?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setSidebarOpen(false); } };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); if (prev && document.contains(prev) && side.current?.contains(document.activeElement)) prev.focus(); };
  }, [sidebarOpen, setSidebarOpen]);
  useEffect(() => { // girou ou alargou a tela: a lateral volta a ser uma coluna fixa
    const wide = matchMedia('(min-width: 901px)'); const f = () => { if (wide.matches) setSidebarOpen(false); };
    wide.addEventListener('change', f); return () => wide.removeEventListener('change', f);
  }, [setSidebarOpen]);
  // dentro de um mapa e no mapa mental as ferramentas já ocupam a base da tela
  const tabs = route.section !== 'mapa' && !(route.section === 'mapas' && route.sub);

  const item = (section: string, icon: ReactNode, label: string, count?: number) => (
    <a key={section} href={href(campaign.id, section)} className={`nav-item ${route.section === section ? 'active' : ''}`}
      aria-current={route.section === section ? 'page' : undefined}>
      {icon}<span className="grow">{label}</span>{count !== undefined && count > 0 && <span className="nav-count">{count}</span>}
    </a>
  );

  return (
    <div className={`shell ${route.section === 'mapa' ? 'is-map' : ''} ${tabs ? 'has-tabs' : ''}`}>
      <aside ref={side} className={`sidebar ${sidebarOpen ? 'open' : ''}`} onClick={(e) => { if (isNarrow() && (e.target as Element).closest('a')) setSidebarOpen(false); }}>
        <a href="#/" className="brand" title="Todas as campanhas">
          <BookOpen size={20} strokeWidth={1.6} />
          <span>Grimório</span>
        </a>
        <a href="#/" className="campaign-switch" title="Trocar de campanha">
          <span className="grow truncate">{campaign.name}</span>
          <ChevronsUpDown size={14} />
        </a>
        <nav ref={nav} className="nav" aria-label="Seções">
          {item('visao', <LayoutDashboard size={17} />, 'Visão geral')}
          {item('mapa', <Network size={17} />, 'Mapa mental')}
          {item('mapas', <MapIcon size={17} />, 'Mapas')}
          {item('linha-do-tempo', <GanttChart size={17} />, 'Linha do tempo')}
          <div className="nav-sep">Biblioteca</div>
          {KIND_ORDER.map((k) => {
            const I = KINDS[k].icon;
            return item(KINDS[k].section, <I size={17} style={{ color: KINDS[k].color }} />, KINDS[k].plural, counts[k]);
          })}
          <div className="nav-sep">Mesa</div>
          {item('mesa', <Swords size={17} />, 'Modo mesa')}
          {item('sessoes', <CalendarDays size={17} />, 'Sessões', sessions.length)}
          {item('busca', <Search size={17} />, 'Busca')}
          {item('config', <Settings size={17} />, 'Configurações')}
        </nav>
        <div className="side-foot"><ThemeToggle named /></div>
      </aside>
      {sidebarOpen && <div className="sidebar-scrim" onClick={() => setSidebarOpen(false)} />}
      <div className="main">
        <Topbar />
        <FolderBar />
        <ExportReminder busy={!tabs || route.section === 'mesa'} />
        <main ref={content} className="content">{children}</main>
        {tabs && <TabBar />}
      </div>
    </div>
  );
}

/** Telas estreitas: as seções mais usadas ao alcance do polegar. O resto está no Menu. */
function TabBar() {
  const { campaign } = useCampaign();
  const { section } = useRoute();
  const { sidebarOpen, setSidebarOpen } = useUI();
  const bar = useSlide<HTMLElement>('.active');
  const tabs: [string, ReactNode, string][] = [
    ['visao', <LayoutDashboard size={20} />, 'Visão geral'], ['mesa', <Swords size={20} />, 'Mesa'],
    ['sessoes', <CalendarDays size={20} />, 'Sessões'], ['mapas', <MapIcon size={20} />, 'Mapas'],
  ];
  const other = !tabs.some(([s]) => s === section);
  return (
    <nav ref={bar} className="tabbar" aria-label="Atalhos">
      {tabs.map(([s, icon, label]) => (
        <a key={s} href={href(campaign.id, s)} className={section === s ? 'active' : ''} aria-current={section === s ? 'page' : undefined}>{icon}<span>{label}</span></a>
      ))}
      <button type="button" className={other ? 'active' : ''} aria-expanded={sidebarOpen} title="Todas as seções da campanha" onClick={() => setSidebarOpen(true)}><Menu size={20} /><span>Menu</span></button>
    </nav>
  );
}

export function ThemeToggle({ named }: { named?: boolean }) {
  const t = useLook((s) => s.theme);
  const next: Theme = t === 'dark' ? 'light' : 'dark';
  return (
    <button type="button" className={`btn btn-ghost btn-sm ${named ? '' : 'btn-icon theme-top'}`} onClick={() => setTheme(next)}
      aria-label={next === 'dark' ? 'Usar tema escuro' : 'Usar tema claro'} title={next === 'dark' ? 'Tema escuro' : 'Tema claro (caderno)'}>
      {t === 'dark' ? <Sun size={16} /> : <Moon size={16} />}{named && (next === 'dark' ? 'Usar tema escuro' : 'Usar tema claro')}
    </button>
  );
}

function SaveIndicator() {
  const s = useUI((x) => x.saveState);
  if (s === 'idle') return null;
  return (
    <span className={`save-ind save-${s}`} role="status" aria-live="polite" title={s === 'saving' ? 'Salvando…' : s === 'saved' ? 'Salvo' : 'Erro ao salvar'}>
      {s === 'saving' && <><Loader2 size={13} className="spin" /> <span className="hide-sm">Salvando…</span></>}
      {s === 'saved' && <><Check size={13} /> <span className="hide-sm">Salvo</span></>}
      {s === 'error' && <><AlertTriangle size={13} /> <span className="hide-sm">Erro ao salvar</span></>}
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
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const ui = useUI.getState();
        if (ui.confirmReq || ui.importReport || ui.importAsk) return;
        ui.closeDrawer(); // a busca fica atrás do véu da ficha
        setTimeout(() => { input.current?.focus(); input.current?.select(); }, 0);
      }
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
            if (route.section === 'busca') swap(url); else location.hash = url;
          }} />
        <kbd>Ctrl K</kbd>
      </form>
      <span className="grow" />
      <SaveIndicator />
      <UndoRedo />
    </header>
  );
}

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

function UndoRedo() {
  const { campaign } = useCampaign();
  const toast = useUI((s) => s.toast);
  const h = useHistory(campaign.id);
  const run = async (which: 'undo' | 'redo') => {
    await settled(); // o que ainda estava sendo digitado entra antes, senão voltaria sozinho depois
    const label = await save(() => (which === 'undo' ? undo : redo)(campaign.id));
    useUI.getState().markRestored();
    if (label) toast(`${which === 'undo' ? 'Desfeito' : 'Refeito'}: ${label}.`, 'info');
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || typing(e.target)) return; // nos campos, vale o desfazer do próprio texto
      const ui = useUI.getState(); if (ui.confirmReq || ui.importReport || ui.importAsk) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); run('undo'); }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); run('redo'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <span className="undo-redo">
      <button type="button" className="btn btn-ghost btn-sm btn-icon" disabled={!h.canUndo} onClick={() => run('undo')}
        aria-label="Desfazer" title={h.canUndo ? `Desfazer ${h.nextUndo} (Ctrl+Z)` : 'Nada para desfazer'}><Undo2 size={16} /></button>
      <button type="button" className="btn btn-ghost btn-sm btn-icon redo" disabled={!h.canRedo} onClick={() => run('redo')}
        aria-label="Refazer" title={h.canRedo ? `Refazer ${h.nextRedo} (Ctrl+Y)` : 'Nada para refazer'}><Redo2 size={16} /></button>
      <ThemeToggle />
    </span>
  );
}

const DAY = 86_400_000;
/** Os dados só existem neste navegador: lembra de exportar quando houve mudanças
 *  e a última cópia é antiga (7 dias; 3 se nunca exportou). No navegador do iPhone, que apaga sozinho, vem antes.
 *  Na tela estreita é uma linha só, e some onde a tela é toda da mesa ou do mapa (`busy`). */
function ExportReminder({ busy }: { busy: boolean }) {
  const { campaign, entities, sessions } = useCampaign();
  const snoozeKey = `grimorio:lembrete:${campaign.id}`;
  const [snooze, setSnooze] = useState(() => Number(localStorage.getItem(snoozeKey)) || 0);
  const [, force] = useState(0);
  useEffect(() => { setSnooze(Number(localStorage.getItem(snoozeKey)) || 0); }, [snoozeKey]);
  const folder = useFolder((s) => s.status); useFolder((s) => s.at); // copiou agora: refaz a conta
  const exported = lastExported(campaign.id);
  const lastChange = Math.max(campaign.updatedAt, ...entities.map((e) => e.updatedAt), ...sessions.map((s) => s.updatedAt));
  const base = exported || campaign.createdAt;
  // se o navegador não garantiu guardar os dados, o lembrete vem antes
  const fragile = localStorage.getItem('grimorio:persistente') === '0';
  const limit = iosBrowser() ? (exported ? 3 * DAY : DAY / 24) : (exported ? 7 : 3) * (fragile ? 0.5 : 1) * DAY;
  if (iosBrowser() && !exported && campaign.id === sampleId()) return null; // o exemplo pode ser criado de novo
  const due = Date.now() - base > limit && lastChange > exported && lastChange > campaign.createdAt && entities.length > 0 && Date.now() > snooze;
  if (!due) return null;
  const days = Math.floor((Date.now() - base) / DAY);
  return (
    <div className={`export-reminder is-slim ${busy ? 'is-busy' : ''}`} role="status">
      <Download size={16} />
      <span className="grow slim">{exported ? `Sem cópia há ${days} dias.` : 'Ainda sem cópia.'}</span>
      <span className="grow full">
        {exported ? `Última cópia desta campanha foi há ${days} dias.` : 'Esta campanha ainda não tem cópia fora do navegador.'}
        {' '}Se os dados do site forem limpos, ela se perde.
      </span>
      {canSend() ? <SendBtn c={campaign} variant="primary" size="sm" onDone={() => force((n) => n + 1)}>Guardar</SendBtn> : <ProgressBtn variant="primary" size="sm" doneLabel="Exportada" run={() => downloadCampaign(campaign.id, `${slug(campaign.name)}.json`)} onDone={() => force((n) => n + 1)}>Exportar agora</ProgressBtn>}
      {folder === 'off' && canUseFolder() && <a className="btn btn-subtle btn-sm" href={href(campaign.id, 'config')}>Copiar sozinho</a>}
      <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Lembrar daqui a 3 dias" title="Lembrar daqui a 3 dias"
        onClick={() => { const t = Date.now() + 3 * DAY; remember(snoozeKey, String(t)); setSnooze(t); }}><X size={15} /></button>
    </div>
  );
}
