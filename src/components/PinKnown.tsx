import type { PinKnown } from '../db/types';
import { KNOWN } from '../lib/pins';

/** Selo pequeno no canto do marcador: símbolo, não só cor. */
export function KnownMark({ known }: { known?: PinKnown }) {
  const k = KNOWN.find((x) => x.id === known);
  return k ? <span key={k.id} className={`known-mark is-${k.id}`} aria-hidden><k.icon size={10} strokeWidth={2.6} /></span> : null;
}

/** Um toque anota; tocar de novo no mesmo limpa. */
export function KnownPicker({ value, onChange }: { value?: PinKnown; onChange: (v: PinKnown | undefined) => void }) {
  return (
    <div className="known-row" role="group" aria-label="O que o grupo sabe deste ponto">
      {KNOWN.map((k) => (
        <button key={k.id} type="button" className={`known-btn is-${k.id}`} aria-pressed={value === k.id} aria-label={k.label} title={value === k.id ? 'Toque de novo para limpar' : k.label}
          onClick={() => onChange(value === k.id ? undefined : k.id)}><k.icon size={15} aria-hidden /><span>{k.short}</span></button>
      ))}
    </div>
  );
}
