import {
  memo, useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import {
  ReactFlow, ReactFlowProvider, Background, BackgroundVariant, Controls, MiniMap, Panel, Handle, Position,
  ConnectionMode, EdgeLabelRenderer, BaseEdge, useInternalNode, useReactFlow, useViewport,
  type Node, type Edge, type NodeProps, type EdgeProps, type NodeChangeset, type Connection as FlowConnection,
  type InternalNode, type OnBeforeDelete,
} from '@xyflow/react';
import {
  Plus, Filter, Move, X, ArrowLeft, ArrowLeftRight, Trash2, Star, Lock, Network, Eye, EyeOff,
} from 'lucide-react';
import type { Entity, EntityKind, Id } from '../db/types';
import { useCampaign } from '../lib/campaign';
import { KINDS, KIND_ORDER, likelyRelation } from '../lib/kinds';
import { useUI } from '../lib/store';
import { save } from '../lib/save';
import { relinked } from '../lib/format';
import { removeWithUndo } from '../lib/removal';
import {
  createEntity, createRelationship, deleteEntity, deleteRelationship, renameLinks, setPosition, setPositions, updateEntity, updateRelationship,
} from '../db/repo';
import { createBackup } from '../db/io';
import { withoutHistory } from '../lib/history';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { go, useRoute } from '../lib/router';
import { isNarrow, lessMotion } from '../lib/device';
import { useBackLayer } from '../lib/layers';
import { norm } from '../lib/search';
import { branchPairs, layoutMindMap, NODE_W, pairKey, placeMissing } from '../lib/mindmap';
import { Btn, KindIcon } from '../components/ui';

type ENode = Node<{ e: Entity; dim: boolean; hl: boolean }, 'entity'>;
type EEdge = Edge<{ label: string; color: string; derived: boolean; curve: number; faint?: boolean }, 'floating'>;

const LABELS = { 'controls.zoomIn.ariaLabel': 'Aproximar', 'controls.zoomOut.ariaLabel': 'Afastar', 'controls.fitView.ariaLabel': 'Ver o mapa inteiro' };

export function MindMap() {
  // uma instância por campanha: enquadramento e filtros de uma não passam para a outra
  const { campaign } = useCampaign();
  return (
    <ReactFlowProvider key={campaign.id}>
      <MapInner />
    </ReactFlowProvider>
  );
}

/** De longe os rótulos das linhas são ilegíveis e só cobrem o desenho: o CSS os esconde.
 *  Fica à parte para que mover o mapa não redesenhe a tela inteira. */
function FarFlag({ wrap }: { wrap: React.RefObject<HTMLDivElement | null> }) {
  const far = useViewport().zoom < 0.5;
  useEffect(() => { wrap.current?.toggleAttribute('data-far', far); }, [far, wrap]);
  return null;
}
const FIT = { padding: '56px' as const, maxZoom: 1.1 };

function MapInner() {
  const d = useCampaign();
  const { openEntity, confirm, toast } = useUI();
  const route = useRoute();
  const rf = useReactFlow<ENode, EEdge>();
  const wrap = useRef<HTMLDivElement>(null);

  // ---- filtros (lembrados por campanha) ----
  const fkey = `grimorio:map:${d.campaign.id}`;
  const saved = useMemo(() => { try { return JSON.parse(localStorage.getItem(fkey) || '{}'); } catch { return {}; } }, [fkey]);
  const [hidden, setHidden] = useState<EntityKind[]>(saved.hidden ?? []);
  const [tag, setTag] = useState<string>(saved.tag ?? '');
  const [showDerived, setShowDerived] = useState<boolean>(saved.showDerived ?? true);
  const [soft, setSoft] = useState<boolean>(saved.soft ?? true);
  const [q, setQ] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  useEffect(() => { localStorage.setItem(fkey, JSON.stringify({ hidden, tag, showDerived, soft })); }, [fkey, hidden, tag, showDerived, soft]);

  // no toque, o dedo quase sempre começa em cima de um cartão: arrastar move o mapa, e mudar cartões de lugar é
  // um modo à parte. Vale o ponteiro em uso, não o tamanho da tela (há computador com tela de toque)
  const [touch, setTouch] = useState(() => matchMedia('(pointer: coarse)').matches);
  const [moving, setMoving] = useState(false);
  const [selEdge, setSelEdge] = useState<Id | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; fx: number; fy: number } | null>(null);

  // quem chega pela ficha ou por um marcador vê o elemento mesmo que os filtros o escondam; mexer nos filtros desfaz
  const focusId = route.query.get('foco');
  const [reveal, setReveal] = useState<Id | null>(focusId);
  const filters = useRef({ hidden, tag });
  useEffect(() => {
    if (filters.current.hidden === hidden && filters.current.tag === tag) return;
    filters.current = { hidden, tag }; setReveal(null);
  }, [hidden, tag]);
  const passes = (e: Entity) => !hidden.includes(e.kind) && (!tag || e.tags.includes(tag));
  const visible = useMemo(() => d.entities.filter((e) => e.id === reveal || passes(e)), [d.entities, hidden, tag, reveal]); // eslint-disable-line react-hooks/exhaustive-deps
  const visibleIds = useMemo(() => new Set(visible.map((e) => e.id)), [visible]);
  const nq = norm(q.trim());

  // ---- nós vindos do banco ----
  // elementos ainda sem posição ganham uma e ela é salva na hora,
  // assim o mapa não se rearruma quando surgem elementos novos
  const fresh = useMemo(() => placeMissing(d.entities, d.relationships), [d.entities, d.relationships]);
  const persisting = useRef(new Set<Id>());
  useEffect(() => {
    const todo = [...fresh].filter(([id]) => !persisting.current.has(id));
    if (!todo.length) return;
    todo.forEach(([id]) => persisting.current.add(id));
    withoutHistory(() => setPositions(todo))
      .catch(() => todo.forEach(([id]) => persisting.current.delete(id)));
  }, [fresh]);

  const dbNodes = useMemo<ENode[]>(() => visible.map((e) => {
    const hl = !!nq && norm(e.name).includes(nq);
    return { id: e.id, type: 'entity', position: e.pos ?? fresh.get(e.id)!, data: { e, dim: !!nq && !hl, hl } };
  }), [visible, fresh, nq]);

  // estado local para arraste suave; ressincroniza quando o banco muda
  const [nodes, setNodes] = useState<ENode[]>(dbNodes);
  const dragging = useRef(new Set<string>());
  useEffect(() => {
    setNodes((cur) => {
      const local = new Map(cur.map((n) => [n.id, n]));
      return dbNodes.map((n) => {
        const l = local.get(n.id);
        if (!l) return n;
        return { ...n, selected: l.selected, position: dragging.current.has(n.id) ? l.position : n.position };
      });
    });
  }, [dbNodes]);
  const onNodesChange = useCallback((ch: NodeChangeset<ENode>) => {
    // exclusões passam por onBeforeDelete; aqui só movimento/seleção/medidas
    ch.getByType('remove').forEach((c) => ch.remove(c));
    setNodes((ns) => ch.applyTo(ns));
  }, []);

  // ---- arestas: relacionamentos + referências + hierarquia ----
  const edges = useMemo<EEdge[]>(() => {
    const list: EEdge[] = [];
    const pairCount = new Map<string, number>();
    const curveFor = (a: string, b: string) => {
      const k = a < b ? `${a}|${b}` : `${b}|${a}`;
      const n = pairCount.get(k) ?? 0; pairCount.set(k, n + 1);
      const sign = a < b ? 1 : -1;
      return n === 0 ? 0 : sign * Math.ceil(n / 2) * (n % 2 ? 1 : -1) * 46;
    };
    for (const r of d.relationships) {
      if (!visibleIds.has(r.sourceId) || !visibleIds.has(r.targetId)) continue;
      const t = d.relType(r.typeId);
      list.push({
        id: r.id, source: r.sourceId, target: r.targetId, type: 'floating', selected: r.id === selEdge,
        data: { label: r.label || t?.label || 'relacionado a', color: t?.color ?? '#a8a296', derived: false, curve: curveFor(r.sourceId, r.targetId) },
      });
    }
    if (showDerived) {
      for (const e of visible) {
        for (const f of KINDS[e.kind].fields) {
          const tid = f.ref && e.fields[f.key];
          if (tid && visibleIds.has(tid)) {
            list.push({ id: `ref:${e.id}:${f.key}`, source: e.id, target: tid, type: 'floating', deletable: false, selectable: false,
              data: { label: f.label.toLowerCase(), color: KINDS[f.ref!].color, derived: true, curve: curveFor(e.id, tid) } });
          }
        }
        if (e.parentId && visibleIds.has(e.parentId)) {
          list.push({ id: `parent:${e.id}`, source: e.id, target: e.parentId, type: 'floating', deletable: false, selectable: false,
            data: { label: 'fica em', color: KINDS[e.kind].color, derived: true, curve: curveFor(e.id, e.parentId) } });
        }
      }
    }
    return list;
  }, [d.relationships, d.relType, visible, visibleIds, showDerived, selEdge]);

  // ligações que só cruzam o mapa ficam claras, para os ramos aparecerem; passar o mouse ou
  // selecionar um elemento acende todas as dele. Mapa pequeno não precisa disso
  const branches = useMemo(() => (soft && d.entities.length >= 15 ? branchPairs(d.entities, d.relationships) : null), [soft, d.entities, d.relationships]);
  const [hover, setHover] = useState<Id | null>(null);
  const picked = nodes.filter((n) => n.selected).map((n) => n.id).join('|');
  const shownEdges = useMemo<EEdge[]>(() => {
    if (!branches) return edges;
    const lit = new Set([...picked.split('|'), hover]);
    const named = new Set(edges.filter((e) => !e.data!.derived).map((e) => pairKey(e.source, e.target)));
    return edges.map((e) => {
      const k = pairKey(e.source, e.target);
      const faint = !lit.has(e.source) && !lit.has(e.target) && !e.selected && (!branches.has(k) || (e.data!.derived && named.has(k)));
      return faint ? { ...e, data: { ...e.data!, faint } } : e;
    });
  }, [edges, branches, picked, hover]);

  // ---- foco vindo da ficha ou de um marcador ("Ver no mapa mental") ----
  useEffect(() => {
    const e = focusId ? d.byId.get(focusId) : undefined;
    if (!e) return;
    setReveal(e.id);
    const hiddenBefore = !passes(e);
    const t = setTimeout(() => {
      if (hiddenBefore) toast(`Mostrando "${e.name}", que os filtros estavam escondendo.`, 'info');
      const pos = e.pos ?? fresh.get(e.id); if (!pos) return;
      rf.setCenter(pos.x + NODE_W / 2, pos.y + 28, { zoom: 1.2, duration: lessMotion() ? 0 : 500 });
      setNodes((ns) => ns.map((x) => ({ ...x, selected: x.id === e.id, className: x.id === e.id ? 'arrived' : undefined })));
    }, 80);
    return () => clearTimeout(t);
    // a cada pedido, mesmo que seja o mesmo elemento de novo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);

  // ---- volta ao mapa de imagem de onde se veio ----
  const fromId = route.query.get('de');
  const from = useLiveQuery(async () => (fromId ? (await db.maps.get(fromId)) ?? null : null), [fromId]);
  const back = from && from.campaignId === d.campaign.id ? from : null;

  // ---- ações ----
  // no nome, espera para ver se é duplo clique (renomear); no resto do cartão abre na hora
  const clickTimer = useRef(0);
  useEffect(() => () => clearTimeout(clickTimer.current), []);
  const onNodeClick = (ev: React.MouseEvent, n: ENode) => {
    clearTimeout(clickTimer.current);
    setSelEdge(null);
    if (!(ev.target as HTMLElement).closest('.mnode-name')) { openEntity(n.id, true); return; }
    if (ev.detail < 2) clickTimer.current = window.setTimeout(() => openEntity(n.id, true), 300);
  };
  const onNodeDragStart = (_: unknown, __: ENode, ns: ENode[]) => ns.forEach((n) => dragging.current.add(n.id));
  const onNodeDragStop = (_: unknown, __: ENode, ns: ENode[]) => {
    save(async () => { await Promise.all(ns.map((n) => setPosition(n.id, { x: Math.round(n.position.x), y: Math.round(n.position.y) }))); })
      .finally(() => ns.forEach((n) => dragging.current.delete(n.id)));
  };

  const onConnect = async (c: FlowConnection) => {
    if (!c.source || !c.target || c.source === c.target) return;
    // sugere o tipo pelo par (personagem e local: "mora em"); dá para trocar no painel
    const a = d.byId.get(c.source); const b = d.byId.get(c.target);
    const hint = a && b ? likelyRelation(a.kind, b.kind) : null;
    const type = hint && d.campaign.relationTypes.find((t) => t.label === hint.label);
    const [from, to] = hint?.swap ? [c.target, c.source] : [c.source, c.target];
    const r = await save(() => createRelationship(d.campaign.id, from, to, type ? type.id : null, hint && !type ? hint.label : ''));
    if (r) { setSelEdge(r.id); toast(hint ? `Conexão criada: "${hint.label}". Troque no painel se não for isso.` : 'Conexão criada. Escolha o tipo no painel.', 'info'); }
  };

  const onBeforeDelete: OnBeforeDelete<ENode, EEdge> = async ({ nodes: ns, edges: es }) => {
    const rels = es.filter((e) => !e.data?.derived);
    if (ns.length) {
      const names = ns.map((n) => `"${n.data.e.name}"`).join(', ');
      const ok = await confirm({
        title: ns.length > 1 ? `Excluir ${ns.length} elementos?` : `Excluir ${names}?`,
        message: `Isso apaga ${ns.length > 1 ? `${names} ` : 'o elemento '}da campanha inteira (fichas, conexões e vínculos), não só do mapa. Para só esconder, use os filtros. Um backup é feito antes.`,
        confirmLabel: 'Excluir', danger: true,
      });
      if (!ok) return false;
      await save(async () => { await createBackup(d.campaign.id, 'Antes de excluir pelo mapa'); for (const n of ns) await deleteEntity(n.id); });
    }
    if (rels.length) await save(async () => { for (const e of rels) await deleteRelationship(e.id); });
    setSelEdge(null);
    return false; // o banco é a fonte: os nós somem pela consulta reativa
  };

  const addAt = async (kind: EntityKind, pos?: { x: number; y: number }) => {
    let p = pos;
    if (!p) {
      const b = wrap.current!.getBoundingClientRect();
      p = rf.screenToFlowPosition({ x: b.left + b.width / 2 - NODE_W / 2, y: b.top + b.height / 2 - 28 });
      p = { x: p.x + (Math.random() * 60 - 30), y: p.y + (Math.random() * 60 - 30) };
    }
    if (hidden.includes(kind)) setHidden(hidden.filter((k) => k !== kind));
    const e = await save(() => createEntity(d.campaign.id, kind, { pos: { x: Math.round(p!.x), y: Math.round(p!.y) } }));
    setMenu(null);
    if (e) openEntity(e.id, true);
  };

  const [tidying, setTidying] = useState(false);
  const tidy = async () => {
    const ok = await confirm({ title: 'Reorganizar o mapa?', message: `Os ${visible.length} elementos visíveis serão redesenhados como mapa mental: o mais ligado no centro e os ramos em volta. As conexões não mudam, e dá para desfazer.`, confirmLabel: 'Reorganizar' });
    if (!ok) return;
    setTidying(true); // os cartões deslizam até o lugar novo; as linhas voltam no fim
    await save(() => setPositions(layoutMindMap(visible, d.relationships)));
    setTimeout(() => rf.fitView({ ...FIT, duration: 400 }), 80);
    setTimeout(() => setTidying(false), 620);
  };

  const allTags = useMemo(() => [...new Set(d.entities.flatMap((e) => e.tags))].sort(), [d.entities]);
  const selRel = selEdge ? d.relationships.find((r) => r.id === selEdge) : undefined;
  // no celular estes painéis cobrem o mapa: o Voltar fecha o que estiver aberto
  useBackLayer(isNarrow() && (!!menu || !!selRel || filtersOpen), () => { const ui = useUI.getState(); if (ui.drawer.length) ui.drawerBack(); else if (menu) setMenu(null); else if (selRel) setSelEdge(null); else setFiltersOpen(false); });

  return (
    <div className={`map-wrap reveal ${tidying ? 'is-tidying' : ''}`} ref={wrap} data-touch={touch || undefined}
      onPointerDownCapture={(ev) => setTouch(ev.pointerType === 'touch')}
      // a biblioteca marca as linhas como "não arrastam o mapa"; com o dedo, isso o travaria a cada linha tocada
      onTouchStartCapture={(ev) => (ev.target as Element).closest('.react-flow__edge')?.classList.remove('nopan')}
      onDoubleClick={(ev) => {
        if (!(ev.target as HTMLElement).classList.contains('react-flow__pane')) return;
        const b = wrap.current!.getBoundingClientRect();
        const fp = rf.screenToFlowPosition({ x: ev.clientX, y: ev.clientY });
        setMenu({ x: ev.clientX - b.left, y: ev.clientY - b.top, fx: fp.x - NODE_W / 2, fy: fp.y - 28 });
      }}>
      <ReactFlow<ENode, EEdge>
        ariaLabelConfig={LABELS}
        nodes={nodes} edges={shownEdges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        nodesDraggable={!touch || moving} nodesConnectable={!touch}
        onNodeDragStart={onNodeDragStart} onNodeDragStop={onNodeDragStop}
        onNodeClick={onNodeClick} onNodeMouseEnter={(_, n) => setHover(n.id)} onNodeMouseLeave={() => setHover(null)}
        onEdgeClick={(_, e) => { if (!e.data?.derived) setSelEdge(e.id); }}
        onPaneClick={() => { setSelEdge(null); setMenu(null); }}
        onConnect={onConnect} onBeforeDelete={onBeforeDelete}
        connectionMode={ConnectionMode.Loose} connectionRadius={70}
        deleteKeyCode={['Delete', 'Backspace']} zoomOnDoubleClick={false}
        minZoom={0.15} maxZoom={2.5} fitViewOptions={FIT}
        onInit={(inst) => { if (!focusId) setTimeout(() => inst.fitView(FIT), 80); }}
        onlyRenderVisibleElements proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1.2} color="var(--line-2)" />
        <FarFlag wrap={wrap} />
        <Controls showInteractive={false} position="bottom-left" aria-label="Zoom do mapa" />
        <MiniMap pannable zoomable position="bottom-right" maskColor="color-mix(in srgb, var(--shade) 45%, transparent)"
          nodeColor={(n) => KINDS[(n as ENode).data.e.kind].color} nodeStrokeWidth={0} />

        <Panel position="top-left" className="map-toolbar">
          <div className="map-add" role="group" aria-label="Adicionar ao mapa">
            {KIND_ORDER.map((k) => (
              <button key={k} type="button" className="map-add-btn" style={{ '--k': KINDS[k].color } as React.CSSProperties}
                onClick={() => addAt(k)} title={`Adicionar ${KINDS[k].label.toLowerCase()}`} aria-label={`Adicionar ${KINDS[k].label.toLowerCase()}`}>
                <KindIcon kind={k} size={16} /><Plus size={10} className="map-add-plus" />
              </button>
            ))}
          </div>
          <div className="map-search">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Destacar…" aria-label="Destacar elementos no mapa"
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                const n = nodes.find((x) => x.data.hl);
                if (n) rf.setCenter(n.position.x + NODE_W / 2, n.position.y + 28, { zoom: 1.2, duration: 400 });
              }} />
            {q && <button type="button" aria-label="Limpar destaque" onClick={() => setQ('')}><X size={13} /></button>}
          </div>
          <Btn size="sm" variant={filtersOpen || hidden.length || tag ? 'primary' : 'subtle'} icon={<Filter size={14} />} onClick={() => setFiltersOpen(!filtersOpen)} aria-expanded={filtersOpen}>
            Filtros{hidden.length || tag ? ` (${hidden.length + (tag ? 1 : 0)})` : ''}
          </Btn>
          <Btn size="sm" variant="subtle" icon={<Network size={14} />} onClick={tidy} title="Redesenhar como mapa mental, com o elemento mais ligado no centro">Organizar</Btn>
          {touch && <Btn size="sm" variant={moving ? 'primary' : 'subtle'} icon={<Move size={14} />} aria-pressed={moving} onClick={() => setMoving(!moving)}
            title="Ligado, arrastar um cartão muda ele de lugar. Desligado, arrastar move o mapa">Mover cartões</Btn>}
          {touch && moving && <p className="map-moving" role="status">Arraste um cartão para mudar o lugar dele. Para parar, toque de novo em Mover cartões.</p>}
        </Panel>

        {filtersOpen && (
          <Panel position="top-left" className="map-filters">
            <h4>Tipos visíveis</h4>
            <div className="filter-kinds">
              {KIND_ORDER.map((k) => {
                const on = !hidden.includes(k);
                const n = d.entities.filter((e) => e.kind === k).length;
                return (
                  <button key={k} type="button" className="chip chip-btn" aria-pressed={on} style={{ '--k': KINDS[k].color } as React.CSSProperties}
                    onClick={() => setHidden(on ? [...hidden, k] : hidden.filter((x) => x !== k))}>
                    {on ? <Eye size={12} /> : <EyeOff size={12} />}{KINDS[k].plural} <span className="count">{n}</span>
                  </button>
                );
              })}
            </div>
            {allTags.length > 0 && (
              <div className="field"><label htmlFor="mt">Somente com a etiqueta</label>
                <select id="mt" className="input" value={tag} onChange={(e) => setTag(e.target.value)}>
                  <option value="">Qualquer</option>{allTags.map((t) => <option key={t} value={t}>#{t}</option>)}
                </select>
              </div>
            )}
            <label className="check"><input type="checkbox" checked={showDerived} onChange={(e) => setShowDerived(e.target.checked)} /> Mostrar hierarquia e campos (linhas tracejadas)</label>
            <label className="check"><input type="checkbox" checked={soft} onChange={(e) => setSoft(e.target.checked)} /> Clarear ligações que cruzam os ramos</label>
            <div className="row gap end">
              <Btn size="sm" variant="ghost" onClick={() => { setHidden([]); setTag(''); }}>Mostrar tudo</Btn>
              <Btn size="sm" variant="ghost" icon={<X size={14} />} onClick={() => setFiltersOpen(false)}>Fechar</Btn>
            </div>
          </Panel>
        )}

        {back && (
          <Panel position="bottom-center" className="map-back">
            <Btn variant="primary" icon={<ArrowLeft size={16} />} onClick={() => { const p = route.query.get('marcador'); go(d.campaign.id, 'mapas', back.id, p ? { marcador: p } : undefined); }}>
              <span className="truncate">Voltar ao mapa {back.name}</span>
            </Btn>
          </Panel>
        )}

        {selRel && (
          <Panel position="top-right" className="edge-editor">
            <RelationEditor relId={selRel.id} onClose={() => setSelEdge(null)} />
          </Panel>
        )}

        {d.entities.length === 0 && (
          <Panel position="top-center" className="map-empty">
            <Network size={22} />
            <p><strong>Mapa vazio.</strong> {touch ? 'Use os botões acima para criar. As ligações são feitas na ficha, em Conexões.' : 'Use os botões acima ou dê um duplo clique no espaço para criar. Arraste da bolinha de um nó até outro para conectar.'}</p>
          </Panel>
        )}
      </ReactFlow>

      {menu && (
        <div className="quick-menu" style={{ left: menu.x, top: menu.y }} role="menu" aria-label="Criar aqui">
          {KIND_ORDER.map((k) => (
            <button key={k} type="button" role="menuitem" onClick={() => addAt(k, { x: menu.fx, y: menu.fy })} style={{ '--k': KINDS[k].color } as React.CSSProperties}>
              <KindIcon kind={k} size={14} />{KINDS[k].label}
            </button>
          ))}
        </div>
      )}
      <ul className="map-hint" aria-label="Como usar o mapa mental">
        <li><b>Clique</b> abre a ficha</li><li><b>Arraste a bolinha</b> liga duas fichas</li><li><b>Duplo clique no nome</b> renomeia</li><li><b>Duplo clique no fundo</b> cria</li><li><b>Delete</b> exclui</li>
      </ul>
    </div>
  );
}

function RelationEditor({ relId, onClose }: { relId: Id; onClose: () => void }) {
  const d = useCampaign();
  const r = d.relationships.find((x) => x.id === relId);
  const [label, setLabel] = useState(r?.label ?? '');
  useEffect(() => { setLabel(r?.label ?? ''); }, [relId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r) return null;
  const a = d.byId.get(r.sourceId); const b = d.byId.get(r.targetId);
  const up = (p: Parameters<typeof updateRelationship>[1]) => save(() => updateRelationship(r.id, p));
  return (
    <div className="stack">
      <div className="row gap-sm"><h4 className="grow">Conexão</h4><Btn size="sm" variant="ghost" icon={<X size={14} />} aria-label="Fechar" onClick={onClose} /></div>
      <p className="small"><strong>{a?.name}</strong> → <strong>{b?.name}</strong></p>
      <div className="field"><label htmlFor="rt">Tipo</label>
        <select id="rt" className="input" value={r.typeId ?? ''} onChange={(e) => up({ typeId: e.target.value || null })}>
          <option value="">— sem tipo —</option>
          {d.campaign.relationTypes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
      </div>
      <div className="field"><label htmlFor="rl">Rótulo personalizado</label>
        <input id="rl" className="input" value={label} placeholder={d.relType(r.typeId)?.label ?? 'relacionado a'}
          onChange={(e) => setLabel(e.target.value)} onBlur={() => label !== r.label && up({ label: label.trim() })}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      </div>
      <div className="row gap">
        <Btn size="sm" icon={<ArrowLeftRight size={14} />} onClick={() => up({ sourceId: r.targetId, targetId: r.sourceId })}>Inverter</Btn>
        <span className="grow" />
        <Btn size="sm" variant="danger" icon={<Trash2 size={14} />} onClick={async () => { await removeWithUndo(d.campaign.id, 'Conexão removida.', () => deleteRelationship(r.id)); onClose(); }}>Excluir</Btn>
      </div>
    </div>
  );
}

// ---------- nó ----------
const EntityNode = memo(function EntityNode({ data, selected }: NodeProps<ENode>) {
  const { e, dim, hl } = data;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(e.name);
  useEffect(() => { if (!editing) setName(e.name); }, [e.name, editing]);
  const toast = useUI((s) => s.toast);
  const commit = async () => {
    setEditing(false);
    const old = e.name; const nw = name.trim();
    if (!nw || nw === old) return;
    // mesmo cuidado da ficha: os [[links]] acompanham o nome
    const n = await save(async () => { await updateEntity(e.id, { name: nw }); return renameLinks(e.id, old, nw); });
    if (n) toast(relinked(n, old), 'info');
    else if (n === null) toast(`Já existe outro "${nw}". Textos que citam "${old}" não foram alterados.`, 'info');
  };
  return (
    <div className={`mnode ${selected ? 'sel' : ''} ${dim ? 'dim' : ''} ${hl ? 'hl' : ''}`} style={{ '--k': KINDS[e.kind].color, width: NODE_W } as React.CSSProperties}>
      <Handle type="target" position={Position.Left} className="h-target" isConnectableStart={false} />
      <span className="mnode-icon">{e.image ? <img src={e.image} alt="" /> : <KindIcon kind={e.kind} size={16} />}</span>
      <span className="mnode-text">
        {editing ? (
          <input className="mnode-input nodrag" autoFocus value={name} onChange={(ev) => setName(ev.target.value)} onBlur={commit}
            onKeyDown={(ev) => { if (ev.key === 'Enter') commit(); if (ev.key === 'Escape') { setName(e.name); setEditing(false); } ev.stopPropagation(); }}
            onClick={(ev) => ev.stopPropagation()} aria-label="Nome" />
        ) : (
          <span className="mnode-name" onDoubleClick={(ev) => { ev.stopPropagation(); setEditing(true); }} title="Duplo clique para renomear">{e.name}</span>
        )}
        <span className="mnode-cat">{e.category || KINDS[e.kind].label}{e.secret ? <Lock size={10} aria-label="tem segredos" /> : null}</span>
      </span>
      {e.favorite && <Star size={12} className="mnode-fav" fill="currentColor" aria-label="favorito" />}
      <Handle type="source" position={Position.Right} className="h-source" title="Arraste até outro nó para conectar" />
    </div>
  );
});

// ---------- aresta flutuante (liga bordas dos nós) ----------
function borderPoint(n: InternalNode, toward: { x: number; y: number }) {
  const w = n.measured.width ?? NODE_W; const h = n.measured.height ?? 56;
  const cx = n.internals.positionAbsolute.x + w / 2; const cy = n.internals.positionAbsolute.y + h / 2;
  const dx = toward.x - cx; const dy = toward.y - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const s = Math.min(Math.abs((w / 2 + 4) / (dx || 1e-9)), Math.abs((h / 2 + 4) / (dy || 1e-9)));
  return { x: cx + dx * s, y: cy + dy * s };
}
const center = (n: InternalNode) => ({
  x: n.internals.positionAbsolute.x + (n.measured.width ?? NODE_W) / 2,
  y: n.internals.positionAbsolute.y + (n.measured.height ?? 56) / 2,
});

function FloatingEdge({ id, source, target, data, selected }: EdgeProps<EEdge>) {
  const s = useInternalNode(source); const t = useInternalNode(target);
  if (!s || !t || !data) return null;
  const sc = center(s); const tc = center(t);
  // ponto de controle deslocado para separar conexões paralelas
  const mx = (sc.x + tc.x) / 2; const my = (sc.y + tc.y) / 2;
  const len = Math.hypot(tc.x - sc.x, tc.y - sc.y) || 1;
  const nx = -(tc.y - sc.y) / len; const ny = (tc.x - sc.x) / len;
  const c = { x: mx + nx * data.curve * 2, y: my + ny * data.curve * 2 };
  const p1 = borderPoint(s, data.curve ? c : tc); const p2 = borderPoint(t, data.curve ? c : sc);
  const path = `M ${p1.x} ${p1.y} Q ${c.x} ${c.y} ${p2.x} ${p2.y}`;
  const lx = 0.25 * p1.x + 0.5 * c.x + 0.25 * p2.x; const ly = 0.25 * p1.y + 0.5 * c.y + 0.25 * p2.y;
  const ang = Math.atan2(p2.y - c.y, p2.x - c.x);
  const ah = 8;
  const strong = data.faint ? 0.18 : data.derived ? 0.55 : 0.9;
  const arrow = `M ${p2.x} ${p2.y} L ${p2.x - ah * Math.cos(ang - 0.45)} ${p2.y - ah * Math.sin(ang - 0.45)} L ${p2.x - ah * Math.cos(ang + 0.45)} ${p2.y - ah * Math.sin(ang + 0.45)} Z`;
  return (
    <>
      <BaseEdge id={id} path={path} interactionWidth={18}
        style={{ stroke: data.color, strokeWidth: selected ? 2.6 : 1.6, strokeDasharray: data.derived ? '5 5' : undefined, opacity: strong, transition: 'opacity .2s' }} />
      <path d={arrow} fill={data.color} opacity={strong} />
      <EdgeLabelRenderer>
        <div className={`edge-label ${data.derived ? 'derived' : ''} ${data.faint ? 'faint' : ''} ${selected ? 'sel' : ''}`}
          style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)`, '--c': data.color } as React.CSSProperties}>
          {data.label}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

const nodeTypes = { entity: EntityNode };
const edgeTypes = { floating: FloatingEdge };
