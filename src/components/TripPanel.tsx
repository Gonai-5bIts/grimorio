import { useState } from 'react';
import { ChevronUp, Circle, Plus, RulerDimensionLine, Route, SlidersHorizontal, Trash2, Undo2, Users, X } from 'lucide-react';
import type { CampaignMap, Pace, Travel } from '../db/types';
import { uid, updateCampaign } from '../db/repo';
import { useCampaign } from '../lib/campaign';
import { fmtNum, parseNumber } from '../lib/format';
import { useBackLayer } from '../lib/layers';
import { saved } from '../lib/save';
import { useUI } from '../lib/store';
import { convert, DEFAULT_TRAVEL, hoursFor, niceStep, perDay, timeText, UNITS } from '../lib/travel';
import { Segmented, Slider } from './motion';
import { Btn } from './ui';

export type Trip = 'path' | 'range';
/** Parada do caminho, em px da imagem. `name`: de quem estava ali. */
export interface Stop { x: number; y: number; name?: string }
const len = (a: Stop, b: Stop) => Math.hypot(a.x - b.x, a.y - b.y);
const PACE = 'grimorio:ritmo';

/** O maior alcance que faz sentido mostrar: a diagonal do mapa, na unidade dele. */
const reach = (map: CampaignMap, W: number, H: number) => (map.scale ? (Math.hypot(W, H) / map.scale.px) * map.scale.units : 0);
/** Alcance de partida: um dia no primeiro ritmo, se couber no mapa. */
export function firstRadius(map: CampaignMap, travel: Travel | undefined, W: number, H: number): number {
  if (!map.scale) return 0;
  const t = travel ?? DEFAULT_TRAVEL; const max = reach(map, W, H); const day = perDay(t, t.paces[0], map.scale.label);
  return day && day <= max * 0.6 ? day : max / 5;
}

interface Props {
  docked: boolean; // sobre o mapa (tela cheia, celular) ou na coluna ao lado
  compact: boolean; // celular: começa numa faixa baixa, com o mapa livre para tocar
  map: CampaignMap; W: number; H: number;
  trip: Trip; setTrip: (t: Trip) => void;
  stops: Stop[]; onUndo: () => void; onClear: () => void;
  center: Stop | null; radius: number; setRadius: (r: number) => void;
  near: { id: string; name: string; at: Stop }[]; // marcadores com nome
  party: boolean; onFromParty: () => void; onMoveParty: () => void;
  onScale: () => void;
}

/** O painel de Medir: caminho com paradas e tempo, ou até onde dá para ir a partir de um ponto. */
export function TripPanel(p: Props) {
  const { map, trip, stops, center, radius } = p;
  const { campaign } = useCampaign();
  const travel = campaign.travel ?? DEFAULT_TRAVEL;
  const [paceId, setPaceId] = useState(() => { try { return localStorage.getItem(PACE) ?? ''; } catch { return ''; } });
  const [editing, setEditing] = useState(false);
  const [full, setFull] = useState(false);
  const slim = p.compact && !full;
  useBackLayer(p.compact && full, () => setFull(false));
  const pace = travel.paces.find((x) => x.id === paceId) ?? travel.paces[0];
  const pick = (id: string) => { setPaceId(id); try { localStorage.setItem(PACE, id); } catch { /* vale só agora */ } };
  const sc = map.scale;
  const toUnits = (px: number) => (sc ? (px / sc.px) * sc.units : px);
  const show = (d: number) => `${fmtNum(d)} ${sc ? sc.label : 'px'}`;
  const time = (d: number) => { const h = sc && hoursFor(d, sc.label, pace); return h === null ? null : timeText(h, travel.hours); };
  const legs = stops.slice(1).map((b, i) => ({ to: b.name ?? (i === stops.length - 2 ? 'Destino' : `Parada ${i + 1}`), d: toUnits(len(stops[i], b)) }));
  const total = legs.reduce((s, l) => s + l.d, 0);
  const fits = !!sc && convert(1, sc.label, pace.unit) !== null;

  const paces = sc && (
    <div className="trip-pace">
      <div className="row gap-sm"><span className="trip-label grow">Ritmo da viagem</span>
        <Btn size="sm" variant="ghost" icon={<SlidersHorizontal size={14} />} aria-expanded={editing} title="Mude a velocidade, crie outros ritmos e escolha quantas horas o grupo viaja por dia" onClick={() => setEditing(!editing)}>Ajustar</Btn></div>
      {editing ? <PaceEditor travel={travel} mapUnit={sc.label} close={() => setEditing(false)} /> : (
        <>
          <div className="row gap-sm wrap" role="group" aria-label="Ritmo da viagem">
            {travel.paces.map((x) => <button key={x.id} type="button" className="chip chip-btn" aria-pressed={x.id === pace.id} title={`${fmtNum(x.speed)} ${x.unit} por hora`} onClick={() => pick(x.id)}>{x.name}</button>)}
          </div>
          <p className="muted small">{fits ? `${pace.name}: ${fmtNum(pace.speed)} ${pace.unit} por hora, ${fmtNum(travel.hours)} h de viagem por dia.` : `O mapa está em "${sc.label}" e este ritmo em ${pace.unit}. Use Ajustar e diga quantos "${sc.label}" se anda por hora.`}</p>
        </>
      )}
    </div>
  );
  const needScale = (
    <div className="stack-sm"><p>Este mapa ainda não tem escala, então o Grimório não sabe a distância real nem o tempo.</p>
      <Btn size="sm" variant="primary" icon={<RulerDimensionLine size={15} />} onClick={p.onScale}>Definir escala</Btn></div>
  );

  const more = p.compact && (
    <button type="button" className="trip-more" aria-expanded={full} title={full ? 'Volta à faixa e libera o mapa' : 'Mostra o ritmo da viagem, os trechos e o alcance'} onClick={() => setFull(!full)}>{full ? 'Menos' : 'Mais'}<ChevronUp size={16} aria-hidden /></button>
  );
  if (slim) {
    const d = trip === 'range' ? (center && sc ? radius : null) : stops.length ? total : null; const t = d ? time(d) : null;
    return (
      <div className="atlas-dock trip is-slim" role="region" aria-label="Medir viagem">
        <div className="trip-line">
          <p className="trip-total grow" aria-live="polite">{d !== null ? <><strong>{show(d)}</strong>{t && <> em <strong>{t}</strong></>}{!sc && <span className="muted small"> sem escala</span>}</>
            : trip === 'range' ? (sc ? 'Alcance: toque no centro' : 'Falta a escala do mapa') : 'Toque na partida'}</p>
          {trip === 'path' && stops.length > 0 && <Btn size="sm" variant="ghost" icon={<Undo2 size={16} />} aria-label="Tirar o último ponto" title="Tira o último ponto do caminho" onClick={p.onUndo} />}
          {trip === 'path' && !stops.length && p.party && <Btn size="sm" icon={<Users size={15} />} title="Começa o caminho onde o grupo está" onClick={p.onFromParty}>Do grupo</Btn>}
          {!sc && (trip === 'range' || stops.length > 1) && <Btn size="sm" variant="primary" onClick={p.onScale}>Definir escala</Btn>}
          {more}
        </div>
        {trip === 'range' && center && sc && <RadiusSlider map={map} W={p.W} H={p.H} radius={radius} setRadius={p.setRadius} text={show(radius)} />}
      </div>
    );
  }

  return (
    <div className={p.docked ? 'atlas-dock trip' : 'trip'} role="region" aria-label="Medir viagem">
      {more && <div className="trip-line"><strong className="grow">Medir</strong>{more}</div>}
      <Segmented label="O que medir" className="labeled wide">
        <button type="button" aria-pressed={trip === 'path'} title="Some as distâncias de um caminho com quantas paradas quiser" onClick={() => p.setTrip('path')}><Route size={15} /> Caminho</button>
        <button type="button" aria-pressed={trip === 'range'} title="Veja tudo que fica até certa distância de um ponto" onClick={() => p.setTrip('range')}><Circle size={15} /> Alcance</button>
      </Segmented>

      {trip === 'path' ? (
        <>
          {stops.length === 0 ? (
            <div className="stack-sm"><p>Toque no ponto de partida e depois em cada curva ou parada da estrada.</p>
              {p.party && <Btn size="sm" icon={<Users size={15} />} onClick={p.onFromParty}>Partir de onde o grupo está</Btn>}</div>
          ) : (
            <div aria-live="polite">
              <p className="trip-total"><strong>{show(total)}</strong>{sc && fits && total > 0 && <> em <strong>{time(total)}</strong></>}</p>
              {legs.length === 0 && <p className="muted small">Agora toque no próximo ponto do caminho.</p>}
            </div>
          )}
          {legs.length > 1 && (
            <ol className="trip-legs">{legs.map((l, i) => <li key={i}><span className="grow truncate">até {l.to}</span><span>{show(l.d)}</span>{sc && fits && <span className="muted">{time(l.d)}</span>}</li>)}</ol>
          )}
          {stops.length > 0 && (
            <div className="atlas-dock-acts">
              <Btn size="sm" icon={<Undo2 size={15} />} title="Tira o último ponto do caminho" onClick={p.onUndo}>Tirar o último</Btn>
              <Btn size="sm" variant="ghost" icon={<Trash2 size={15} />} title="Apaga o caminho e começa de novo. Os marcadores não mudam." onClick={p.onClear}>Limpar</Btn>
              {stops.length > 1 && <Btn size="sm" variant="ghost" icon={<Users size={15} />} title="Põe o símbolo do grupo no fim deste caminho" onClick={p.onMoveParty}>Levar o grupo até o fim</Btn>}
            </div>
          )}
          {sc ? paces : needScale}
        </>
      ) : !sc ? needScale : (
        <Range {...p} map={map} center={center} radius={radius} travel={travel} pace={pace} time={time} show={show} toUnits={toUnits}>{paces}</Range>
      )}
    </div>
  );
}

function RadiusSlider({ map, W, H, radius, setRadius, text }: { map: CampaignMap; W: number; H: number; radius: number; setRadius: (r: number) => void; text: string }) {
  const max = reach(map, W, H); const step = niceStep(max);
  return <Slider label="Raio do alcance" min={step} max={max} step={step} value={Math.min(radius, max)} text={text} onChange={setRadius} />;
}

function Range({ map, W, H, center, radius, setRadius, near, travel, pace, time, show, toUnits, children }: Props & {
  travel: Travel; pace: Pace; time: (d: number) => string | null; show: (d: number) => string; toUnits: (px: number) => number; children: React.ReactNode;
}) {
  if (!center) return <><p>Toque no centro: de onde o grupo sai, ou onde está o perigo.</p>{children}</>;
  const max = reach(map, W, H);
  const day = perDay(travel, pace, map.scale!.label);
  const inside = near.map((n) => ({ ...n, d: toUnits(len(center, n.at)) })).filter((n) => n.d <= radius && n.d > 0).sort((a, b) => a.d - b.d);
  const t = time(radius);
  return (
    <>
      <p className="trip-total"><strong>{show(radius)}</strong>{t && <> em <strong>{t}</strong></>}</p>
      <RadiusSlider map={map} W={W} H={H} radius={radius} setRadius={setRadius} text={show(radius)} />
      {day !== null && (
        <div className="row gap-sm wrap">
          {[[0.5, 'Meio dia'], [1, '1 dia'], [2, '2 dias']].map(([n, name]) => <Btn key={name} size="sm" disabled={day * Number(n) > max} title={day * Number(n) > max ? 'Vai além deste mapa' : `Até onde se chega ${name === '1 dia' ? 'num dia' : `em ${String(name).toLowerCase()}`} de viagem`} onClick={() => setRadius(day * Number(n))}>{name}</Btn>)}
        </div>
      )}
      <div>
        <p className="trip-label">{inside.length ? `Dentro do alcance: ${inside.length}` : 'Nenhum marcador dentro do alcance'}</p>
        {inside.length > 0 && <ol className="trip-legs">{inside.slice(0, 30).map((n) => <li key={n.id}><span className="grow truncate">{n.name}</span><span>{show(n.d)}</span>{t && <span className="muted">{time(n.d)}</span>}</li>)}</ol>}
        <p className="muted small">Em linha reta: por estrada, costuma ser mais longe. Toque em outro lugar para mudar o centro.</p>
      </div>
      {children}
    </>
  );
}

interface Row { id: string; name: string; speed: string; unit: string }
function PaceEditor({ travel, mapUnit, close }: { travel: Travel; mapUnit: string; close: () => void }) {
  const { campaign } = useCampaign();
  const toast = useUI((s) => s.toast);
  const text = (n: number) => String(n).replace('.', ',');
  const [rows, setRows] = useState<Row[]>(() => travel.paces.map((x) => ({ ...x, speed: text(x.speed) })));
  const [hours, setHours] = useState(text(travel.hours));
  const set = (id: string, patch: Partial<Row>) => setRows((l) => l.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const known = convert(1, mapUnit, 'km') !== null;
  const units = (u: string) => [...new Set([...UNITS, ...(known ? [] : [mapUnit]), u])];
  const store = async (e: React.FormEvent) => {
    e.preventDefault();
    const h = parseNumber(hours);
    if (!(h > 0 && h <= 24)) { toast('As horas de viagem por dia vão de 1 a 24.', 'error'); return; }
    const paces = rows.map((r) => ({ id: r.id, name: r.name.trim(), unit: r.unit, speed: parseNumber(r.speed) }));
    if (paces.some((x) => !x.name || !(x.speed > 0 && x.speed <= 1e6))) { toast('Cada ritmo precisa de um nome e de uma velocidade maior que zero.', 'error'); return; }
    if (await saved(() => updateCampaign(campaign.id, { travel: { hours: h, paces } }))) { toast('Ritmos salvos nesta campanha.'); close(); }
  };
  return (
    <form className="pace-form" onSubmit={store}>
      <p className="muted small">Quanto se anda em uma hora. Vale para todos os mapas desta campanha.</p>
      {rows.map((r) => (
        <div key={r.id} className="pace-row">
          <input className="input input-sm" value={r.name} maxLength={30} placeholder="Nome" aria-label="Nome do ritmo" onChange={(e) => set(r.id, { name: e.target.value })} />
          <input className="input input-sm" inputMode="decimal" value={r.speed} aria-label={`Velocidade de ${r.name || 'ritmo novo'}, por hora`} onChange={(e) => set(r.id, { speed: e.target.value })} />
          <select className="input input-sm" value={r.unit} aria-label={`Unidade de ${r.name || 'ritmo novo'}`} onChange={(e) => set(r.id, { unit: e.target.value })}>{units(r.unit).map((u) => <option key={u} value={u}>{u}/h</option>)}</select>
          <button type="button" className="atlas-dock-x" disabled={rows.length === 1} aria-label={`Tirar ${r.name || 'ritmo'}`} title={rows.length === 1 ? 'É preciso ter pelo menos um ritmo' : 'Tirar da lista'} onClick={() => setRows((l) => l.filter((x) => x.id !== r.id))}><X size={15} /></button>
        </div>
      ))}
      <Btn size="sm" variant="ghost" icon={<Plus size={14} />} disabled={rows.length >= 12} onClick={() => setRows((l) => [...l, { id: uid(), name: '', speed: '', unit: known ? 'km' : mapUnit }])}>Novo ritmo</Btn>
      <label className="pace-hours">Horas de viagem por dia <input className="input input-sm" inputMode="decimal" size={3} value={hours} onChange={(e) => setHours(e.target.value)} /></label>
      <div className="atlas-dock-acts"><Btn size="sm" variant="primary" type="submit">Salvar ritmos</Btn><Btn size="sm" variant="ghost" onClick={close}>Cancelar</Btn></div>
    </form>
  );
}
