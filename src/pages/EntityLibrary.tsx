import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { LayoutGrid, List, Plus, Star, FolderTree, ChevronRight, Search, SlidersHorizontal } from 'lucide-react';
import { FavStar, Segmented } from '../components/motion';
import type { Entity, EntityKind } from '../db/types';
import { useCampaign, connectionsOf } from '../lib/campaign';
import { remember } from '../lib/remember';
import { KINDS } from '../lib/kinds';
import { useUI } from '../lib/store';
import { save } from '../lib/save';
import { createEntity } from '../db/repo';
import { useNarrow } from '../lib/narrow';
import { norm, normed } from '../lib/search';
import { treeOf, type Branch } from '../lib/tree';
import { Avatar, Btn, Empty, KindIcon, relTime } from '../components/ui';

type View = 'cards' | 'list' | 'tree';

export function EntityLibrary({ kind }: { kind: EntityKind }) {
  const d = useCampaign();
  const def = KINDS[kind];
  const openEntity = useUI((s) => s.openEntity);
  const [view, setViewRaw] = useState<View>(() => (localStorage.getItem(`grimorio:view:${kind}`) as View) || 'cards');
  const setView = (v: View) => { setViewRaw(v); remember(`grimorio:view:${kind}`, v); };
  const [q, setQ] = useState('');
  const [pickedCat, setCat] = useState('');
  const [pickedTag, setTag] = useState('');
  const [fav, setFav] = useState(false);
  const [sort, setSort] = useState<'recent' | 'name'>('recent');

  const all = d.entities.filter((e) => e.kind === kind);
  const cats = [...new Set(all.map((e) => e.category).filter(Boolean))].sort();
  const tags = [...new Set(all.flatMap((e) => e.tags))].sort();
  // a categoria ou etiqueta escolhida pode ter deixado de existir
  const cat = cats.includes(pickedCat) ? pickedCat : '';
  const tag = tags.includes(pickedTag) ? pickedTag : '';
  const dq = useDeferredValue(q); // digitar continua fluido mesmo com milhares de itens
  const items = useMemo(() => {
    const nq = norm(dq);
    return all
      .filter((e) => (!cat || e.category === cat) && (!tag || e.tags.includes(tag)) && (!fav || e.favorite))
      .filter((e) => !nq || normed(e).all.includes(nq))
      .sort(sort === 'name' ? (a, b) => a.name.localeCompare(b.name, 'pt-BR') : (a, b) => b.updatedAt - a.updatedAt);
  }, [all, dq, cat, tag, fav, sort]);
  const { shown, more } = useIncremental(items, `${kind}|${dq}|${cat}|${tag}|${fav}|${sort}|${view}`);

  const create = async () => {
    const e = await save(() => createEntity(d.campaign.id, kind, cat ? { category: cat } : {}), true);
    if (e) openEntity(e.id, true);
  };
  const connCount = (e: Entity) => connectionsOf(e.id, d).length;
  const filtered = q || cat || tag || fav;
  const narrow = useNarrow(640);
  const [showFilters, setShowFilters] = useState(false);
  const active = [cat, tag, fav].filter(Boolean).length;

  return (
    <div className="page library" style={{ '--k': def.color } as React.CSSProperties}>
      <header className="page-head">
        <div>
          <p className="eyebrow"><KindIcon kind={kind} size={14} /> Biblioteca</p>
          <h1>{def.plural} <span className="count big">{all.length}</span></h1>
        </div>
        <Btn variant="primary" icon={<Plus size={16} />} onClick={create} aria-label={narrow ? `Criar ${def.label.toLowerCase()}` : undefined}>{narrow ? 'Criar' : `Criar ${def.label.toLowerCase()}`}</Btn>
      </header>

      <div className="toolbar">
        <div className="search-field"><Search size={15} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Filtrar ${def.plural.toLowerCase()}…`} aria-label="Filtrar" /></div>
        {narrow && <Btn className="filter-btn" variant={active ? 'primary' : 'subtle'} size="sm" icon={<SlidersHorizontal size={15} />} aria-expanded={showFilters} title="Categoria, etiqueta, favoritos, ordem e jeito de mostrar" onClick={() => setShowFilters(!showFilters)}>{active ? `Filtros (${active})` : 'Filtros'}</Btn>}
        {(!narrow || showFilters) && <>
        <select className="input" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria">
          <option value="">Todas as categorias</option>
          {cats.map((c) => <option key={c}>{c}</option>)}
        </select>
        {tags.length > 0 && (
          <select className="input" value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Etiqueta">
            <option value="">Todas as etiquetas</option>
            {tags.map((t) => <option key={t} value={t}>#{t}</option>)}
          </select>
        )}
        <Btn variant={fav ? 'primary' : 'ghost'} icon={<FavStar on={fav} size={15} />} aria-pressed={fav} onClick={() => setFav(!fav)}>Favoritos</Btn>
        <span className="grow" />
        <select className="input" value={sort} onChange={(e) => setSort(e.target.value as 'recent' | 'name')} aria-label="Ordenar">
          <option value="recent">Recentes</option>
          <option value="name">A–Z</option>
        </select>
        <Segmented label="Visualização">
          <button type="button" aria-pressed={view === 'cards'} onClick={() => setView('cards')} title="Cartões"><LayoutGrid size={16} /></button>
          <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')} title="Lista"><List size={16} /></button>
          {def.hierarchical && <button type="button" aria-pressed={view === 'tree'} onClick={() => setView('tree')} title="Hierarquia"><FolderTree size={16} /></button>}
        </Segmented>
        {narrow && active > 0 && <Btn variant="ghost" size="sm" onClick={() => { setCat(''); setTag(''); setFav(false); }}>Limpar filtros</Btn>}
        </>}
      </div>

      {all.length === 0 ? (
        <Empty icon={<KindIcon kind={kind} size={28} />} title={`Ainda não há ${def.plural.toLowerCase()}`}>
          <Btn variant="primary" icon={<Plus size={16} />} onClick={create}>Criar o primeiro</Btn>
        </Empty>
      ) : items.length === 0 ? (
        <p className="muted pad">Nada corresponde aos filtros. {filtered && <button type="button" className="linklike" onClick={() => { setQ(''); setCat(''); setTag(''); setFav(false); }}>Limpar filtros</button>}</p>
      ) : view === 'tree' && def.hierarchical ? (
        <Tree items={items} onOpen={openEntity} />
      ) : view === 'list' ? (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Nome</th><th>Categoria</th><th className="hide-sm">Etiquetas</th><th className="num">Conexões</th><th className="hide-sm">Editado</th></tr></thead>
            <tbody>
              {shown.map((e) => (
                <tr key={e.id} onClick={() => openEntity(e.id, true)} tabIndex={0} onKeyDown={(ev) => ev.key === 'Enter' && openEntity(e.id, true)}>
                  <td><span className="row gap-sm"><Avatar e={e} size={26} /><strong>{e.name}</strong>{e.favorite && <Star size={12} className="fav-mark" fill="currentColor" />}</span></td>
                  <td>{e.category}</td>
                  <td className="hide-sm muted small">{e.tags.map((t) => `#${t}`).join(' ')}</td>
                  <td className="num">{connCount(e)}</td>
                  <td className="hide-sm muted small">{relTime(e.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {more}
        </div>
      ) : (
        <ul className={`card-grid ${kind === 'note' ? 'notes' : ''}`}>
          {shown.map((e) => (
            <li key={e.id}>
              <button type="button" className="entity-card" onClick={() => openEntity(e.id, true)}>
                {kind !== 'note' && <div className="entity-card-img">{e.image ? <img src={e.image} alt="" loading="lazy" /> : <KindIcon kind={kind} size={30} />}</div>}
                <div className="entity-card-body">
                  <div className="row gap-sm"><span className="entity-cat">{e.category}</span><span className="grow" />{e.favorite && <Star size={13} className="fav-mark" fill="currentColor" />}</div>
                  <h2>{e.name}</h2>
                  <p className="muted small clamp3">{e.summary || (kind === 'note' ? e.content : '') || 'Sem descrição.'}</p>
                  <div className="entity-card-foot">
                    {e.tags.slice(0, 3).map((t) => <span key={t} className="tag sm">#{t}</span>)}
                    <span className="grow" />
                    <span className="muted small">{connCount(e)} {connCount(e) === 1 ? 'conexão' : 'conexões'}</span>
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      {view !== 'list' && !(view === 'tree' && def.hierarchical) && more}
    </div>
  );
}

const PAGE = 120;
/** Desenha a lista em partes: mais itens entram quando o fim chega perto da tela. */
function useIncremental<T>(items: T[], resetKey: string) {
  const [limit, setLimit] = useState(PAGE);
  const [el, setEl] = useState<HTMLDivElement | null>(null); // em estado: trocar a visualização cria outro elemento
  useEffect(() => { setLimit(PAGE); }, [resetKey]);
  const hasMore = items.length > limit;
  useEffect(() => {
    if (!el || !hasMore) return;
    const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) setLimit((l) => l + PAGE); }, { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [el, hasMore, limit]);
  const more = hasMore
    ? <div className="load-more muted small" ref={setEl} aria-hidden>Carregando mais…</div>
    : null;
  return { shown: items.slice(0, limit), more };
}

function Tree({ items, onOpen }: { items: Entity[]; onOpen: (id: string, replace?: boolean) => void }) {
  const roots = useMemo(() => treeOf(items), [items]);
  return <ul className="tree">{roots.map((b) => <TreeNode key={b.item.id} b={b} depth={0} onOpen={onOpen} />)}</ul>;
}

function TreeNode({ b, depth, onOpen }: { b: Branch<Entity>; depth: number; onOpen: (id: string, replace?: boolean) => void }) {
  const e = b.item;
  return (
    <li>
      <button type="button" className="tree-row" style={{ paddingLeft: 12 + depth * 22 }} onClick={() => onOpen(e.id, true)}>
        {b.kids.length ? <ChevronRight size={14} className="tree-caret" /> : <span className="tree-dot" />}
        <Avatar e={e} size={24} /><strong>{e.name}</strong><span className="muted small">{e.category}</span>
        {b.kids.length > 0 && <span className="count">{b.kids.length}</span>}
      </button>
      {b.kids.length > 0 && <ul>{b.kids.map((k) => <TreeNode key={k.item.id} b={k} depth={depth + 1} onOpen={onOpen} />)}</ul>}
    </li>
  );
}
