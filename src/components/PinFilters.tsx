import type { CSSProperties } from 'react';
import type { CampaignMap } from '../db/types';
import { useCampaign } from '../lib/campaign';
import { KINDS, KIND_ORDER } from '../lib/kinds';
import { KNOWN, type PinFilter } from '../lib/pins';

const flip = <T,>(l: T[], v: T) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]);

/** "Mostrar só": oferece apenas o que existe neste mapa, com a contagem de cada um. */
export function PinFilters({ map, filter, onFilter }: { map: CampaignMap; filter: PinFilter; onFilter: (f: PinFilter) => void }) {
  const { byId } = useCampaign();
  const rows = map.pins.map((p) => ({ p, e: p.entityId ? byId.get(p.entityId) : undefined }));
  const n = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length;
  // uma opção ligada continua à vista mesmo se esvaziar, para dar para desligar
  const kinds = [...KIND_ORDER.map((k) => ({ id: k as PinFilter['kinds'][number], label: KINDS[k].plural, color: KINDS[k].color, n: n((r) => r.e?.kind === k) })),
    { id: 'solto' as const, label: 'Sem ligação', color: 'var(--muted)', n: n((r) => !r.e) }].filter((k) => k.n || filter.kinds.includes(k.id));
  const known = [...KNOWN.map((k) => ({ id: k.id as PinFilter['known'][number], label: k.short, n: n((r) => r.p.known === k.id) })),
    { id: 'nada' as const, label: 'Sem anotação', n: n((r) => !r.p.known) }].filter((k) => k.n || filter.known.includes(k.id));
  const tags = [...new Set([...rows.flatMap((r) => r.e?.tags ?? []), ...(filter.tag ? [filter.tag] : [])])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  if (kinds.length < 2 && known.length < 2 && !tags.length) return null;
  return (
    <>
      {kinds.length > 1 && <div className="field"><label>Mostrar só</label><div className="chip-list">{kinds.map((k) => (
        <button key={k.id} type="button" className="chip chip-btn pick" aria-pressed={filter.kinds.includes(k.id)} style={{ '--k': k.color } as CSSProperties} onClick={() => onFilter({ ...filter, kinds: flip(filter.kinds, k.id) })}>{k.label} {k.n}</button>
      ))}</div></div>}
      {known.length > 1 && <div className="field"><label>O que o grupo sabe</label><div className="chip-list">{known.map((k) => (
        <button key={k.id} type="button" className="chip chip-btn pick" aria-pressed={filter.known.includes(k.id)} style={{ '--k': 'var(--accent)' } as CSSProperties} onClick={() => onFilter({ ...filter, known: flip(filter.known, k.id) })}>{k.label} {k.n}</button>
      ))}</div></div>}
      {tags.length > 0 && <div className="field"><label htmlFor="pin-tag">Etiqueta</label>
        <select id="pin-tag" className="input input-sm" value={filter.tag} onChange={(e) => onFilter({ ...filter, tag: e.target.value })}><option value="">Todas</option>{tags.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>}
    </>
  );
}
