import { forwardRef, memo, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CircleQuestionMark, Eye, List, MapPinPlus, Maximize, Minimize, Ruler, Fullscreen, Users, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { CampaignMap, Entity, Id, MapPin } from '../db/types';
import { useCampaign } from '../lib/campaign';
import { COMPACT, hasTouch, isCompact, isLow, isTouch } from '../lib/device';
import { fmtNum, parseNumber, plural } from '../lib/format';
import { useBackLayer } from '../lib/layers';
import { useMedia } from '../lib/narrow';
import { remember } from '../lib/remember';
import { isFiltering, KNOWN, NO_FILTER, passes, pinCenter, pinName, pinPx, pinTitle, type Brush, type PinFilter } from '../lib/pins';
import { useUI } from '../lib/store';
import { Menu } from './Menu';
import { Segmented } from './motion';
import { PartyCard, PartyToken } from './Party';
import { PinBadge } from './PinBadge';
import { PinFilters } from './PinFilters';
import { KnownMark } from './PinKnown';
import { PinCard, type PinAction } from './PinCard';
import { StyleRow } from './PinLookEditor';
import { firstRadius, TripPanel, type Stop, type Trip } from './TripPanel';
import { Btn } from './ui';

export type MapMode = 'view' | 'pin' | 'measure' | 'scale' | 'party';
export interface MapViewerHandle { setMode: (m: MapMode, series?: boolean) => void }
/** Em `goTo`, leva ao grupo em vez de a um marcador; sem grupo neste mapa, pede o lugar. */
export const PARTY = '@grupo';
type Pt = { x: number; y: number };
type View = { x: number; y: number; k: number };
type Names = 'sempre' | 'escolhido' | 'nunca';

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const HOLD = 400; // segurar isto pega o marcador (dedo)
const APART = 52; // distância, na tela, em que dois marcadores se acertam sem erro
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

interface Props {
  map: CampaignMap;
  image: string;
  maps: CampaignMap[];
  selected: Id | null;
  onSelect: (id: Id | null) => void;
  editing: Id | null; // o marcador em edição pode ser arrastado
  fresh: Id | null;
  goTo: { id: Id } | null; // objeto novo = centralizar de novo
  brush: Brush;
  autoBrush: Brush;
  onBrush: (b: Brush) => void;
  onAddPin: (x: number, y: number, series: boolean) => void;
  onMovePin: (id: Id, x: number, y: number, byTouch?: boolean) => void;
  onAct: (p: MapPin, a: PinAction) => void;
  onKnown: (id: Id, k: MapPin['known']) => void;
  onSaveScale: (s: NonNullable<CampaignMap['scale']>) => Promise<boolean>;
  onEsc: () => void;
  sideOpen: boolean; // tela estreita: a folha da lateral está por cima do mapa
  onHelp: () => void; helpOn: boolean;
  onList: () => void; listOn: boolean;
  onMode: (m: MapMode) => void;
  panel: HTMLElement | null; // lugar, ao lado do mapa, para o painel de Medir
  placing: { name: string; left: number } | null; // quem da campanha o próximo toque põe no mapa
  onSkip: () => void;
  filter: PinFilter;
  onFilter: (f: PinFilter) => void;
  party: Pt | null; // o grupo, se estiver neste mapa
  partyAway: { id: Id; name: string } | null; // ou o mapa onde ele está
  onParty: (at: Pt | null) => void;
  onPartyAway: () => void;
}

const Pin = memo(function Pin({ p, e, title, x, y, named, sel, fresh, dragging }: {
  p: MapPin; e?: Entity; title: string; x: number; y: number; named: boolean; sel: boolean; fresh: boolean; dragging: boolean;
}) {
  const c = pinCenter(p); const px = pinPx(p); const shape = p.look?.shape ?? 'circulo';
  const known = KNOWN.find((k) => k.id === p.known)?.label;
  const stem = shape === 'circulo' || shape === 'escudo' || shape === 'losango';
  return (
    <button type="button" data-pin={p.id} className={`atlas-pin ${stem ? 'stem' : ''} ${sel ? 'sel' : ''} ${fresh ? 'fresh' : ''} ${dragging ? 'dragging' : ''}`}
      style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: px, height: px, '--dx': `${c.x}px`, '--dy': `${c.y}px` } as CSSProperties}
      aria-label={`Marcador: ${title}${known ? `. ${known}` : ''}`} title={named ? undefined : title}>
      <PinBadge p={p} e={e} />
      <KnownMark known={p.known} />
      {named && <span className="atlas-pin-label">{title}</span>}
    </button>
  );
});

/** Separado do resto: mover o mapa muda só a posição do quadro, sem redesenhar os marcadores. */
const PinLayer = memo(function PinLayer({ pins, maps, byId, names, selected, fresh, drag }: {
  pins: MapPin[]; maps: CampaignMap[]; byId: Map<Id, Entity>; names: Names; selected: Id | null; fresh: Id | null; drag: { id: Id; x: number; y: number } | null;
}) {
  return <>{pins.map((p) => {
    const at = drag?.id === p.id ? drag : p;
    return <Pin key={p.id} p={p} e={p.entityId ? byId.get(p.entityId) : undefined} title={pinTitle(p, byId, maps)} x={at.x} y={at.y}
      named={!!pinName(p, byId, maps) && (names === 'sempre' || (names === 'escolhido' && selected === p.id))} sel={selected === p.id} fresh={fresh === p.id} dragging={drag?.id === p.id} />;
  })}</>;
});

/** Visualizador do mapa: zoom (roda, botões, pinça), arrastar, tela cheia, marcadores e régua. */
export const MapViewer = forwardRef<MapViewerHandle, Props>(function MapViewer(props, ref) {
  const { map, image, maps, selected, onSelect, fresh, editing, brush, filter, placing, party } = props;
  const { byId, campaign } = useCampaign();
  const toast = useUI((s) => s.toast);
  const compact = useMedia(COMPACT);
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
  const [series, setSeries] = useState(false);
  const [placed, setPlaced] = useState(0);
  const [pts, setPts] = useState<Stop[]>([]); // pontos da régua, em px da imagem
  const [trip, setTripRaw] = useState<Trip>('path');
  const [center, setCenter] = useState<Stop | null>(null); // alcance: de onde sai o círculo
  const [radius, setRadius] = useState(0); // na unidade do mapa
  const [hover, setHover] = useState<Pt | null>(null);
  const [names, setNames] = useState<Names>(() => {
    const v = localStorage.getItem('grimorio:map-names');
    if (v === 'sempre' || v === 'escolhido' || v === 'nunca') return v;
    if (localStorage.getItem('grimorio:map-labels') === '0') return 'nunca';
    return isCompact() ? 'escolhido' : 'sempre'; // na tela pequena os nomes cobririam o desenho
  });
  const [jump, setJump] = useState(() => localStorage.getItem('grimorio:map-click') === 'mental');
  const [bare, setBare] = useState(false); // esconder os marcadores: vale só enquanto o mapa está aberto
  const [fs, setFs] = useState(false);
  const [dragPos, setDragPos] = useState<{ id: Id; x: number; y: number } | null>(null);

  const [partyOpen, setPartyOpen] = useState(false);
  const [crowd, setCrowd] = useState(false); // aproximou sozinho porque havia marcadores juntos
  const setMode = (m: MapMode, inSeries = false) => {
    setModeRaw(m); setCrowd(false); setPts([]); setCenter(null); setHover(null); setPlaced(0); setPartyOpen(false);
    if (m !== 'view') { onSelect(null); setBare(false); }
    if (m === 'measure') setTripRaw('path');
    if (m !== 'pin') setSeries(false); else if (inSeries) setSeries(true);
    props.onMode(m);
  };
  // o escolhido, o em edição e o recém-criado aparecem mesmo fora do filtro: ninguém procura um marcador que "sumiu"
  const pins = useMemo(() => (isFiltering(filter)
    ? map.pins.filter((p) => p.id === selected || p.id === editing || p.id === fresh || passes(p, p.entityId ? byId.get(p.entityId) : undefined, filter)) : map.pins),
  [map.pins, byId, filter, selected, editing, fresh]);
  const nHidden = map.pins.length - pins.length;
  const fitK = size.w && W ? Math.min(size.w / W, size.h / H) * 0.96 : 1;
  const clampK = (k: number) => Math.min(Math.max(k, fitK * 0.5), Math.max(fitK * 24, 4));

  const fit = () => {
    if (!size.w || !W) return;
    userMoved.current = false;
    // celular medindo: enquadra no espaço acima da faixa do total, para nenhum ponto ficar escondido
    const strip = compact && mode === 'measure' ? wrap.current?.querySelector('.trip.is-slim') : null;
    const h = strip ? size.h - strip.clientHeight - 16 : size.h; const k = Math.min(fitK, (h / H) * 0.96);
    apply({ k, x: (size.w - W * k) / 2, y: (h - H * k) / 2 });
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
  const before = useRef(size);
  useEffect(() => {
    const old = before.current; before.current = size;
    if (!userMoved.current) fit();
    else if (compact && old.w && size.w) { const v = viewRef.current; apply({ ...v, x: v.x + (size.w - old.w) / 2, y: v.y + (size.h - old.h) / 2 }); } // girou o aparelho: o meio continua no meio
  }, [size.w, size.h, W, H]); // eslint-disable-line react-hooks/exhaustive-deps
  const measuring = compact && mode === 'measure';
  useEffect(() => { if (!userMoved.current && size.w) { glide(); fit(); } }, [measuring]); // eslint-disable-line react-hooks/exhaustive-deps

  // ir a um marcador (lista, ficha, volta do mapa mental): espera a imagem e o palco terem tamanho
  const went = useRef<object | null>(null);
  useEffect(() => {
    const g = props.goTo;
    if (!g || went.current === g || !size.w || !W) return;
    went.current = g;
    if (g.id === PARTY && !party) { setMode('party'); return; }
    const p = g.id === PARTY ? party : map.pins.find((x) => x.id === g.id); if (!p) return;
    if (g.id === PARTY) { onSelect(null); setPartyOpen(true); }
    const k = Math.min(Math.max(viewRef.current.k, fitK * 1.6), clampK(Infinity));
    setBare(false); userMoved.current = true; glide();
    const low = isLow(); // deitado, o cartão abre à esquerda; em pé, embaixo
    apply({ k, x: size.w * (low ? 0.7 : 0.5) - p.x * W * k, y: size.h * (low ? 0.5 : compact ? 0.3 : 0.45) - p.y * H * k });
  }, [props.goTo, size.w, W]); // eslint-disable-line react-hooks/exhaustive-deps

  // o cartão (ou a folha de edição, no celular) não pode ficar por cima do marcador escolhido
  useEffect(() => { if (selected || editing) setPartyOpen(false); }, [selected, editing]);
  useEffect(() => {
    const p = partyOpen && party ? party : map.pins.find((x) => x.id === (selected ?? editing)); if (!p || !size.w || !W) return;
    const dock = wrap.current?.querySelector('.atlas-dock');
    const v = viewRef.current; const sx = v.x + p.x * W * v.k; const sy = v.y + p.y * H * v.k;
    if (isLow()) { // deitado: cartão e folha ficam à esquerda, e o que sobra é a direita
      const side = editing && !selected && !partyOpen ? document.querySelector('.atlas-side.open') : dock;
      const x0 = (side?.clientWidth ?? 0) + 64; const y1 = size.h - 24;
      const dx = Math.max(0, x0 - sx) - Math.max(0, sx - (size.w - 76)); const dy = Math.max(0, 44 - sy) - Math.max(0, sy - y1);
      if (dx || dy) { userMoved.current = true; glide(); apply({ ...v, x: v.x + dx, y: v.y + dy }); }
      return;
    }
    const limit = selected || partyOpen ? (dock && (compact || sx < dock.clientWidth + 40) ? size.h - dock.clientHeight - 24 : size.h) : compact ? size.h * 0.34 : size.h;
    if (sy <= limit) return;
    userMoved.current = true; glide(); apply({ ...v, y: v.y - (sy - limit) });
  }, [selected, editing, partyOpen, compact ? size.w : 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // roda do mouse: precisa de listener nativo (passive: false) para segurar a rolagem da página
  const zoomRef = useRef(zoomAt); zoomRef.current = zoomAt;
  useEffect(() => {
    const el = stage.current; if (!el) return;
    const h = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('.atlas-dock')) return;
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

  // Esc sai da ferramenta, depois fecha o cartão, depois o painel
  const escRef = useRef(() => {});
  escRef.current = () => {
    if (mode !== 'view') setMode('view');
    else if (partyOpen) setPartyOpen(false);
    else if (selected) onSelect(null);
    else props.onEsc();
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const ui = useUI.getState();
      if (e.key !== 'Escape' || ui.confirmReq || ui.drawer.length || (e.target as HTMLElement).closest?.('.atlas-side input, .atlas-side textarea, .atlas-side select, .pace-form input')) return;
      escRef.current();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  // no celular tudo isso cobre o mapa: o Voltar fecha primeiro o que está mais à frente. No computador fica ao lado
  const cardOpen = map.pins.some((p) => p.id === selected); const partyCard = partyOpen && !!party; // o Desfazer pode ter tirado o marcador ou o grupo
  useBackLayer(compact && (mode !== 'view' || partyCard || cardOpen || props.sideOpen), () => {
    const ui = useUI.getState();
    if (ui.drawer.length) ui.drawerBack(); // girou a tela com a ficha aberta: ela está na frente
    else if (props.sideOpen) props.onEsc();
    else if (mode === 'view' && cardOpen) onSelect(null);
    else escRef.current();
  });

  useImperativeHandle(ref, () => ({ setMode }));

  const local = (e: { clientX: number; clientY: number }): Pt => {
    const r = stage.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toNorm = (l: Pt): Pt => { const v = viewRef.current; return { x: (l.x - v.x) / v.k / W, y: (l.y - v.y) / v.k / H }; };

  const pick = (p: MapPin) => {
    if (mode === 'pin') setMode('view');
    if (jump && p.entityId && byId.has(p.entityId)) { props.onAct(p, 'mental'); return; }
    setPartyOpen(false); onSelect(selected === p.id ? null : p.id);
  };
  const showParty = () => { onSelect(null); setPartyOpen(!partyOpen); };
  const moveParty = (n: Pt) => { props.onParty({ x: n.x, y: n.y }); setMode('view'); setPartyOpen(true); };
  const place = (n: Pt) => {
    props.onAddPin(n.x, n.y, series);
    if (series) setPlaced((c) => c + 1); else setMode('view');
  };

  // ---- gestos: tudo passa pelo palco, então arrastar ou pinçar a partir de um marcador também move o mapa ----
  const ptrs = useRef(new Map<number, Pt>());
  type Gest = { kind: 'pan'; s: Pt; v: View; moved: boolean; pin?: MapPin; party?: boolean } | { kind: 'pinch'; d0: number; m0: Pt; v: View }
    | { kind: 'pin'; pin: MapPin; s: Pt; moved: boolean; last: Pt; held?: boolean };
  const gest = useRef<Gest | null>(null);
  const hold = useRef(0);
  useEffect(() => () => clearTimeout(hold.current), []);
  // saiu da ferramenta com o dedo ainda no marcador: solta sem mudar nada
  useEffect(() => { clearTimeout(hold.current); if (gest.current?.kind === 'pin') { gest.current = null; setDragPos(null); } }, [mode, editing]);
  const byFinger = useRef(false); // o último toque no mapa foi com o dedo (há notebook com tela de toque)
  const movable = (p: MapPin) => mode === 'pin' || editing === p.id;

  /** Alvos de toque são maiores que o desenho e podem se sobrepor: vale o mais perto do dedo. */
  const pinUnder = (target: EventTarget, l: Pt): MapPin | undefined => {
    if (!(target as HTMLElement).closest('.atlas-pin')) return undefined;
    const v = viewRef.current;
    const d = (p: MapPin) => { const c = pinCenter(p); return dist(l, { x: v.x + p.x * W * v.k + c.x, y: v.y + p.y * H * v.k + c.y }); };
    return pins.reduce<MapPin | undefined>((best, p) => (!best || d(p) < d(best) ? p : best), undefined);
  };

  const partyStop = (): Stop => ({ x: party!.x * W, y: party!.y * H, name: 'o grupo' });
  const setTrip = (t: Trip) => {
    setTripRaw(t); setHover(null);
    if (t === 'range') { setRadius(firstRadius(map, campaign.travel, W, H)); if (!center && party) setCenter(partyStop()); }
  };
  /** O dedo caiu onde há mais de um marcador: aproxima até eles se separarem, em vez de adivinhar. Falso: não há como separar, ou não precisa. */
  const spread = (l: Pt, pin: MapPin): boolean => {
    const v = viewRef.current; const max = clampK(Infinity);
    const need = (p: MapPin) => { const a = Math.hypot((p.x - pin.x) * W, (p.y - pin.y) * H); return a ? APART / a : Infinity; };
    const near = pins.filter((p) => {
      if (p.id === pin.id || need(p) > max || need(p) <= v.k) return false;
      const c = pinCenter(p); return dist(l, { x: v.x + p.x * W * v.k + c.x, y: v.y + p.y * H * v.k + c.y }) < 30;
    });
    if (!near.length) return false;
    const k = Math.max(...near.map(need)); const all = [pin, ...near];
    const cx = all.reduce((s, p) => s + p.x, 0) / all.length; const cy = all.reduce((s, p) => s + p.y, 0) / all.length;
    userMoved.current = true; glide(); onSelect(null); setPartyOpen(false); setCrowd(true);
    if (compact && props.sideOpen) props.onEsc(); // a folha aberta esconderia os marcadores separados
    apply({ k, x: size.w / 2 - cx * W * k, y: size.h / 2 - cy * H * k });
    return true;
  };
  const click = (l: Pt, pin?: MapPin, onParty = false, byTouch = false) => {
    setCrowd(false);
    if (byTouch && pin && !bare && mode === 'view' && pin.id !== selected && spread(l, pin)) return;
    if (pin && (mode === 'view' || mode === 'pin')) { pick(pin); return; }
    const n = pin ? { x: pin.x, y: pin.y } : toNorm(l); // medir a partir de um marcador usa o ponto exato dele
    if (mode === 'view') { onSelect(null); setPartyOpen(false); return; }
    if (n.x < 0 || n.x > 1 || n.y < 0 || n.y > 1) return;
    if (mode === 'pin') { place(n); return; }
    if (mode === 'party') { moveParty(n); return; }
    const p: Stop = onParty && party ? partyStop() : { x: n.x * W, y: n.y * H, ...(pin && pinName(pin, byId, maps) ? { name: pinName(pin, byId, maps) } : {}) };
    if (mode === 'measure' && trip === 'range') { setCenter(p); return; }
    setHover(null);
    setPts((old) => {
      if (mode === 'scale') return old.length >= 2 ? old : [...old, p];
      const last = old.at(-1); // toque repetido no mesmo lugar não vira parada de 0 km
      return old.length >= 200 || (last && dist(last, p) * viewRef.current.k < 4) ? old : [...old, p];
    });
  };

  const down = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.atlas-dock, .atlas-scale-form, .atlas-zoombar')) return;
    const p = local(e); const pin = pinUnder(e.target, p); const byTouch = e.pointerType === 'touch'; byFinger.current = byTouch;
    clearTimeout(hold.current);
    stage.current!.setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, p);
    if (ptrs.current.size === 1) {
      gest.current = pin && movable(pin) && !byTouch ? { kind: 'pin', pin, s: p, moved: false, last: pin } : { kind: 'pan', s: p, v: viewRef.current, moved: false, pin, party: !!(e.target as HTMLElement).closest('.atlas-party') };
      // com o dedo, deslizar a partir de um marcador move o mapa; para levar o marcador, é preciso segurar
      if (byTouch && pin && movable(pin)) {
        const g = gest.current;
        hold.current = window.setTimeout(() => {
          if (gest.current !== g || g.moved || ptrs.current.size !== 1) return;
          gest.current = { kind: 'pin', pin, s: [...ptrs.current.values()][0], moved: false, last: pin, held: true };
          setDragPos({ id: pin.id, x: pin.x, y: pin.y });
          try { navigator.vibrate?.(15); } catch { /* sem vibração */ }
        }, HOLD);
      }
    } else if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()];
      setDragPos(null);
      gest.current = { kind: 'pinch', d0: dist(a, b) || 1, m0: mid(a, b), v: viewRef.current };
    }
  };
  const move = (e: React.PointerEvent) => {
    if (!ptrs.current.has(e.pointerId)) {
      if ((mode === 'measure' && trip === 'path' && pts.length > 0) || (mode === 'scale' && pts.length === 1)) { const n = toNorm(local(e)); setHover({ x: n.x * W, y: n.y * H }); }
      return;
    }
    const p = local(e); ptrs.current.set(e.pointerId, p);
    const g = gest.current; if (!g) return;
    if (g.kind === 'pinch') {
      const [a, b] = [...ptrs.current.values()];
      const k = clampK((g.v.k * dist(a, b)) / g.d0); const m = mid(a, b);
      const ix = (g.m0.x - g.v.x) / g.v.k; const iy = (g.m0.y - g.v.y) / g.v.k;
      userMoved.current = true;
      apply({ k, x: m.x - ix * k, y: m.y - iy * k });
      return;
    }
    const byTouch = e.pointerType === 'touch'; // o dedo treme mais que o mouse
    if (!g.moved && dist(p, g.s) < (byTouch ? (g.kind === 'pin' ? 3 : 10) : 5)) return;
    if (!g.moved && byTouch && g.kind === 'pan') g.s = p; // sem isso o mapa daria um salto ao começar
    g.moved = true;
    if (g.kind === 'pan') { userMoved.current = true; apply({ ...g.v, x: g.v.x + p.x - g.s.x, y: g.v.y + p.y - g.s.y }); return; }
    const v = viewRef.current; // anda o mesmo que o dedo andou: o marcador não pula para debaixo dele
    g.last = { x: clamp01(g.pin.x + (p.x - g.s.x) / v.k / W), y: clamp01(g.pin.y + (p.y - g.s.y) / v.k / H) };
    setDragPos({ id: g.pin.id, ...g.last });
  };
  const up = (e: React.PointerEvent, cancel = false) => {
    if (!ptrs.current.delete(e.pointerId)) return;
    clearTimeout(hold.current);
    const g = gest.current;
    if (g && g.kind !== 'pinch' && !ptrs.current.size && !cancel) {
      if (!g.moved && g.kind === 'pin' && g.held) { /* pegou e soltou no lugar: nada muda */ } else if (!g.moved) { if (g.kind === 'pan' && g.party && mode === 'view') showParty(); else click(local(e), g.pin, g.kind === 'pan' && g.party, e.pointerType === 'touch'); }
      // o dedo que só tremeu não mudou nada de lugar
      else if (g.kind === 'pin' && (!g.held || Math.hypot((g.last.x - g.pin.x) * W, (g.last.y - g.pin.y) * H) * viewRef.current.k >= 4)) props.onMovePin(g.pin.id, g.last.x, g.last.y, g.held);
    }
    if (ptrs.current.size === 1) { const [p] = [...ptrs.current.values()]; gest.current = { kind: 'pan', s: p, v: viewRef.current, moved: true }; }
    else if (!ptrs.current.size) { gest.current = null; setDragPos(null); }
  };

  const ARROWS: Record<string, Pt> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };
  const onKey = (e: React.KeyboardEvent) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.atlas-pin')?.dataset.pin;
    const pin = id ? map.pins.find((p) => p.id === id) : undefined;
    const arrow = ARROWS[e.key]; const v = viewRef.current;
    if (pin) {
      if (arrow && movable(pin)) { e.preventDefault(); const s = e.shiftKey ? 40 : 8; props.onMovePin(pin.id, clamp01(pin.x + (arrow.x * s) / v.k / W), clamp01(pin.y + (arrow.y * s) / v.k / H)); }
      return;
    }
    if (e.target !== stage.current) return;
    if (arrow) { e.preventDefault(); userMoved.current = true; apply({ ...v, x: v.x - arrow.x * 60, y: v.y - arrow.y * 60 }); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomAt(1.25); }
    else if (e.key === '-') { e.preventDefault(); zoomAt(0.8); }
    else if (e.key === '0') { e.preventDefault(); glide(); fit(); }
    else if (e.key === 'Backspace' && mode === 'measure' && trip === 'path') { e.preventDefault(); setPts((l) => l.slice(0, -1)); }
    else if (e.key === 'Enter' && mode !== 'view') { e.preventDefault(); click({ x: size.w / 2, y: size.h / 2 }); } // na mira do centro
  };

  // régua
  const line = mode === 'measure' && trip === 'range' ? [] : pts;
  const last = line.at(-1); const tip = last && hover ? hover : null; // trecho que segue o mouse, ainda não marcado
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
  const nPins = map.pins.length;
  const under = party ? map.pins.find((p) => p.x === party.x && p.y === party.y) : undefined;
  const pickNames = (v: Names) => { setNames(v); remember('grimorio:map-names', v); };
  const pickJump = (v: boolean) => { setJump(v); remember('grimorio:map-click', v ? 'mental' : 'cartao'); };

  // no computador o painel de Medir vai para a coluna ao lado: por cima, taparia o caminho
  const beside = !fs && !compact ? props.panel : null;
  const tripPanel = mode === 'measure' && W > 0 && (
          <TripPanel docked={!beside} compact={compact} map={map} W={W} H={H} trip={trip} setTrip={setTrip} stops={pts} onUndo={() => setPts((l) => l.slice(0, -1))} onClear={() => setPts([])}
            center={center} radius={radius} setRadius={setRadius} near={bare ? [] : pins.flatMap((p) => { const name = pinName(p, byId, maps); return name ? [{ id: p.id, name, at: { x: p.x * W, y: p.y * H } }] : []; })}
            party={!!party} onFromParty={() => setPts([partyStop()])} onScale={() => setMode('scale')}
            onMoveParty={() => { const end = pts.at(-1)!; const old = party; props.onParty({ x: end.x / W, y: end.y / H }); setPts([]); if (old) toast(`O grupo chegou${end.name ? ` a ${end.name}` : ' ao fim do caminho'}.`, 'ok', { label: 'Desfazer', run: () => props.onParty({ x: old.x, y: old.y }) }); }} />
        );

  const strip: ReactNode = mode === 'pin' && placing
    ? <>Toque onde fica <strong>{placing.name}</strong>.{placing.left > 0 && ` ${placing.left === 1 ? 'Falta mais 1' : `Faltam mais ${placing.left}`}.`}</>
    : mode === 'party' ? <>Toque onde o grupo está agora.{props.partyAway && <> Hoje ele está em <strong>{props.partyAway.name}</strong>.</>}</>
    : mode === 'pin'
    ? (series ? <>Toque em cada lugar. {placed > 0 && <strong>{plural(placed, 'marcador posto', 'marcadores postos')}.</strong>}</> : isTouch() ? 'Toque no lugar do mapa. Para mudar um marcador, segure nele.' : `Toque no lugar do mapa. Arraste um marcador para mudá-lo de lugar${hasTouch() ? ' (com o dedo, segure antes)' : ''}.`)
    : mode === 'measure' ? (trip === 'range' ? 'Toque no centro do alcance e escolha o raio no painel.' : pts.length ? 'Toque no próximo ponto do caminho. Arraste para mover o mapa.' : 'Toque nos pontos do caminho, um por um.')
      : mode === 'scale' ? 'Toque nas duas pontas de um trecho de tamanho conhecido, como a régua desenhada no mapa.'
        : crowd ? <><strong>Havia marcadores juntos aqui.</strong> Agora toque no que você quer.</>
        : bare ? <><strong>{plural(nPins, 'marcador escondido', 'marcadores escondidos')}.</strong> Nada foi apagado.</>
          : nHidden ? <><strong>{pins.length} de {nPins} à mostra.</strong> Os outros estão só escondidos pelo filtro.</>
          : nPins ? (jump ? 'Toque num marcador para ver no mapa mental.' : 'Toque num marcador para ver o que há ali.')
            : 'Toque em Marcar e depois num lugar do mapa para guardar o que existe ali.';

  const tool = (on: boolean, icon: ReactNode, label: string, run: () => void, className = '') => (
    <Btn size="sm" variant="ghost" className={`atlas-tool ${className}`} icon={icon} aria-pressed={on} onClick={run}>{label}</Btn>
  );

  return (
    <div ref={wrap} className={`atlas-viewer ${fs ? 'is-fs' : ''}`}>
      <div className="atlas-tools" role="toolbar" aria-label="Ferramentas do mapa">
        {tool(mode === 'pin', <MapPinPlus size={17} />, 'Marcar', () => setMode(mode === 'pin' ? 'view' : 'pin'), 'is-primary')}
        {tool(mode === 'measure' || mode === 'scale', <Ruler size={17} />, 'Medir', () => setMode(mode === 'measure' || mode === 'scale' ? 'view' : 'measure'))}
        {tool(mode === 'party' || partyOpen, <Users size={17} />, 'Grupo', () => { if (mode === 'party' || partyOpen) setMode('view'); else if (party) { setMode('view'); props.onPartyAway(); } else setMode('party'); })}
        <Menu icon={<Eye size={17} />} label="Mostrar" showLabel className="atlas-show">
          {() => (
            <>
              <PinFilters map={map} filter={filter} onFilter={(f) => { onSelect(null); props.onFilter(f); }} />
              <div className="field"><label>Nomes no mapa</label>
                <Segmented className="labeled wide" label="Nomes no mapa">
                  <button type="button" aria-pressed={names === 'sempre'} onClick={() => pickNames('sempre')}>Sempre</button>
                  <button type="button" aria-pressed={names === 'escolhido'} onClick={() => pickNames('escolhido')}>Só o escolhido</button>
                  <button type="button" aria-pressed={names === 'nunca'} onClick={() => pickNames('nunca')}>Nunca</button>
                </Segmented>
              </div>
              <div className="field"><label>Ao tocar num marcador</label>
                <Segmented className="labeled wide" label="Ao tocar num marcador">
                  <button type="button" aria-pressed={!jump} onClick={() => pickJump(false)}>Abrir o cartão</button>
                  <button type="button" aria-pressed={jump} onClick={() => pickJump(true)}>Ir ao mapa mental</button>
                </Segmented>
              </div>
              <label className="check"><input type="checkbox" checked={!bare} onChange={(e) => { setBare(!e.target.checked); onSelect(null); }} /> Marcadores à mostra</label>
            </>
          )}
        </Menu>
        {tool(props.listOn, <List size={17} />, 'Lista', () => { if (document.fullscreenElement) toggleFs(); props.onList(); }, 'only-narrow')}
        {tool(props.helpOn, <CircleQuestionMark size={17} />, 'Como usar', () => { if (document.fullscreenElement) toggleFs(); props.onHelp(); })}
      </div>

      <div className="atlas-strip">
        <p role="status">{strip}</p>
        {mode === 'pin' && placing && series && <Btn size="sm" variant="ghost" onClick={props.onSkip}>Pular</Btn>}
        {mode === 'party' && props.partyAway && <Btn size="sm" onClick={props.onPartyAway}>Ir até lá</Btn>}
        {mode === 'pin' && !placing && <label className="check"><input type="checkbox" checked={series} onChange={(e) => { setSeries(e.target.checked); setPlaced(0); }} /> Colocar em sequência</label>}
        {mode === 'view' && !bare && nHidden > 0 && <Btn size="sm" onClick={() => props.onFilter(NO_FILTER)}>Mostrar tudo</Btn>}
        {mode === 'view' && bare && <Btn size="sm" onClick={() => setBare(false)}>Mostrar</Btn>}
        {mode !== 'view' && <Btn size="sm" variant={series && placed ? 'primary' : 'ghost'} icon={series && placed ? undefined : <X size={14} />} onClick={() => setMode('view')} title="Sair da ferramenta (Esc)">{series && placed ? 'Concluir' : 'Sair'}</Btn>}
        {mode === 'pin' && !placing && <StyleRow value={brush} auto={props.autoBrush} onPick={(s) => props.onBrush(s)} />}
      </div>

      <div
        ref={stage} className={`atlas-stage mode-${mode}`} tabIndex={0}
        onContextMenu={(e) => { if (isTouch() || byFinger.current) e.preventDefault(); }} // segurar é para pegar o marcador, não para abrir o menu do navegador
        aria-label={`Mapa ${map.name}. Use + e − para zoom, setas para mover, 0 para ajustar. Com uma ferramenta ligada, Enter marca o centro.`}
        onPointerDown={down} onPointerMove={move} onPointerUp={(e) => up(e)} onPointerCancel={(e) => up(e, true)}
        onPointerLeave={() => setHover(null)} onKeyDown={onKey}
        onClick={(e) => { // clique sem ponteiro: Enter, Espaço ou leitor de tela
          const id = e.detail === 0 && (e.target as HTMLElement).closest<HTMLElement>('.atlas-pin')?.dataset.pin;
          if (e.detail === 0 && mode === 'view' && (e.target as HTMLElement).closest('.atlas-party')) { showParty(); return; }
          const p = id && map.pins.find((x) => x.id === id);
          if (p) { if (mode === 'measure' || mode === 'scale' || mode === 'party') click({ x: 0, y: 0 }, p); else pick(p); }
        }}
      >
        <div
          className={`atlas-canvas ${anim ? 'glide' : ''}`}
          style={{ width: W || undefined, height: H || undefined, transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, '--inv': 1 / view.k } as CSSProperties}
        >
          <img src={image} alt="" draggable={false} onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
          {!bare && <PinLayer pins={pins} maps={maps} byId={byId} names={names} selected={selected ?? editing} fresh={fresh} drag={dragPos} />}
          {party && <PartyToken x={party.x} y={party.y} beside={!!under && !bare} sel={partyOpen} />}
          {W > 0 && (last || (mode === 'measure' && trip === 'range' && center && sc)) && (
            <svg className="atlas-ruler" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden>
              {!last && center && sc && <><circle className="reach" cx={center.x} cy={center.y} r={(radius / sc.units) * sc.px} /><circle cx={center.x} cy={center.y} r={5 / view.k} /></>}
              {line.length > 1 && <><polyline className="halo" points={line.map((p) => `${p.x},${p.y}`).join(' ')} /><polyline points={line.map((p) => `${p.x},${p.y}`).join(' ')} /></>}
              {last && tip && <line x1={last.x} y1={last.y} x2={tip.x} y2={tip.y} />}
              {line.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={(i === 0 || i === line.length - 1 ? 6 : 4) / view.k} />)}
            </svg>
          )}
          {mode === 'measure' && line.slice(1).map((p, i) => (dist(p, line[i]) * view.k > 74
            ? <span key={i} className="atlas-measure" style={{ left: (p.x + line[i].x) / 2, top: (p.y + line[i].y) / 2 }}>{measureText(dist(p, line[i]))}</span> : null))}
          {mode === 'measure' && last && tip && dist(last, tip) * view.k > 40 && <span className="atlas-measure is-tip" style={{ left: tip.x, top: tip.y }}>+ {measureText(dist(last, tip))}</span>}
        </div>

        <div className="atlas-zoombar" role="group" aria-label="Zoom">
          <Btn size="sm" variant="ghost" className="no-touch" icon={<ZoomIn size={16} />} onClick={() => zoomAt(1.25)} aria-label="Aproximar" title="Aproximar (+)" />
          <Btn size="sm" variant="ghost" className="no-touch" icon={<ZoomOut size={16} />} onClick={() => zoomAt(0.8)} aria-label="Afastar" title="Afastar (−)" />
          <Btn size="sm" variant="ghost" icon={<Fullscreen size={16} />} onClick={() => { glide(); fit(); }} aria-label="Ver o mapa inteiro" title="Ver o mapa inteiro (0)" />
          {document.fullscreenEnabled && <Btn size="sm" variant="ghost" icon={fs ? <Minimize size={16} /> : <Maximize size={16} />} onClick={toggleFs}
            aria-label={fs ? 'Sair da tela cheia' : 'Tela cheia'} title={fs ? 'Sair da tela cheia' : 'Tela cheia'} />} {/* o iPhone não oferece tela cheia a sites */}
        </div>

        {!beside && tripPanel}

        {mode === 'scale' && pts.length === 2 && (
          <form className="atlas-scale-form" onSubmit={saveScale}>
            <span>Esse trecho mede</span>
            <input className="input input-sm" inputMode="decimal" value={units} onChange={(e) => setUnits(e.target.value)} aria-label="Medida do trecho" autoFocus size={5} />
            <input className="input input-sm" value={unitLabel} onChange={(e) => setUnitLabel(e.target.value)} aria-label="Unidade" size={6} placeholder="km" />
            <Btn size="sm" variant="primary" type="submit">Salvar escala</Btn>
            <Btn size="sm" variant="ghost" onClick={() => setPts([])}>Refazer</Btn>
          </form>
        )}

        {sel && !dragPos && W > 0 && <PinCard key={sel.id} p={sel} maps={maps} onAct={(x) => props.onAct(sel, x)} onKnown={(k) => props.onKnown(sel.id, k)} partyHere={under?.id === sel.id} />}
        {partyOpen && party && !sel && <PartyCard place={under ? pinName(under, byId, maps) : ''} onMove={() => setMode('party')} onRemove={() => { setPartyOpen(false); props.onParty(null); }} onClose={() => setPartyOpen(false)} />}
      </div>
      {beside && tripPanel && createPortal(tripPanel, beside)}
    </div>
  );
});
