import { useMemo, useState } from 'react';
import { ArrowUp, ArrowDown, Plus, MapPin, CalendarClock } from 'lucide-react';
import type { Entity } from '../db/types';
import { connectionsOf, useCampaign } from '../lib/campaign';
import { KINDS } from '../lib/kinds';
import { useUI } from '../lib/store';
import { save } from '../lib/save';
import { createEntity, updateEntity } from '../db/repo';
import { Avatar, Btn, Empty } from '../components/ui';

const orderOf = (e: Entity) => {
  const n = Number(e.fields.order);
  return Number.isFinite(n) && e.fields.order !== '' && e.fields.order !== undefined ? n : Number.MAX_SAFE_INTEGER;
};
const byOrder = (a: Entity, b: Entity) => orderOf(a) - orderOf(b) || a.createdAt - b.createdAt;

/** Eventos em ordem cronológica. A ordem é manual (mundos de fantasia raramente
 *  têm datas comparáveis); o texto "Quando" é livre. */
export function TimelinePage() {
  const d = useCampaign();
  const { openEntity } = useUI();
  const [picked, setCat] = useState('');
  const all = useMemo(() => d.entities.filter((e) => e.kind === 'event').sort(byOrder), [d.entities]);
  const cats = [...new Set(all.map((e) => e.category).filter(Boolean))];
  const cat = cats.length > 1 && cats.includes(picked) ? picked : ''; // a categoria escolhida pode ter sumido
  const list = cat ? all.filter((e) => e.category === cat) : all;

  /** grava a ordem de todos de uma vez (um único passo de desfazer) */
  const renumber = (ordered: Entity[]) => save(async () => {
    for (const [i, e] of ordered.entries()) {
      const order = String((i + 1) * 10);
      if (e.fields.order !== order) await updateEntity(e.id, (c) => ({ fields: { ...c.fields, order } }));
    }
  });
  const move = (e: Entity, dir: -1 | 1) => {
    // move dentro da lista visível, mas grava a ordem da lista completa
    const vi = list.indexOf(e); const other = list[vi + dir];
    if (!other) return;
    const arr = [...all];
    const a = arr.indexOf(e); const b = arr.indexOf(other);
    [arr[a], arr[b]] = [arr[b], arr[a]];
    renumber(arr);
  };
  const add = async () => {
    // numera os que ainda não têm ordem e põe o novo no fim
    const e = await save(async () => {
      for (const [i, x] of all.entries()) {
        const order = String((i + 1) * 10);
        if (x.fields.order !== order) await updateEntity(x.id, (c) => ({ fields: { ...c.fields, order } }));
      }
      return createEntity(d.campaign.id, 'event', { fields: { order: String((all.length + 1) * 10) } });
    }, true);
    if (e) openEntity(e.id, true);
  };

  return (
    <div className="page timeline-page">
      <header className="page-head">
        <div><p className="eyebrow"><CalendarClock size={13} /> Eventos</p><h1>Linha do tempo <span className="count big">{all.length}</span></h1></div>
        <Btn variant="primary" icon={<Plus size={16} />} onClick={add}>Novo evento</Btn>
      </header>
      {cats.length > 1 && (
        <div className="row gap-sm wrap" role="group" aria-label="Filtrar por categoria">
          <button type="button" className="chip chip-btn" style={{ '--k': 'var(--accent)' } as React.CSSProperties} aria-pressed={!cat} onClick={() => setCat('')}>Todos</button>
          {cats.map((c) => <button key={c} type="button" className="chip chip-btn" style={{ '--k': 'var(--accent)' } as React.CSSProperties} aria-pressed={cat === c} onClick={() => setCat(cat === c ? '' : c)}>{c}</button>)}
        </div>
      )}
      {all.length === 0 ? (
        <Empty icon={<CalendarClock size={28} />} title="Nenhum evento ainda">
          <p className="muted">Registre o que aconteceu no mundo e o que vai acontecer. Use as setas para pôr em ordem.</p>
          <Btn variant="primary" icon={<Plus size={16} />} onClick={add}>Criar o primeiro</Btn>
        </Empty>
      ) : (
        <ol className="timeline">
          {list.map((e, i) => {
            const where = e.fields.locationId ? d.byId.get(e.fields.locationId) : undefined;
            const people = connectionsOf(e.id, d).filter((c) => c.other.id !== where?.id).slice(0, 5);
            return (
              <li key={e.id} className="tl-item" style={{ '--k': KINDS.event.color } as React.CSSProperties}>
                <span className="tl-dot" aria-hidden />
                <div className="tl-card">
                  <div className="row gap-sm">
                    {e.fields.when && <span className="tl-when">{e.fields.when}</span>}
                    {e.category && <span className="chip">{e.category}</span>}
                    <span className="grow" />
                    <Btn size="sm" variant="ghost" icon={<ArrowUp size={14} />} disabled={i === 0} onClick={() => move(e, -1)} aria-label={`Mover "${e.name}" para antes`} title="Mais cedo" />
                    <Btn size="sm" variant="ghost" icon={<ArrowDown size={14} />} disabled={i === list.length - 1} onClick={() => move(e, 1)} aria-label={`Mover "${e.name}" para depois`} title="Mais tarde" />
                  </div>
                  <button type="button" className="tl-title" onClick={() => openEntity(e.id, true)}>{e.name || 'Evento sem nome'}</button>
                  {e.summary && <p className="tl-sum">{e.summary}</p>}
                  {(where || people.length > 0) && (
                    <div className="row gap-sm wrap tl-links">
                      {where && <button type="button" className="chip chip-btn" onClick={() => openEntity(where.id, true)}><MapPin size={12} />{where.name}</button>}
                      {people.map((c) => (
                        <button key={c.key} type="button" className="chip chip-btn" onClick={() => openEntity(c.other.id, true)} title={c.label}>
                          <Avatar e={c.other} size={16} />{c.other.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
