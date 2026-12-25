import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Copy, Link2, Map as MapIcon, Palette, Plus, Trash2, X } from 'lucide-react';
import type { CampaignMap, Entity, EntityKind, MapPin, PinLook } from '../db/types';
import { createEntity } from '../db/repo';
import { useCampaign, useLinkSuggest } from '../lib/campaign';
import { hasKeyboard } from '../lib/device';
import { KINDS, KIND_ORDER } from '../lib/kinds';
import { DEFAULT_BRUSH, type Brush } from '../lib/pins';
import { save } from '../lib/save';
import { useUI } from '../lib/store';
import { EntityPicker } from './EntityPicker';
import { HoldBtn } from './motion';
import { PinBadge } from './PinBadge';
import { PinLookEditor } from './PinLookEditor';
import { AutoText, Avatar, Btn } from './ui';

export function PinEditor({ p, m, maps, start, fresh, onChange, onLook, onBrush, onDelete, onDuplicate, onClose, onCreateMap }: {
  p: MapPin; m: CampaignMap; maps: CampaignMap[]; start: 'ligar' | 'criar' | null; fresh: boolean;
  onChange: (patch: Partial<MapPin>) => void; onLook: (color: string | null, look: (cur: PinLook) => PinLook) => void; onBrush: (b: Brush) => void;
  onDelete: () => void; onDuplicate: () => void; onClose: () => void; onCreateMap: () => void;
}) {
  const { byId } = useCampaign();
  const suggest = useLinkSuggest();
  const openEntity = useUI((s) => s.openEntity);
  const e = p.entityId ? byId.get(p.entityId) : undefined;
  const [linking, setLinking] = useState<'ligar' | 'criar' | null>(start ?? (fresh && !e ? 'ligar' : null));
  const [looks, setLooks] = useState(false);
  const box = useRef<HTMLElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const others = maps.filter((x) => x.id !== m.id).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  // local ligado que já tem mapa próprio: sugere a ligação
  const locMap = e?.kind === 'location' && !p.mapId ? others.find((x) => x.locationId === e.id) : undefined;
  const link = (x: Entity) => {
    // marcador ainda com a cara de fábrica assume a cor do tipo; aparência escolhida à mão fica
    const plain = p.color === DEFAULT_BRUSH.color && !p.look?.icon && !p.look?.text;
    onChange({ entityId: x.id, ...(plain ? { color: KINDS[x.kind].color } : {}), ...(p.label.trim() === x.name ? { label: '' } : {}) });
    setLinking(null);
  };
  return (
    <section ref={box} className="atlas-pin-editor" aria-label="Editar marcador">
      <div className="block-head">
        <h4><PinBadge p={p} e={e} size={24} /> Marcador</h4>
        <Btn size="sm" variant="ghost" icon={<X size={14} />} onClick={onClose} aria-label="Fechar edição do marcador" title="Fechar" />
      </div>

      <AutoText label="Nome" value={p.label} saveKey={`${m.id}:pin:${p.id}:label`} onCommit={(label) => onChange({ label })}
        placeholder={e ? `${e.name} (o nome da ficha)` : (p.mapId && maps.find((x) => x.id === p.mapId)?.name) || 'Ex.: Ponte quebrada'} autoFocus={fresh && !e && !start && hasKeyboard()} />

      <div className="field">
        <label>Ligado a</label>
        {e && !linking ? (
          <div className="row gap-sm">
            <button type="button" className="atlas-entity" onClick={() => openEntity(e.id)} title="Abrir ficha"><Avatar e={e} size={22} /><span className="truncate">{e.name}</span></button>
            <Btn size="sm" variant="ghost" onClick={() => setLinking('ligar')}>Trocar</Btn>
            <Btn size="sm" variant="ghost" icon={<X size={14} />} onClick={() => onChange({ entityId: null })} aria-label="Desligar elemento" title="Desligar elemento" />
          </div>
        ) : linking === 'criar' ? (
          <CreateLinked name={p.label.trim()} onDone={link} onCancel={() => setLinking(null)} />
        ) : linking ? (
          <div className="stack">
            <EntityPicker autoFocus={start === 'ligar' && hasKeyboard()} onPick={link} placeholder="Quem ou o que está aqui?" />
            <div className="row gap-sm"><Btn size="sm" icon={<Plus size={14} />} onClick={() => setLinking('criar')}>Criar elemento</Btn><Btn size="sm" variant="ghost" onClick={() => setLinking(null)}>{e ? 'Cancelar' : 'Deixar solto'}</Btn></div>
          </div>
        ) : (
          <div className="row gap-sm wrap">
            <Btn size="sm" icon={<Link2 size={14} />} onClick={() => setLinking('ligar')}>Ligar à campanha</Btn>
            <Btn size="sm" variant="ghost" icon={<Plus size={14} />} onClick={() => setLinking('criar')}>Criar elemento</Btn>
          </div>
        )}
      </div>

      <div className="field">
        <button type="button" className="look-toggle" aria-expanded={looks} onClick={() => setLooks(!looks)}><Palette size={15} /><span className="grow">Aparência</span><PinBadge p={p} e={e} size={24} /><ChevronDown size={14} /></button>
        {looks && <PinLookEditor p={p} e={e} onChange={onLook} onBrush={onBrush} />}
      </div>

      <div className="field">
        <label htmlFor={`pm-${p.id}`}>Leva ao mapa</label>
        <div className="row gap-sm">
          <select id={`pm-${p.id}`} className="input grow" value={p.mapId ?? ''} onChange={(ev) => onChange({ mapId: ev.target.value || null })}>
            <option value="">— nenhum —</option>
            {others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          {!p.mapId && <Btn size="sm" variant="ghost" icon={<Plus size={14} />} onClick={onCreateMap} title="Cria um mapa novo (ex.: a cidade deste ponto) e liga a este marcador">Novo</Btn>}
        </div>
        {locMap && <Btn size="sm" variant="ghost" icon={<MapIcon size={14} />} onClick={() => onChange({ mapId: locMap.id })}>Ligar ao mapa "{locMap.name}"</Btn>}
      </div>

      <AutoText label="Nota" multiline rows={2} value={p.note} saveKey={`${m.id}:pin:${p.id}:note`} onCommit={(note) => onChange({ note })} suggest={suggest} placeholder="O que há aqui, quem guarda, perigo… Digite [[ para citar um elemento." />
      <div className="row gap-sm wrap">
        <HoldBtn size="sm" variant="danger" icon={<Trash2 size={14} />} onConfirm={onDelete} hint="Segure o botão para excluir o marcador.">Excluir</HoldBtn>
        <Btn size="sm" variant="ghost" icon={<Copy size={14} />} onClick={onDuplicate} title="Cria outro igual ao lado; se tiver número, segue a contagem">Duplicar</Btn>
        <span className="grow" />
        <Btn size="sm" variant="primary" onClick={onClose}>Pronto</Btn>
      </div>
    </section>
  );
}

/** Cria o elemento que falta sem sair do mapa: um ponto solto passa a fazer parte da campanha. */
function CreateLinked({ name: initial, onDone, onCancel }: { name: string; onDone: (e: Entity) => void; onCancel: () => void }) {
  const { campaign } = useCampaign();
  const toast = useUI((s) => s.toast);
  const [name, setName] = useState(initial);
  const [kind, setKind] = useState<EntityKind>('location');
  const create = async () => {
    const e = await save(() => createEntity(campaign.id, kind, { name: name.trim() }));
    if (e) { onDone(e); toast(`"${e.name}" criado e ligado ao marcador.`); }
  };
  return (
    <form className="stack" onSubmit={(ev) => { ev.preventDefault(); if (name.trim()) void create(); }}>
      <div className="row gap-sm">
        <input className="input grow" autoFocus value={name} onChange={(ev) => setName(ev.target.value)} placeholder="Nome" aria-label="Nome do novo elemento" />
        <select className="input auto" value={kind} onChange={(ev) => setKind(ev.target.value as EntityKind)} aria-label="Tipo do novo elemento">{KIND_ORDER.map((k) => <option key={k} value={k}>{KINDS[k].label}</option>)}</select>
      </div>
      <div className="row gap-sm"><Btn size="sm" type="submit" variant="primary" disabled={!name.trim()}>Criar e ligar</Btn><Btn size="sm" variant="ghost" onClick={onCancel}>Cancelar</Btn></div>
    </form>
  );
}
