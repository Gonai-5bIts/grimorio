import { ExternalLink, Link2, Map as MapIcon, Network, Pencil, Plus, Users, X } from 'lucide-react';
import type { CampaignMap, MapPin, PinKnown } from '../db/types';
import { useCampaign, useResolve } from '../lib/campaign';
import { KINDS } from '../lib/kinds';
import { Markdown } from '../lib/markdown';
import { pinTitle } from '../lib/pins';
import { useUI } from '../lib/store';
import { PinBadge } from './PinBadge';
import { KnownPicker } from './PinKnown';
import { Btn } from './ui';

export type PinAction = 'ficha' | 'mental' | 'mapa' | 'editar' | 'ligar' | 'criar' | 'grupo' | 'fechar';

/** Cartão do marcador escolhido, preso na base do mapa para não tapar o desenho. */
export function PinCard({ p, maps, onAct, onKnown, partyHere }: {
  p: MapPin; maps: CampaignMap[]; onAct: (a: PinAction) => void; onKnown: (k: PinKnown | undefined) => void; partyHere: boolean;
}) {
  const { byId } = useCampaign();
  const openEntity = useUI((s) => s.openEntity);
  const resolve = useResolve();
  const e = p.entityId ? byId.get(p.entityId) : undefined;
  const target = p.mapId ? maps.find((m) => m.id === p.mapId) : undefined;
  const title = pinTitle(p, byId, maps);
  const kind = [e && KINDS[e.kind].label, e?.category !== (e && KINDS[e.kind].label) && e?.category, e && p.label.trim() && e.name !== p.label.trim() && e.name].filter(Boolean).join(', ');
  const text = p.note.trim() || e?.summary.trim();
  return (
    <div className="atlas-dock" role="dialog" aria-label={title}>
      <div className="row gap-sm">
        <PinBadge p={p} e={e} size={26} />
        <div className="grow atlas-dock-title"><strong className="truncate">{title}</strong><span className="muted small truncate">{kind || (target ? `Leva ao mapa ${target.name}` : 'Ponto solto')}</span></div>
        <button type="button" className="atlas-dock-x" onClick={() => onAct('fechar')} aria-label="Fechar" title="Fechar (Esc)"><X size={16} /></button>
      </div>
      {text && <div className="atlas-dock-note"><Markdown text={text} resolve={resolve} open={(x) => openEntity(x.id)} /></div>}
      {!e && !target && <p className="small muted">Ligue este ponto a alguém ou algo da campanha para abrir a ficha e ver as ligações dele no mapa mental.</p>}
      <KnownPicker value={p.known} onChange={onKnown} />
      <div className="atlas-dock-acts">
        {e && <Btn size="sm" variant="primary" icon={<ExternalLink size={15} />} onClick={() => onAct('ficha')}>Abrir ficha</Btn>}
        {e && <Btn size="sm" icon={<Network size={15} />} onClick={() => onAct('mental')}>Ver no mapa mental</Btn>}
        {target && <Btn size="sm" variant={e ? 'subtle' : 'primary'} icon={<MapIcon size={15} />} onClick={() => onAct('mapa')}>Entrar no mapa</Btn>}
        {!e && <Btn size="sm" variant={target ? 'subtle' : 'primary'} icon={<Link2 size={15} />} onClick={() => onAct('ligar')}>Ligar à campanha</Btn>}
        {!e && !target && <Btn size="sm" icon={<Plus size={15} />} onClick={() => onAct('criar')}>Criar elemento</Btn>}
        {partyHere ? <span className="atlas-here"><Users size={14} /> O grupo está aqui</span>
          : <Btn size="sm" variant="ghost" icon={<Users size={15} />} onClick={() => onAct('grupo')} title="Marca que o grupo está neste ponto">Grupo aqui</Btn>}
        <Btn size="sm" variant="ghost" icon={<Pencil size={15} />} onClick={() => onAct('editar')}>Editar</Btn>
      </div>
    </div>
  );
}
