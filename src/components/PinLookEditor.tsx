import { useMemo, useState } from 'react';
import { Bookmark, Brush as BrushIcon, Check, Search, X } from 'lucide-react';
import type { Entity, MapPin, PinLook, PinStyle } from '../db/types';
import { uid, updateCampaign } from '../db/repo';
import { useCampaign } from '../lib/campaign';
import { KINDS } from '../lib/kinds';
import { ICON_GROUPS, ICONS, PIN_COLORS, PRESETS, SHAPES, SIZES, type Brush } from '../lib/pins';
import { saved } from '../lib/save';
import { norm } from '../lib/search';
import { useUI } from '../lib/store';
import { HoldBtn, Segmented } from './motion';
import { PinBadge } from './PinBadge';
import { Btn } from './ui';

const sameLook = (a: Brush, b: Brush) => a.color === b.color && JSON.stringify(Object.entries(a.look).sort()) === JSON.stringify(Object.entries(b.look).sort());

/** Fileira de modelos (prontos e salvos): um toque muda formato, ícone e cor. */
export function StyleRow({ value, onPick, e, auto }: { value: Brush; onPick: (b: Brush, name: string) => void; e?: Entity; auto?: Brush }) {
  const { campaign } = useCampaign();
  const mine = campaign.pinStyles ?? [];
  const chip = (s: PinStyle) => (
    <button key={s.id} type="button" className="style-chip" aria-pressed={sameLook(value, s)} onClick={() => onPick({ color: s.color, look: s.look }, s.name)}>
      <PinBadge p={{ color: s.color, look: s.look, mapId: null }} e={e} size={26} /><span>{s.name}</span>
    </button>
  );
  return (
    <div className="style-row" role="group" aria-label="Modelos de marcador">
      {auto && chip({ id: 'auto', name: 'Automático', ...auto })}
      {mine.map(chip)}{PRESETS.map(chip)}
    </div>
  );
}

type Middle = 'auto' | 'icone' | 'texto' | 'foto';

/** Aparência do marcador: a mudança aparece na hora, no próprio mapa. */
export function PinLookEditor({ p, e, onChange, onBrush }: {
  p: MapPin; e?: Entity; onChange: (color: string | null, look: (cur: PinLook) => PinLook) => void; onBrush: (b: Brush) => void;
}) {
  const { campaign } = useCampaign();
  const toast = useUI((s) => s.toast);
  const look = p.look ?? {};
  const given: Middle = look.photo ? 'foto' : look.text ? 'texto' : look.icon ? 'icone' : 'auto';
  const [picked, setPicked] = useState<Middle | null>(null); // aberto, mas ainda sem escolha feita
  const middle = picked ?? given;
  const [q, setQ] = useState('');
  const [name, setName] = useState<string | null>(null);
  const mine = campaign.pinStyles ?? [];
  const set = (patch: Partial<PinLook>) => onChange(null, (cur) => ({ ...cur, ...patch }));
  const center = (m: Middle) => {
    setPicked(m === 'icone' || m === 'texto' ? m : null);
    if (m === 'auto') set({ icon: undefined, text: undefined, photo: undefined });
    if (m === 'foto') set({ photo: true, text: undefined });
    if (m === 'icone') set({ photo: undefined, text: undefined });
    if (m === 'texto') set({ photo: undefined });
  };
  const nq = norm(q.trim());
  const groups = useMemo(() => ICON_GROUPS.map((g) => ({ ...g, list: Object.entries(g.icons).filter(([k, i]) => !nq || norm(`${k} ${i.label} ${i.words ?? ''} ${g.label}`).includes(nq)) })).filter((g) => g.list.length), [nq]);
  const save = async () => {
    const n = name?.trim(); if (!n) return;
    const s: PinStyle = { id: uid(), name: n.slice(0, 40), color: p.color, look };
    if (await saved(() => updateCampaign(campaign.id, (c) => ({ pinStyles: [...(c.pinStyles ?? []), s].slice(-60) })))) { setName(null); toast(`Modelo "${s.name}" salvo. Ele aparece ao marcar e ao editar.`); }
  };

  return (
    <div className="look-editor">
      <StyleRow value={{ color: p.color, look }} e={e} onPick={(b) => { setPicked(null); onChange(b.color, () => b.look); }} />

      <div className="field"><label>Formato</label>
        <div className="shape-row" role="group" aria-label="Formato">
          {SHAPES.map((s) => (
            <button key={s.id} type="button" className="shape-btn" aria-pressed={(look.shape ?? 'circulo') === s.id} aria-label={s.label} title={s.label} onClick={() => set({ shape: s.id })}>
              <PinBadge p={{ ...p, look: { ...look, shape: s.id } }} e={e} size={28} />
            </button>
          ))}
        </div>
      </div>

      <div className="field"><label>No meio</label>
        <Segmented className="labeled wide" label="O que vai no meio">
          <button type="button" aria-pressed={middle === 'auto'} onClick={() => center('auto')} title={e ? 'O ícone do elemento ligado' : 'Muda sozinho ao ligar a algo'}>Automático</button>
          <button type="button" aria-pressed={middle === 'icone'} onClick={() => center('icone')}>Ícone</button>
          <button type="button" aria-pressed={middle === 'texto'} onClick={() => center('texto')}>Texto</button>
          {e?.image && <button type="button" aria-pressed={middle === 'foto'} onClick={() => center('foto')}>Foto</button>}
        </Segmented>
        {middle === 'texto' && (
          <input className="input look-text" value={look.text ?? ''} maxLength={3} placeholder="Ex.: 1, A, B2" aria-label="Texto do marcador, até 3 letras ou números"
            onChange={(ev) => { setPicked('texto'); set({ text: ev.target.value.trim() || undefined }); }} />
        )}
        {middle === 'icone' && (
          <div className="icon-box">
            <div className="atlas-search"><Search size={14} aria-hidden /><input className="input input-sm" value={q} onChange={(ev) => setQ(ev.target.value)} placeholder={`Buscar em ${Object.keys(ICONS).length} ícones…`} aria-label="Buscar ícone" /></div>
            <div className="icon-groups">
              {groups.map((g) => (
                <div key={g.label} role="group" aria-label={g.label}><p className="muted small">{g.label}</p>
                  <div className="icon-grid">
                    {g.list.map(([k, i]) => { const I = i.icon; return <button key={k} type="button" aria-pressed={look.icon === k} aria-label={i.label} title={i.label} onClick={() => { setPicked(null); set({ icon: k, text: undefined, photo: undefined }); }}><I size={18} /></button>; })}
                  </div>
                </div>
              ))}
              {!groups.length && <p className="muted small">Nenhum ícone com esse nome.</p>}
            </div>
          </div>
        )}
      </div>

      <div className="field"><label>Cor</label>
        <div className="atlas-colors" role="group" aria-label="Cor do marcador">
          {PIN_COLORS.map((c) => <button key={c.hex} type="button" className="atlas-swatch" style={{ background: c.hex }} aria-pressed={p.color === c.hex} aria-label={c.label} title={c.label} onClick={() => onChange(c.hex, (l) => l)} />)}
          <label className="atlas-swatch free" title="Outra cor"><input type="color" value={p.color} aria-label="Outra cor" onChange={(ev) => onChange(ev.target.value, (l) => l)} /></label>
          {e && <Btn size="sm" variant="ghost" aria-pressed={p.color === KINDS[e.kind].color} onClick={() => onChange(KINDS[e.kind].color, (l) => l)}>Cor do tipo</Btn>}
        </div>
      </div>

      <div className="field"><label>Tamanho</label>
        <Segmented className="labeled wide" label="Tamanho">
          {SIZES.map((s) => <button key={s.id} type="button" aria-pressed={(look.size ?? 'm') === s.id} onClick={() => set({ size: s.id })}>{s.label}</button>)}
        </Segmented>
      </div>

      {name === null ? (
        <div className="row gap-sm wrap">
          <Btn size="sm" icon={<BrushIcon size={14} />} onClick={() => { onBrush({ color: p.color, look }); toast('Os próximos marcadores nascem assim.'); }}>Usar nos próximos</Btn>
          <Btn size="sm" icon={<Bookmark size={14} />} onClick={() => setName('')}>Salvar como modelo</Btn>
        </div>
      ) : (
        <form className="row gap-sm" onSubmit={(ev) => { ev.preventDefault(); void save(); }}>
          <input className="input input-sm grow" autoFocus value={name} maxLength={40} onChange={(ev) => setName(ev.target.value)} placeholder="Nome do modelo" aria-label="Nome do modelo" />
          <Btn size="sm" type="submit" variant="primary" icon={<Check size={14} />} disabled={!name.trim()} aria-label="Salvar modelo" title="Salvar modelo" />
          <Btn size="sm" variant="ghost" icon={<X size={14} />} onClick={() => setName(null)} aria-label="Cancelar" title="Cancelar" />
        </form>
      )}
      {mine.length > 0 && (
        <details className="my-styles"><summary>Seus modelos ({mine.length})</summary>
          <ul>{mine.map((s) => (
            <li key={s.id} className="row gap-sm"><PinBadge p={{ color: s.color, look: s.look, mapId: null }} size={22} /><span className="grow truncate">{s.name}</span>
              <HoldBtn size="sm" variant="ghost" icon={<X size={14} />} aria-label={`Excluir modelo ${s.name} (segure)`} title="Excluir modelo" hint={`Segure para excluir o modelo "${s.name}". Os marcadores que já usam continuam iguais.`}
                onConfirm={() => saved(() => updateCampaign(campaign.id, (c) => ({ pinStyles: (c.pinStyles ?? []).filter((x) => x.id !== s.id) })))} /></li>
          ))}</ul>
        </details>
      )}
    </div>
  );
}
