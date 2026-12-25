import { memo, useEffect, useId, useState, type CSSProperties } from 'react';
import { Flag, Map as MapIcon, Star, type LucideIcon } from 'lucide-react';
import type { Entity, MapPin, PinShape } from '../db/types';
import { KINDS } from '../lib/kinds';
import { ICONS, inkFor, pinPx } from '../lib/pins';
import '../maps.css';

// Cada formato num quadro de 32 x 32 e o meio dele, onde entra o ícone. As pontas batem com pinCenter (lib/pins.ts).
const PATHS: Record<Exclude<PinShape, 'icone'>, { d: string; cx: number; cy: number }> = {
  alfinete: { d: 'M16 31.4C13 27 4.2 20.6 4.2 13a11.8 11.8 0 0 1 23.6 0C27.8 20.6 19 27 16 31.4Z', cx: 16, cy: 13 },
  circulo: { d: 'M16 1.6a14.4 14.4 0 1 1 0 28.8a14.4 14.4 0 1 1 0-28.8Z', cx: 16, cy: 16 },
  escudo: { d: 'M16 1.6C19.6 4 23.6 5 28.4 5v10.6c0 7.4-5 12.2-12.4 14.8C8.6 27.800 3.600 23 3.600 15.600V5C8.400 5 12.400 4 16 1.600Z', cx: 16, cy: 15.4 },
  losango: { d: 'M16 1.4 30.600 16 16 30.600 1.400 16Z', cx: 16, cy: 16 },
  bandeira: { d: 'M5.800 2.400H30.400L26.400 11.600L30.400 20.800H5.800Z', cx: 16.8, cy: 11.5 },
};

/** Miniatura em memória: muitas fotos de ficha no tamanho cheio pesariam no celular. */
const thumbs = new Map<string, string>();
function useThumb(src: string): string {
  const key = src && `${src.length}:${src.slice(-80)}`;
  const [, redraw] = useState(0);
  useEffect(() => {
    if (src.length < 24_000 || thumbs.has(key)) return;
    let on = true;
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.naturalWidth, img.naturalHeight); if (!s) return;
      const c = document.createElement('canvas'); c.width = c.height = 96;
      c.getContext('2d')!.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 96, 96);
      thumbs.set(key, c.toDataURL('image/webp', 0.85));
      if (on) redraw((n) => n + 1);
    };
    img.src = src;
    return () => { on = false; };
  }, [src, key]);
  return thumbs.get(key) ?? src;
}

/** O desenho do marcador: formato, cor e o que vai no meio (foto, texto, ícone escolhido ou o do elemento ligado). */
export const PinBadge = memo(function PinBadge({ p, e, size }: { p: Pick<MapPin, 'color' | 'look' | 'mapId'>; e?: Entity; size?: number }) {
  const clip = useId();
  const px = size ?? pinPx(p);
  const shape = p.look?.shape ?? 'circulo';
  const photo = useThumb((p.look?.photo && e?.image) || '');
  const form = shape === 'icone' ? (photo ? PATHS.circulo : null) : PATHS[shape];
  const Auto: LucideIcon = e ? KINDS[e.kind].icon : p.mapId ? MapIcon : shape === 'bandeira' ? Star : Flag;
  const Icon = (p.look?.icon && ICONS[p.look.icon]?.icon) || Auto;
  const ic = Math.round(px * (form ? (shape === 'alfinete' || shape === 'bandeira' ? 0.42 : 0.5) : 1));
  const text = !photo && p.look?.text;
  return (
    <span className={`pin-badge ${form ? '' : 'solo'}`} aria-hidden
      style={{ width: px, height: px, '--pc': p.color, '--ink': inkFor(p.color), '--cx': `${((form?.cx ?? 16) / 32) * 100}%`, '--cy': `${((form?.cy ?? 16) / 32) * 100}%` } as CSSProperties}>
      {form && (
        <svg viewBox="0 0 32 32">
          {shape === 'bandeira' && <path d="M5.800 1.600V30.800" className="pin-pole" />}
          <path d={form.d} className="pin-shade" />
          <path d={form.d} className="pin-form" />
          {photo && (
            <>
              <clipPath id={clip}><path d={form.d} /></clipPath>
              <image href={photo} x={form.cx - 15} y={form.cy - 15} width="30" height="30" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${clip})`} />
              <path d={form.d} className="pin-frame" />
            </>
          )}
        </svg>
      )}
      {!photo && (
        <span className="pin-mid">
          {text ? <b style={{ fontSize: Math.round(px * (text.length > 2 ? 0.32 : text.length > 1 ? 0.4 : 0.5)) }}>{text}</b> : (
            <>{!form && <Icon size={ic} strokeWidth={4.4} className="pin-halo" />}<Icon size={ic} strokeWidth={form ? 2.2 : 2.1} /></>
          )}
        </span>
      )}
    </span>
  );
});
