import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { Entity, EntityKind, Id } from '../db/types';
import { useCampaign } from '../lib/campaign';
import { KINDS, KIND_ORDER } from '../lib/kinds';
import { Avatar } from './ui';
import { norm, normed } from '../lib/search';

/** Busca e escolhe um elemento da campanha. */
export function EntityPicker({
  onPick, exclude = [], kinds, autoFocus = true, placeholder = 'Buscar elemento…',
}: { onPick: (e: Entity) => void; exclude?: Id[]; kinds?: EntityKind[]; autoFocus?: boolean; placeholder?: string }) {
  const { entities } = useCampaign();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<EntityKind | ''>('');
  const [hi, setHi] = useState(0);
  const list = useMemo(() => {
    const nq = norm(q);
    return entities
      .filter((e) => !exclude.includes(e.id) && (!kinds || kinds.includes(e.kind)) && (!kind || e.kind === kind))
      .filter((e) => { if (!nq) return true; const x = normed(e); return x.name.includes(nq) || x.tags.some((t) => t.includes(nq)); })
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 8);
  }, [entities, q, kind, exclude, kinds]);
  return (
    <div className="picker">
      <div className="picker-bar">
        <Search size={15} aria-hidden />
        <input
          className="picker-input" autoFocus={autoFocus} value={q} placeholder={placeholder}
          onChange={(e) => { setQ(e.target.value); setHi(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, list.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
            if (e.key === 'Enter' && list[hi]) { e.preventDefault(); onPick(list[hi]); }
          }}
        />
        {!kinds && (
          <select className="picker-kind" value={kind} onChange={(e) => setKind(e.target.value as EntityKind | '')} aria-label="Filtrar tipo">
            <option value="">Todos</option>
            {KIND_ORDER.map((k) => <option key={k} value={k}>{KINDS[k].plural}</option>)}
          </select>
        )}
      </div>
      <ul className="picker-list" role="listbox">
        {list.map((e, i) => (
          <li key={e.id}>
            <button type="button" className={`picker-item ${i === hi ? 'hi' : ''}`} onMouseEnter={() => setHi(i)} onClick={() => onPick(e)}>
              <Avatar e={e} size={24} />
              <span className="grow">{e.name}</span>
              <span className="muted small">{KINDS[e.kind].label}</span>
            </button>
          </li>
        ))}
        {!list.length && <li className="muted small pad">Nada encontrado.</li>}
      </ul>
    </div>
  );
}
