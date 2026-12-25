import type { CSSProperties } from 'react';
import { MapPin as PinIcon, MapPinOff, Users, X } from 'lucide-react';
import { Btn } from './ui';

/** Onde o grupo está. Em cima de um marcador, fica ao lado dele para os dois aparecerem. */
export function PartyToken({ x, y, beside, sel }: { x: number; y: number; beside: boolean; sel: boolean }) {
  return (
    <button type="button" className={`atlas-party ${sel ? 'sel' : ''}`} aria-label="O grupo está aqui" title="O grupo está aqui"
      style={{ left: `${x * 100}%`, top: `${y * 100}%`, '--dx': beside ? '-36px' : '0px', '--dy': beside ? '-14px' : '0px' } as CSSProperties}>
      <span key={`${x}:${y}`} className="party-face"><Users size={19} strokeWidth={2.4} /></span>
    </button>
  );
}

export function PartyCard({ place, onMove, onRemove, onClose }: { place: string; onMove: () => void; onRemove: () => void; onClose: () => void }) {
  return (
    <div className="atlas-dock" role="dialog" aria-label="O grupo está aqui">
      <div className="row gap-sm">
        <span className="party-face still"><Users size={16} strokeWidth={2.4} /></span>
        <div className="grow atlas-dock-title"><strong className="truncate">O grupo está aqui</strong><span className="muted small truncate">{place || 'Mova quando a viagem continuar'}</span></div>
        <button type="button" className="atlas-dock-x" onClick={onClose} aria-label="Fechar" title="Fechar (Esc)"><X size={16} /></button>
      </div>
      <div className="atlas-dock-acts">
        <Btn size="sm" variant="primary" icon={<PinIcon size={15} />} onClick={onMove}>Mover o grupo</Btn>
        <Btn size="sm" variant="ghost" icon={<MapPinOff size={15} />} onClick={onRemove}>Tirar do mapa</Btn>
      </div>
    </div>
  );
}
