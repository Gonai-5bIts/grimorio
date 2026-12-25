import { useMemo, useState } from 'react';
import { ListPlus, MapPinPlus, Search } from 'lucide-react';
import type { CampaignMap, Entity, EntityKind, Id } from '../db/types';
import { useCampaign } from '../lib/campaign';
import { KINDS, KIND_ORDER } from '../lib/kinds';
import { norm } from '../lib/search';
import { Avatar, Btn } from './ui';

/** Quem da campanha ainda não tem marcador neste mapa. Escolher um liga a ferramenta Marcar já apontada para ele. */
export function OffMap({ m, onPlace }: { m: CampaignMap; onPlace: (ids: Id[], series: boolean) => void }) {
  const { entities } = useCampaign();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<EntityKind | null>(null);
  const [q, setQ] = useState('');
  const off = useMemo(() => {
    const here = new Set(m.pins.map((p) => p.entityId));
    return entities.filter((e) => e.id !== m.locationId && !here.has(e.id)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
  }, [entities, m.pins, m.locationId]);
  const count = (k: EntityKind) => off.filter((e) => e.kind === k).length;
  const kinds = KIND_ORDER.filter((k) => count(k));
  // começa pelos locais, o que mais vai em mapa; se o tipo esvaziar, passa ao próximo
  const kind = picked && kinds.includes(picked) ? picked : kinds.includes('location') ? 'location' : kinds[0];
  const nq = norm(q.trim());
  const rows: Entity[] = off.filter((e) => (nq ? norm(e.name).includes(nq) : e.kind === kind)); // a busca olha todos os tipos
  if (!off.length) return null;
  return (
    <section className="block">
      <button type="button" className="look-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ListPlus size={15} /><span className="grow">Ainda fora deste mapa</span><span className="count">{off.length}</span>
      </button>
      {open && (
        <div className="off-map">
          <div className="atlas-search">
            <Search size={14} aria-hidden />
            <input className="input input-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar na campanha…" aria-label="Buscar quem está fora do mapa" />
          </div>
          {!nq && kinds.length > 1 && (
            <select className="input input-sm" value={kind} onChange={(e) => setPicked(e.target.value as EntityKind)} aria-label="Tipo de elemento">
              {kinds.map((k) => <option key={k} value={k}>{KINDS[k].plural} ({count(k)})</option>)}
            </select>
          )}
          {rows.length > 1 && <Btn size="sm" variant="primary" icon={<MapPinPlus size={15} />} onClick={() => onPlace(rows.map((e) => e.id), true)}>Colocar os {rows.length} em sequência</Btn>}
          <ul className="atlas-pin-list off-list">
            {rows.map((e) => (
              <li key={e.id}><button type="button" className="atlas-pin-row" onClick={() => onPlace([e.id], false)} title="Escolher o lugar no mapa">
                <Avatar e={e} size={22} /><span className="grow truncate">{e.name}</span><span className="muted small">{nq ? KINDS[e.kind].label : 'Pôr no mapa'}</span></button></li>
            ))}
            {!rows.length && <li className="muted small">Nada encontrado fora do mapa.</li>}
          </ul>
        </div>
      )}
    </section>
  );
}
