import {
  forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode,
} from 'react';
import {
  ZoomIn, ZoomOut, Scan, Maximize, Minimize, MapPinPlus, Ruler, RulerDimensionLine, Tag, Map as MapIcon, X,
  ExternalLink, Pencil, Trash2,
} from 'lucide-react';
import type { CampaignMap, Entity, Id, MapPin } from '../db/types';
import { useCampaign } from '../lib/campaign';
import { KINDS } from '../lib/kinds';
import { useUI } from '../lib/store';
import { Btn, KindIcon } from './ui';
import { HoldBtn } from './motion';
import { parseNumber } from '../lib/format';

export type MapMode = 'view' | 'pin' | 'measure' | 'scale';
export interface MapViewerHandle { focusPin: (id: Id) => void }
type Pt = { x: number; y: number };
type View = { x: number; y: number; k: number };

/** Paleta dos marcadores (a cor do tipo do elemento entra sozinha ao ligar um elemento). */
export const PIN_COLORS = ['#d9a648', '#d9705f', '#6fb38a', '#6f9fd8', '#b48ad0', '#ece4d6'];

/** Nome mostrado do marcador: rótulo próprio, senão o do elemento, senão o do mapa ligado. */
export function pinTitle(p: MapPin, byId: Map<Id, Entity>, maps: CampaignMap[]) {
  return p.label.trim() || (p.entityId && byId.get(p.entityId)?.name) || (p.mapId && maps.find((m) => m.id === p.mapId)?.name) || 'Marcador';
}

export function PinBadge({ p, e, size = 26 }: { p: MapPin; e?: Entity; size?: number }) {
  const ic = Math.round(size * 0.55);
  return (
    <span className="atlas-badge" style={{ '--pc': p.color, width: size, height: size } as React.CSSProperties} aria-hidden>
      {e ? <KindIcon kind={e.kind} size={ic} /> : p.mapId ? <MapIcon size={ic} strokeWidth={1.8} /> : <span className="atlas-dot" />}
    </span>
  );
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const fmtNum = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: n < 10 ? 2 : n < 100 ? 1 : 0 });

const HINTS: Record<Exclude<MapMode, 'view'>, string> = {
  pin: 'Clique no mapa para pôr um marcador. Arraste um marcador para mudá-lo de lugar.',
  measure: 'Clique em dois pontos para medir a distância.',
  scale: 'Clique nas duas pontas de um trecho de tamanho conhecido (ex.: a régua do mapa).',
};

interface Props {
  map: CampaignMap;
  image: string;
  maps: CampaignMap[];
  selected: Id | null;
  onSelect: (id: Id | null) => void;
  fresh: Id | null;
  onAddPin: (x: number, y: number) => void;
  onMovePin: (id: Id, x: number, y: number) => void;
  onOpenPin: (p: MapPin, target: 'entity' | 'map') => void;
  onEditPin: (p: MapPin) => void;
  onDeletePin: (p: MapPin) => void;
  onSaveScale: (s: NonNullable<CampaignMap['scale']>) => Promise<boolean>;
  tools?: ReactNode; // botões extras na barra (trocar/remover imagem)
}

/** Visualizador do mapa: zoom (roda, botões, pinça), arrastar, tela cheia, marcadores e régua. */
export const MapViewer = forwardRef<MapViewerHandle, Props>(function MapViewer(props, ref) {
  const { map, image, maps, selected, onSelect, fresh } = props;
  const { byId } = useCampaign();
  const toast = useUI((s) => s.toast);
  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [nat, setNat] = useState({ w: 0, h: 0 });
  const W = map.imageW || nat.w; const H = map.imageH || nat.h;
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const viewRef = useRef(view);
  const apply = (v: View) => { viewRef.current = v; setView(v); };
  const userMoved = useRef(false);
  const [anim, setAnim] = useState(false);
  const [mode, setModeRaw] = useState<MapMode>('view');
  const [pts, setPts] = useState<Pt[]>([]); // pontos da régua, em px da imagem
  const [hover, setHover] = useState<Pt | null>(null);
  const [labels, setLabels] = useState(() => localStorage.getItem('grimorio:map-labels') !== '0');
  const [fs, setFs] = useState(false);
  const [dragPos, setDragPos] = useState<{ id: Id; x: number; y: number } | null>(null);

  const setMode = (m: MapMode) => { setModeRaw(m); setPts([]); setHover(null); };
  const fitK = size.w && W ? Math.min(size.w / W, size.h / H) * 0.96 : 1;
  const clampK = (k: number) => Math.min(Math.max(k, fitK * 0.5), Math.max(fitK * 24, 4));

  const fit = () => {
    if (!size.w || !W) return;
    userMoved.current = false;
    apply({ k: fitK, x: (size.w - W * fitK) / 2, y: (size.h - H * fitK) / 2 });
  };
  const zoomAt = (factor: number, c: Pt = { x: size.w / 2, y: size.h / 2 }) => {
    const v = viewRef.current;
    const k = clampK(v.k * factor);
    userMoved.current = true;
    apply({ k, x: c.x - ((c.x - v.x) * k) / v.k, y: c.y - ((c.y - v.y) * k) / v.k });
  };
  const glide = () => { setAnim(true); window.setTimeout(() => setAnim(false), 320); };

  // tamanho do palco: reajusta sozinho enquanto o usuário não mexeu no zoom
  useEffect(() => {
    const el = stage.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { userMoved.current = false; }, [image]); // imagem nova: volta a ajustar
  useEffect(() => { if (!userMoved.current) fit(); }, [size.w, size.h, W, H]); // eslint-disable-line react-hooks/exhaustive-deps

  // roda do mouse: precisa de listener nativo (passive: false) para segurar a rolagem da página
  const zoomRef = useRef(zoomAt); zoomRef.current = zoomAt;
  useEffect(() => {
    const el = stage.current; if (!el) return;
    const h = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      zoomRef.current(Math.exp(-dy * 0.0015), { x: e.clientX - r.left, y: e.clientY - r.top });
    };
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, []);

  useEffect(() => {
    const f = () => { setFs(document.fullscreenElement === wrap.current); userMoved.current = false; };
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);
  const toggleFs = () => {
    if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
    const p = wrap.current?.requestFullscreen?.();
    if (!p) toast('Tela cheia não é suportada neste navegador.', 'info');
    else p.catch(() => toast('O navegador recusou a tela cheia.', 'info'));
  };

  // Esc sai do modo atual, depois fecha o balão
  const escRef = useRef(() => {});
  escRef.current = () => {
    if (mode !== 'view') setMode('view');
    else if (selected) onSelect(null);
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const ui = useUI.getState();
      if (e.key !== 'Escape' || ui.confirmReq || ui.drawer.length) return;
      escRef.current();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  useImperativeHandle(ref, () => ({
    focusPin: (id) => {
      const p = map.pins.find((x) => x.id === id); if (!p || !W) return;
      const k = Math.min(Math.max(viewRef.current.k, fitK * 2), clampK(Infinity));
      userMoved.current = true; glide();
      apply({ k, x: size.w / 2 - p.x * W * k, y: size.h / 2 - p.y * H * k });
    },
  }));

  const local = (e: { clientX: number; clientY: number }): Pt => {
    const r = stage.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toNorm = (l: Pt): Pt => { const v = viewRef.current; return { x: (l.x - v.x) / v.k / W, y: (l.y - v.y) / v.k / H }; };

  // ---- palco: arrastar, pinça e cliques dos modos ----
  const ptrs = useRef(new Map<number, Pt>());
  type Gest = { kind: 'pan'; s: Pt; v: View; moved: boolean } | { kind: 'pinch'; d0: number; m0: Pt; v: View };
  const gest = useRef<Gest | null>(null);

  const click = (l: Pt) => {
    const n = toNorm(l);
    const inside = n.x >= 0 && n.x <= 1 && n.y >= 0 && n.y <= 1;
    if (mode === 'view') { onSelect(null); return; }
    if (!inside) return;
    if (mode === 'pin') { props.onAddPin(n.x, n.y); return; }
    const p = { x: n.x * W, y: n.y * H };
    setPts((old) => (old.length >= 2 ? (mode === 'measure' ? [p] : old) : [...old, p]));
  };

  const down = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.atlas-pop, .atlas-pin, .atlas-scale-form, .atlas-hint')) return;
    stage.current!.setPointerCapture(e.pointerId);
    const p = local(e); ptrs.current.set(e.pointerId, p);
    if (ptrs.current.size === 1) gest.current = { kind: 'pan', s: p, v: viewRef.current, moved: false };
    else if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      gest.current = { kind: 'pinch', d0: dist(a, b) || 1, m0: mid(a, b), v: viewRef.current };
    }
  };
  const move = (e: React.PointerEvent) => {
    if (!ptrs.current.has(e.pointerId)) {
      if ((mode === 'measure' || mode === 'scale') && pts.length === 1) { const n = toNorm(local(e)); setHover({ x: n.x * W, y: n.y * H }); }
      return;
    }
    const p = local(e); ptrs.current.set(e.pointerId, p);
    const g = gest.current; if (!g) return;
    if (g.kind === 'pan') {
      if (!g.moved && dist(p, g.s) < 5) return;
      g.moved = true; userMoved.current = true;
      apply({ ...g.v, x: g.v.x + p.x - g.s.x, y: g.v.y + p.y - g.s.y });
    } else {
      const [a, b] = [...ptrs.current.values()];
      const k = clampK((g.v.k * dist(a, b)) / g.d0); const m = mid(a, b);
      const ix = (g.m0.x - g.v.x) / g.v.k; const iy = (g.m0.y - g.v.y) / g.v.k;
      userMoved.current = true;
      apply({ k, x: m.x - ix * k, y: m.y - iy * k });
    }
  };
  const up = (e: React.PointerEvent, cancel = false) => {
    if (!ptrs.current.delete(e.pointerId)) return;
    const g = gest.current;
    if (!cancel && g?.kind === 'pan' && !g.moved && ptrs.current.size === 0) click(local(e));
    if (ptrs.current.size === 1) { const [p] = [...ptrs.current.values()]; gest.current = { kind: 'pan', s: p, v: viewRef.current, moved: true }; }
    else if (!ptrs.current.size) gest.current = null;
  };

  // ---- marcadores: clicar abre o balão; no modo de edição, arrastar move ----
  const drag = useRef<{ id: Id; s: Pt; moved: boolean; last: Pt | null } | null>(null);
  const pinDown = (e: React.PointerEvent, p: MapPin) => {
    e.stopPropagation();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: p.id, s: { x: e.clientX, y: e.clientY }, moved: false, last: null };
  };
  const pinMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d || mode !== 'pin') return;
    if (!d.moved && Math.hypot(e.clientX - d.s.x, e.clientY - d.s.y) < 4) return;
    d.moved = true;
    const n = toNorm(local(e)); d.last = { x: clamp01(n.x), y: clamp01(n.y) };
    setDragPos({ id: d.id, ...d.last });
  };
  const pinUp = (e: React.PointerEvent, p: MapPin) => {
    e.stopPropagation();
    const d = drag.current; drag.current = null; setDragPos(null);
    if (!d) return;
    if (d.moved && d.last) props.onMovePin(p.id, d.last.x, d.last.y);
    else onSelect(selected === p.id ? null : p.id);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.target !== stage.current) return;
    const step = 60; const v = viewRef.current;
    const pan = (dx: number, dy: number) => { e.preventDefault(); userMoved.current = true; apply({ ...v, x: v.x + dx, y: v.y + dy }); };
    if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomAt(1.25); }
    else if (e.key === '-') { e.preventDefault(); zoomAt(0.8); }
    else if (e.key === '0') { e.preventDefault(); glide(); fit(); }
    else if (e.key === 'ArrowLeft') pan(step, 0);
    else if (e.key === 'ArrowRight') pan(-step, 0);
    else if (e.key === 'ArrowUp') pan(0, step);
    else if (e.key === 'ArrowDown') pan(0, -step);
  };

  // régua
  const a = pts[0]; const b = pts[1] ?? (pts.length === 1 ? hover : null);
  const dpx = a && b ? dist(a, b) : 0;
  const sc = map.scale;
  const measureText = (d: number) => (sc && sc.px > 0 ? `${fmtNum((d / sc.px) * sc.units)} ${sc.label}` : `${Math.round(d)} px`);
  const [units, setUnits] = useState(''); const [unitLabel, setUnitLabel] = useState('');
  useEffect(() => { if (mode === 'scale') { setUnits(sc ? String(sc.units).replace('.', ',') : ''); setUnitLabel(sc?.label ?? 'km'); } }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveScale = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const n = parseNumber(units);
    if (!(n > 0) || pts.length < 2) { toast('Informe um número maior que zero.', 'error'); return; }
    const ok = await props.onSaveScale({ px: dist(pts[0], pts[1]), units: n, label: unitLabel.trim() || 'km' });
    if (!ok) return;
    setMode('measure');
    toast('Escala salva. Agora é só medir.');
  };

  const sel = selected ? map.pins.find((p) => p.id === selected) : undefined;
  const pinAt = (p: MapPin) => (dragPos?.id === p.id ? dragPos : p);
  const modeBtn = (m: Exclude<MapMode, 'view'>, icon: ReactNode, label: string) => (
    <Btn size="sm" variant="ghost" icon={icon} aria-pressed={mode === m} onClick={() => setMode(mode === m ? 'view' : m)} title={`${label} (Esc sai)`}>
      <span className="hide-sm">{label}</span>
    </Btn>
  );

  return (
    <div ref={wrap} className={`atlas-viewer ${fs ? 'is-fs' : ''}`}>
      <div className="atlas-tools" role="toolbar" aria-label="Ferramentas do mapa">
        {modeBtn('pin', <MapPinPlus size={15} />, 'Editar marcadores')}
        {modeBtn('measure', <Ruler size={15} />, 'Medir')}
        {modeBtn('scale', <RulerDimensionLine size={15} />, 'Definir escala')}
        <Btn size="sm" variant="ghost" icon={<Tag size={15} />} aria-pressed={labels}
          onClick={() => { localStorage.setItem('grimorio:map-labels', labels ? '0' : '1'); setLabels(!labels); }}
          title={labels ? 'Ocultar rótulos' : 'Mostrar rótulos'} aria-label={labels ? 'Ocultar rótulos' : 'Mostrar rótulos'} />
        <span className="grow" />
        {props.tools}
        <span className="atlas-sep" />
        <Btn size="sm" variant="ghost" icon={<ZoomOut size={15} />} onClick={() => zoomAt(0.8)} aria-label="Afastar" title="Afastar (−)" />
        <span className="atlas-zoom" aria-live="polite">{Math.round(view.k * 100)}%</span>
        <Btn size="sm" variant="ghost" icon={<ZoomIn size={15} />} onClick={() => zoomAt(1.25)} aria-label="Aproximar" title="Aproximar (+)" />
        <Btn size="sm" variant="ghost" icon={<Scan size={15} />} onClick={() => { glide(); fit(); }} aria-label="Ajustar à tela" title="Ajustar à tela (0)" />
        <Btn size="sm" variant="ghost" icon={fs ? <Minimize size={15} /> : <Maximize size={15} />} onClick={toggleFs}
          aria-label={fs ? 'Sair da tela cheia' : 'Tela cheia'} title={fs ? 'Sair da tela cheia' : 'Tela cheia'} />
      </div>

      <div
        ref={stage} className={`atlas-stage mode-${mode}`} tabIndex={0}
        aria-label={`Mapa ${map.name}. Use + e − para zoom, setas para mover, 0 para ajustar.`}
        onPointerDown={down} onPointerMove={move} onPointerUp={(e) => up(e)} onPointerCancel={(e) => up(e, true)}
        onPointerLeave={() => setHover(null)} onKeyDown={onKey}
      >
        <div
          className={`atlas-canvas ${anim ? 'glide' : ''}`}
          style={{ width: W || undefined, height: H || undefined, transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, '--inv': 1 / view.k } as React.CSSProperties}
        >
          <img src={image} alt="" draggable={false} onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
          {a && W > 0 && (
            <svg className="atlas-ruler" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden>
              {b && <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />}
              <circle cx={a.x} cy={a.y} r={5 / view.k} />
              {b && <circle cx={b.x} cy={b.y} r={5 / view.k} />}
            </svg>
          )}
          {a && b && dpx > 0 && mode === 'measure' && (
            <span className="atlas-measure" style={{ left: (a.x + b.x) / 2, top: (a.y + b.y) / 2 }}>{measureText(dpx)}</span>
          )}
          {map.pins.map((p) => {
            const e = p.entityId ? byId.get(p.entityId) : undefined;
            const at = pinAt(p);
            const title = pinTitle(p, byId, maps);
            return (
              <button
                key={p.id} type="button"
                className={`atlas-pin ${selected === p.id ? 'sel' : ''} ${fresh === p.id ? 'fresh' : ''} ${dragPos?.id === p.id ? 'dragging' : ''}`}
                style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
                onPointerDown={(ev) => pinDown(ev, p)} onPointerMove={pinMove} onPointerUp={(ev) => pinUp(ev, p)}
                onPointerCancel={() => { drag.current = null; setDragPos(null); }}
                onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onSelect(p.id); } }}
                aria-label={`Marcador: ${title}`} title={title}
              >
                <PinBadge p={p} e={e} />
                {labels && <span className="atlas-pin-label">{title}</span>}
              </button>
            );
          })}
        </div>

        {mode !== 'view' && (
          <div className="atlas-hint" role="status">
            {HINTS[mode]}
            {mode === 'measure' && !sc && <> Sem escala definida: a medida sai em pixels.</>}
            <button type="button" className="atlas-hint-x" onClick={() => setMode('view')} aria-label="Sair do modo (Esc)" title="Sair (Esc)"><X size={13} /></button>
          </div>
        )}

        {mode === 'scale' && pts.length === 2 && (
          <form className="atlas-scale-form" onSubmit={saveScale}>
            <span>Esse trecho mede</span>
            <input className="input input-sm" inputMode="decimal" value={units} onChange={(e) => setUnits(e.target.value)} aria-label="Medida do trecho" autoFocus size={5} />
            <input className="input input-sm" value={unitLabel} onChange={(e) => setUnitLabel(e.target.value)} aria-label="Unidade" size={6} placeholder="km" />
            <Btn size="sm" variant="primary" type="submit">Salvar escala</Btn>
            <Btn size="sm" variant="ghost" onClick={() => setPts([])}>Refazer</Btn>
          </form>
        )}

        {sel && !dragPos && W > 0 && (() => {
          const e = sel.entityId ? byId.get(sel.entityId) : undefined;
          const target = sel.mapId ? maps.find((m) => m.id === sel.mapId) : undefined;
          const sx = view.x + sel.x * W * view.k; const sy = view.y + sel.y * H * view.k;
          return (
            <div className={`atlas-pop ${sy < 290 ? 'below' : ''}`} style={{ left: Math.min(Math.max(sx, 150), Math.max(size.w - 150, 150)), top: sy }} role="dialog" aria-label={pinTitle(sel, byId, maps)}>
              <div className="row gap-sm">
                <PinBadge p={sel} e={e} size={22} />
                <strong className="grow truncate">{pinTitle(sel, byId, maps)}</strong>
                <button type="button" className="atlas-pop-x" onClick={() => onSelect(null)} aria-label="Fechar" title="Fechar (Esc)"><X size={14} /></button>
              </div>
              {(e || target) && (
                <p className="muted small">{[e && KINDS[e.kind].label, target && `leva ao mapa ${target.name}`].filter(Boolean).join(' · ')}</p>
              )}
              {sel.note && <p className="atlas-pop-note">{sel.note}</p>}
              {!sel.note && e?.summary && <p className="atlas-pop-note muted">{e.summary}</p>}
              <div className="row gap-sm wrap">
                {e && <Btn size="sm" variant="primary" icon={<ExternalLink size={14} />} onClick={() => props.onOpenPin(sel, 'entity')}>Abrir ficha</Btn>}
                {target && <Btn size="sm" variant={e ? 'subtle' : 'primary'} icon={<MapIcon size={14} />} onClick={() => props.onOpenPin(sel, 'map')}>Ir ao mapa</Btn>}
                <Btn size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => props.onEditPin(sel)}>Editar</Btn>
                <HoldBtn size="sm" variant="ghost" icon={<Trash2 size={14} />} onConfirm={() => props.onDeletePin(sel)} aria-label="Excluir marcador (segure)" title="Excluir marcador" hint="Segure para excluir o marcador." />
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
});
