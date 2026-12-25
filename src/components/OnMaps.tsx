import { useLiveQuery } from 'dexie-react-hooks';
import { Map as MapIcon } from 'lucide-react';
import { db } from '../db/db';
import type { CampaignMap, Entity, MapPin } from '../db/types';
import { go } from '../lib/router';
import { useUI } from '../lib/store';
import { PinBadge } from './PinBadge';

/** Na ficha: em quais mapas o elemento está marcado, com um toque para ir até o ponto. */
export function OnMaps({ e, quiet }: { e: Entity; quiet?: boolean }) {
  const closeDrawer = useUI((s) => s.closeDrawer);
  const maps = useLiveQuery(() => db.maps.where('campaignId').equals(e.campaignId).toArray(), [e.campaignId]);
  if (!maps?.length) return null;
  const rows: { m: CampaignMap; p?: MapPin }[] = maps.flatMap((m) => [
    ...(m.locationId === e.id ? [{ m }] : []), ...m.pins.filter((p) => p.entityId === e.id).map((p) => ({ m, p })),
  ]);
  if (quiet && !rows.length) return null;
  const open = (m: CampaignMap, p?: MapPin) => { closeDrawer(); go(e.campaignId, 'mapas', m.id, p ? { marcador: p.id } : undefined); };
  return (
    <section className="block">
      <h4><MapIcon size={14} /> Nos mapas {rows.length > 0 && <span className="count">{rows.length}</span>}</h4>
      {rows.length ? (
        <ul className="link-list">
          {rows.map(({ m, p }) => (
            <li key={`${m.id}:${p?.id ?? 'mapa'}`}>
              <button type="button" className="link-row" onClick={() => open(m, p)}>
                {p ? <PinBadge p={p} e={e} size={22} /> : <MapIcon size={18} />}
                <span className="grow">{m.name}</span><span className="muted small">{p ? 'Mostrar no mapa' : 'Mapa deste local'}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="muted small">Ainda não está em nenhum mapa. Abra um mapa, toque em Marcar e ligue o ponto a este elemento.</p>}
    </section>
  );
}
