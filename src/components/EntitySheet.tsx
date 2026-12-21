import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, X, Trash2, Lock, Printer, Plus, Link2, Network, Eye, Pencil, ChevronRight, CalendarDays, EyeOff, Quote, KeyRound, Search as SearchIcon,
} from 'lucide-react';
import type { Entity, Id, SecretItem } from '../db/types';
import { useCampaign, connectionsOf, ancestry, useLinkSuggest, type Connection } from '../lib/campaign';
import { secretsOf } from '../lib/links';
import { KINDS } from '../lib/kinds';
import { useUI } from '../lib/store';
import { flushPending, save } from '../lib/save';
import {
  createEntity, createRelationship, deleteEntity, deleteRelationship, renameLinks, updateEntity, uid, type Patch,
} from '../db/repo';
import { go } from '../lib/router';
import { createBackup } from '../db/io';
import { Markdown } from '../lib/markdown';
import { norm } from '../lib/search';
import {
  AutoText, Avatar, Btn, ImagePicker, KindChip, SelectField, TagInput, fmtDate, relTime,
} from './ui';
import { EntityPicker } from './EntityPicker';
import { FavStar, HoldBtn } from './motion';
import { CLUES_GOAL } from './Secrets';

export function Drawer() {
  const { drawer, drawerBack, closeDrawer } = useUI();
  const d = useCampaign();
  const id = drawer[drawer.length - 1];
  const e = id ? d.byId.get(id) : undefined;
  const ref = useRef<HTMLElement>(null);
  const open = !!id;
  // foco entra na ficha ao abrir e volta ao botão/cartão de origem ao fechar
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    return () => { if (prev && document.contains(prev)) prev.focus(); };
  }, [open]);
  useEffect(() => {
    if (!id) return;
    const t = setTimeout(() => { if (ref.current && !ref.current.contains(document.activeElement)) ref.current.focus(); }, 0);
    return () => clearTimeout(t);
  }, [id]);
  if (!id) return null;
  return (
    <>
      <div className="drawer-scrim" onClick={closeDrawer} />
      <aside ref={ref} className="drawer" aria-label="Ficha do elemento" key={id} tabIndex={-1}>
        {e ? <EntitySheet e={e} canBack={drawer.length > 1} onBack={drawerBack} onClose={closeDrawer} />
          : <div className="pad"><Btn icon={<X size={16} />} onClick={closeDrawer} aria-label="Fechar" /><p className="muted">Este elemento foi excluído.</p></div>}
      </aside>
    </>
  );
}

function EntitySheet({ e, canBack, onBack, onClose }: { e: Entity; canBack: boolean; onBack: () => void; onClose: () => void }) {
  const d = useCampaign();
  const { openEntity, toast } = useUI();
  const def = KINDS[e.kind];
  const up = (patch: Patch<Entity>) => save(() => updateEntity(e.id, patch));
  const [preview, setPreview] = useState(e.kind === 'note' && !!e.content);
  const [showSecret, setShowSecret] = useState(true);

  const conns = useMemo(() => connectionsOf(e.id, d), [e.id, d]);
  const sessions = d.sessions.filter((s) => s.linkedIds.includes(e.id));
  const chain = ancestry(e, d);
  const allTags = useMemo(() => [...new Set(d.entities.flatMap((x) => x.tags))].sort(), [d.entities]);
  const resolve = (name: string) => d.entities.find((x) => norm(x.name) === norm(name));
  const suggest = useLinkSuggest();
  // Renomeou? Os [[links]] para o nome antigo passam a usar o novo. Espera o nome
  // parar de mudar (ou a ficha fechar) para não seguir cada letra digitada.
  const baseName = useRef(e.name);
  const typed = useRef<string | null>(null); // nome já mandado gravar, mas que ainda não voltou do banco
  const nameSaved = useRef<Promise<unknown>>(Promise.resolve());
  const commitName = (raw: string) => {
    const name = raw.trim() || 'Sem nome';
    typed.current = name;
    nameSaved.current = up({ name });
  };
  const syncLinks = useRef<(closing?: boolean) => Promise<void>>(async () => {});
  syncLinks.current = async (closing) => {
    const old = baseName.current; const nw = typed.current ?? e.name;
    if (old === nw) return;
    baseName.current = nw;
    await nameSaved.current;
    const n = await save(() => renameLinks(e.id, old, nw));
    if (n) toast(`${n} texto(s) que citavam "${old}" atualizados.`, 'info');
    if (n == null) {
      // nome de outro elemento (ou falha): os links seguem no nome antigo até haver um nome só deste
      if (baseName.current === nw) baseName.current = old;
      if (closing && n === null) toast(`Já existe outro "${nw}". Textos que citam "${old}" não foram alterados.`, 'info');
    }
  };
  useEffect(() => {
    if (typed.current === e.name) typed.current = null;
    if (e.name === baseName.current) return;
    const t = setTimeout(() => void syncLinks.current(), 1500);
    return () => clearTimeout(t);
  }, [e.name]);
  // ao fechar, grava antes o que ainda estava esperando (senão o nome novo não seria visto aqui)
  useEffect(() => () => { flushPending(`${e.id}:`); void syncLinks.current(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const remove = async () => {
    await createBackup(e.campaignId, `Antes de excluir ${e.name}`);
    await save(() => deleteEntity(e.id));
    onClose();
    toast(`"${e.name}" excluído. Recuperável em Configurações › Backups.`, 'info');
  };

  const sameKind = d.entities.filter((x) => x.kind === e.kind && x.id !== e.id);

  return (
    <div className="sheet" style={{ '--k': def.color } as React.CSSProperties}>
      <header className="sheet-top">
        {canBack && <Btn variant="ghost" icon={<ArrowLeft size={16} />} onClick={onBack} aria-label="Voltar ao elemento anterior" title="Voltar" />}
        <KindChip kind={e.kind} />
        <span className="grow" />
        <Btn variant="ghost" className={e.favorite ? 'fav-on' : ''} icon={<FavStar on={e.favorite} />}
          onClick={() => up({ favorite: !e.favorite })} aria-pressed={e.favorite} aria-label="Favorito" title={e.favorite ? 'Remover dos favoritos' : 'Favoritar'} />
        <Btn variant="ghost" icon={<Network size={16} />} title="Ver no mapa" aria-label="Ver no mapa"
          onClick={() => { go(e.campaignId, 'mapa', null, { foco: e.id }); }} />
        <Btn variant="ghost" icon={<Printer size={16} />} onClick={() => window.print()} aria-label="Imprimir ou salvar em PDF" title="Imprimir / PDF (os segredos só saem se estiverem visíveis)" />
        <HoldBtn variant="ghost" icon={<Trash2 size={16} />} onConfirm={remove} aria-label="Excluir (segure)" title="Excluir"
          hint={`Segure para excluir "${e.name}". ${conns.some((c) => c.source === 'rel') ? 'As conexões e as referências' : 'As referências'} somem junto; um backup é feito antes.`} />
        <Btn variant="ghost" icon={<X size={16} />} onClick={onClose} aria-label="Fechar" title="Fechar (Esc)" />
      </header>

      <div className="sheet-body">
        {chain.length > 0 && (
          <nav className="crumbs" aria-label="Hierarquia">
            {chain.map((c) => (
              <span key={c.id}><button type="button" onClick={() => openEntity(c.id)}>{c.name}</button><ChevronRight size={12} /></span>
            ))}
            <span className="muted">{e.name}</span>
          </nav>
        )}

        <div className="sheet-head">
          {e.kind !== 'note' && <ImagePicker e={e} onChange={(image) => up({ image })} onError={(m) => toast(m, 'error')} />}
          <div className="grow">
            <AutoText value={e.name} saveKey={`${e.id}:name`} onCommit={commitName}
              inputClass="title-input" placeholder="Nome" autoFocus={e.name.endsWith('sem nome')} />
            <CategoryInput e={e} onCommit={(category) => up({ category })} />
          </div>
        </div>

        <AutoText label={e.kind === 'note' ? 'Resumo' : 'Descrição'} multiline rows={2} value={e.summary}
          saveKey={`${e.id}:summary`} onCommit={(summary) => up({ summary })} suggest={suggest} placeholder="Uma ou duas linhas que aparecem no cartão e no mapa" />

        {def.hasContent && (
          <section className="block">
            <div className="block-head">
              <h4>Conteúdo</h4>
              <Btn size="sm" variant="ghost" icon={preview ? <Pencil size={14} /> : <Eye size={14} />} onClick={() => setPreview(!preview)}>
                {preview ? 'Editar' : 'Visualizar'}
              </Btn>
            </div>
            {preview
              ? <div className="md-box" onDoubleClick={() => setPreview(false)}>
                  {e.content ? <Markdown text={e.content} resolve={resolve} open={(x) => openEntity(x.id)} /> : <p className="muted">Vazio. Clique em Editar.</p>}
                </div>
              : <>
                  <AutoText multiline rows={8} value={e.content} saveKey={`${e.id}:content`} onCommit={(content) => up({ content })} suggest={suggest}
                    placeholder={'Escreva livremente.\n# Título   - lista   **negrito**   *itálico*   > citação\n[[Nome de um elemento]] cria um link para ele.'} />
                  <p className="hint">Dica: digite <code>[[</code> para citar outro elemento.</p>
                </>}
          </section>
        )}

        {(def.fields.length > 0 || def.hierarchical) && (
          <section className="block grid2">
            {def.hierarchical && (
              <SelectField label={e.kind === 'location' ? 'Fica dentro de' : 'Subordinada a'} value={e.parentId ?? ''}
                onChange={(v) => up({ parentId: v || null })}
                options={[{ value: '', label: '— nenhum —' }, ...sameKind.map((x) => ({ value: x.id, label: x.name }))]} />
            )}
            {def.fields.map((f) => f.ref
              ? <SelectField key={f.key} label={f.label} value={e.fields[f.key] ?? ''}
                  onChange={(v) => up((c) => ({ fields: { ...c.fields, [f.key]: v } }))}
                  options={[{ value: '', label: '— nenhum —' }, ...d.entities.filter((x) => x.kind === f.ref && x.id !== e.id).map((x) => ({ value: x.id, label: x.name }))]} />
              : <AutoText key={f.key} label={f.label} multiline={f.multiline} rows={2} value={e.fields[f.key] ?? ''}
                  className={f.multiline ? 'span2' : ''} saveKey={`${e.id}:f:${f.key}`}
                  onCommit={(v) => up((c) => ({ fields: { ...c.fields, [f.key]: v } }))} />)}
          </section>
        )}

        <CustomFields e={e} up={up} />

        <section className={`block secret ${showSecret ? '' : 'veiled'}`}>
          <div className="block-head">
            <h4><Lock size={14} /> Segredos do mestre</h4>
            <Btn size="sm" variant="ghost" icon={showSecret ? <EyeOff size={14} /> : <Eye size={14} />} onClick={() => setShowSecret(!showSecret)}>
              {showSecret ? 'Ocultar' : 'Mostrar'}
            </Btn>
          </div>
          {showSecret
            ? <>
                <AutoText multiline rows={2} value={e.secret} saveKey={`${e.id}:secret`} onCommit={(secret) => up({ secret })} suggest={suggest}
                  ariaLabel="Observações secretas" placeholder="Informações que os jogadores não podem ver" />
                <SecretList e={e} up={up} suggest={suggest} />
              </>
            : <p className="muted small">Oculto — útil quando a tela está à vista dos jogadores.</p>}
        </section>

        <section className="block">
          <h4>Etiquetas</h4>
          <TagInput tags={e.tags} suggestions={allTags} onChange={(tags) => up({ tags })} />
        </section>

        <Connections e={e} conns={conns} />

        <MentionedIn e={e} />

        {sessions.length > 0 && (
          <section className="block">
            <h4><CalendarDays size={14} /> Aparece nas sessões</h4>
            <ul className="link-list">
              {sessions.map((s) => (
                <li key={s.id}><button type="button" className="link-row" onClick={() => go(e.campaignId, 'sessoes', s.id)}>
                  <span className="session-num">{s.number}</span><span className="grow">{s.title}</span><span className="muted small">{s.date}</span>
                </button></li>
              ))}
            </ul>
          </section>
        )}

        <footer className="sheet-foot muted small">
          Criado em {fmtDate(e.createdAt)} · atualizado {relTime(e.updatedAt)}
        </footer>
      </div>
    </div>
  );
}

function MentionedIn({ e }: { e: Entity }) {
  const d = useCampaign();
  const { openEntity } = useUI();
  const m = d.mentions.get(e.id);
  if (!m || (!m.entities.length && !m.sessions.length)) return null;
  return (
    <section className="block">
      <h4><Quote size={14} /> Citado em <span className="count">{m.entities.length + m.sessions.length}</span></h4>
      <ul className="link-list">
        {m.entities.map((o) => (
          <li key={o.id}><button type="button" className="link-row" onClick={() => openEntity(o.id)}>
            <Avatar e={o} size={22} /><span className="grow">{o.name}</span><span className="muted small">{KINDS[o.kind].label}</span>
          </button></li>
        ))}
        {m.sessions.map((s) => (
          <li key={s.id}><button type="button" className="link-row" onClick={() => go(e.campaignId, 'sessoes', s.id)}>
            <span className="session-num">{s.number}</span><span className="grow">{s.title}</span><span className="muted small">Sessão</span>
          </button></li>
        ))}
      </ul>
    </section>
  );
}

function SecretList({ e, up, suggest }: { e: Entity; up: (p: Patch<Entity>) => void; suggest: (q: string) => string[] }) {
  const d = useCampaign();
  const { openEntity } = useUI();
  const [picking, setPicking] = useState<Id | null>(null);
  const list = secretsOf(e);
  const edit = (fn: (cur: SecretItem[]) => SecretItem[]) => up((c) => ({ secrets: fn(secretsOf(c)) }));
  const set = (id: Id, patch: Partial<SecretItem>) => edit((cur) => cur.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const setClues = (id: Id, fn: (ids: Id[]) => Id[]) => edit((cur) => cur.map((x) => (x.id === id ? { ...x, clueIds: fn(x.clueIds) } : x)));
  const lastPlayed = [...d.sessions].filter((s) => s.status === 'done').sort((a, b) => b.number - a.number)[0];
  const add = () => edit((cur) => [...cur, { id: uid(), text: '', clueIds: [], revealed: false, revealedIn: null }]);
  return (
    <div className="secret-list">
      <div className="block-head">
        <h5><KeyRound size={13} /> Segredos a descobrir <span className="count">{list.length}</span></h5>
        <Btn size="sm" variant="ghost" icon={<Plus size={14} />} onClick={add}>Segredo</Btn>
      </div>
      {list.length === 0 && <p className="muted small">Algo que os jogadores podem descobrir. Ligue cada um a {CLUES_GOAL} pistas (lugares, pessoas ou objetos onde ele aparece) para a trama não travar.</p>}
      <ul>
        {list.map((x) => {
          const clues = x.clueIds.map((c) => d.byId.get(c)).filter(Boolean) as Entity[];
          const low = !x.revealed && clues.length < CLUES_GOAL;
          return (
            <li key={x.id} className={`secret-item ${x.revealed ? 'is-revealed' : ''}`}>
              <div className="row gap">
                <AutoText value={x.text} saveKey={`${e.id}:sec:${x.id}`} onCommit={(text) => set(x.id, { text })} className="grow"
                  placeholder="Ex.: Lira é irmã do capitão" ariaLabel="Texto do segredo" suggest={suggest} autoFocus={!x.text} />
                <Btn size="sm" variant={x.revealed ? 'subtle' : 'ghost'} icon={x.revealed ? <Eye size={14} /> : <EyeOff size={14} />} aria-pressed={x.revealed}
                  onClick={() => set(x.id, { revealed: !x.revealed, revealedIn: !x.revealed ? lastPlayed?.id ?? null : null })}
                  title={x.revealed ? 'Revelado aos jogadores. Clique para desfazer' : 'Marcar como revelado'}>{x.revealed ? 'Revelado' : 'Oculto'}</Btn>
                <Btn size="sm" variant="ghost" icon={<X size={14} />} aria-label="Remover segredo" title="Remover segredo"
                  onClick={() => edit((cur) => cur.filter((y) => y.id !== x.id))} />
              </div>
              <div className="clue-row">
                <span className={`clue-count ${low ? 'low' : ''}`} title={low ? `A regra das ${CLUES_GOAL} pistas sugere pelo menos ${CLUES_GOAL}` : undefined}>
                  <SearchIcon size={12} /> {clues.length}/{CLUES_GOAL} pistas
                </span>
                {clues.map((c) => (
                  <span key={c.id} className="linked-chip">
                    <button type="button" onClick={() => openEntity(c.id)}><Avatar e={c} size={18} />{c.name}</button>
                    <button type="button" className="x" aria-label={`Remover pista ${c.name}`} title="Remover pista"
                      onClick={() => setClues(x.id, (ids) => ids.filter((y) => y !== c.id))}><X size={11} /></button>
                  </span>
                ))}
                <Btn size="sm" variant="ghost" icon={picking === x.id ? <X size={13} /> : <Plus size={13} />} onClick={() => setPicking(picking === x.id ? null : x.id)}>
                  {picking === x.id ? 'Fechar' : 'Pista'}
                </Btn>
                {x.revealed && (
                  <select className="input input-sm" aria-label="Revelado na sessão" value={x.revealedIn ?? ''} onChange={(ev) => set(x.id, { revealedIn: ev.target.value || null })}>
                    <option value="">sessão não anotada</option>
                    {[...d.sessions].sort((a, b) => b.number - a.number).map((s) => <option key={s.id} value={s.id}>na sessão {s.number}</option>)}
                  </select>
                )}
              </div>
              {picking === x.id && <EntityPicker exclude={[e.id, ...x.clueIds]} onPick={(c) => setClues(x.id, (ids) => (ids.includes(c.id) ? ids : [...ids, c.id]))} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function CategoryInput({ e, onCommit }: { e: Entity; onCommit: (v: string) => void }) {
  const listId = `cat-${e.id}`;
  const d = useCampaign();
  const used = [...new Set([...KINDS[e.kind].categories, ...d.entities.filter((x) => x.kind === e.kind && x.id !== e.id).map((x) => x.category).filter(Boolean)])];
  return (
    <div className="cat-wrap">
      <AutoText value={e.category} saveKey={`${e.id}:cat`} onCommit={(v) => onCommit(v.trim())} list={listId}
        inputClass="cat-input" ariaLabel="Categoria" placeholder="Categoria" />
      <datalist id={listId}>{used.map((c) => <option key={c} value={c} />)}</datalist>
    </div>
  );
}

function CustomFields({ e, up }: { e: Entity; up: (p: Patch<Entity>) => void }) {
  const set = (id: Id, patch: Partial<Entity['customFields'][number]>) =>
    up((c) => ({ customFields: c.customFields.map((f) => (f.id === id ? { ...f, ...patch } : f)) }));
  return (
    <section className="block">
      <div className="block-head">
        <h4>Campos personalizados</h4>
        <Btn size="sm" variant="ghost" icon={<Plus size={14} />} onClick={() => up((c) => ({ customFields: [...c.customFields, { id: uid(), label: 'Novo campo', value: '' }] }))}>Campo</Btn>
      </div>
      {e.customFields.length === 0 && <p className="muted small">Ex.: Classe, Nível, Alinhamento, Lealdade… cada sistema tem os seus.</p>}
      {e.customFields.map((f) => (
        <div key={f.id} className={`custom-field ${f.secret ? 'is-secret' : ''}`}>
          <AutoText value={f.label} saveKey={`${e.id}:cf:${f.id}:l`} onCommit={(label) => set(f.id, { label })} inputClass="cf-label" />
          <AutoText value={f.value} saveKey={`${e.id}:cf:${f.id}:v`} onCommit={(value) => set(f.id, { value })} className="grow" placeholder="Valor" />
          <Btn size="sm" variant="ghost" icon={<Lock size={14} />} aria-pressed={!!f.secret} title={f.secret ? 'Secreto (só o mestre)' : 'Marcar como secreto'}
            aria-label="Alternar segredo" onClick={() => set(f.id, { secret: !f.secret })} className={f.secret ? 'on' : ''} />
          <Btn size="sm" variant="ghost" icon={<X size={14} />} aria-label="Remover campo" title="Remover campo"
            onClick={() => up((c) => ({ customFields: c.customFields.filter((x) => x.id !== f.id) }))} />
        </div>
      ))}
    </section>
  );
}

function Connections({ e, conns }: { e: Entity; conns: Connection[] }) {
  const d = useCampaign();
  const { openEntity, toast } = useUI();
  const [adding, setAdding] = useState(false);
  const [typeId, setTypeId] = useState<string>(d.campaign.relationTypes[0]?.id ?? '');
  const [custom, setCustom] = useState('');

  const notes = conns.filter((c) => c.other.kind === 'note' && c.source === 'rel');
  const others = conns.filter((c) => !(c.other.kind === 'note' && c.source === 'rel'));

  const add = async (other: Entity) => {
    const r = await save(() => createRelationship(e.campaignId, e.id, other.id, typeId === '__custom' ? null : typeId || null, typeId === '__custom' ? custom.trim() : ''));
    if (r) { setAdding(false); setCustom(''); toast(`Conectado a ${other.name}`); }
  };

  const newNote = async () => {
    const n = await save(() => createEntity(e.campaignId, 'note', { name: `Nota sobre ${e.name}`, category: 'Livre' }));
    if (!n) return;
    await save(() => createRelationship(e.campaignId, n.id, e.id, null, 'sobre'));
    openEntity(n.id);
  };

  const row = (c: Connection) => (
    <li key={c.key} className="conn">
      <button type="button" className="link-row" onClick={() => openEntity(c.other.id)} title={`Abrir ${c.other.name}`}>
        <span className="conn-label" style={{ '--c': c.color } as React.CSSProperties}>{c.outgoing ? c.label : `← ${c.label}`}</span>
        <Avatar e={c.other} size={22} />
        <span className="grow">{c.other.name}</span>
        <ChevronRight size={14} className="muted" />
      </button>
      {c.relId && <Btn size="sm" variant="ghost" icon={<X size={13} />} aria-label="Remover conexão" title="Remover conexão" onClick={() => save(() => deleteRelationship(c.relId!))} />}
    </li>
  );

  return (
    <>
      <section className="block">
        <div className="block-head">
          <h4><Link2 size={14} /> Conexões <span className="count">{others.length}</span></h4>
          <Btn size="sm" variant={adding ? 'ghost' : 'subtle'} icon={adding ? <X size={14} /> : <Plus size={14} />} onClick={() => setAdding(!adding)}>
            {adding ? 'Cancelar' : 'Conectar'}
          </Btn>
        </div>
        {adding && (
          <div className="conn-add">
            <div className="row gap">
              <span className="muted small">{e.name}</span>
              <select className="input" value={typeId} onChange={(ev) => setTypeId(ev.target.value)} aria-label="Tipo de relação">
                {d.campaign.relationTypes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                <option value="__custom">Rótulo personalizado…</option>
              </select>
              {typeId === '__custom' && <input className="input" value={custom} onChange={(ev) => setCustom(ev.target.value)} placeholder="ex.: deve um favor a" />}
            </div>
            <EntityPicker onPick={add} exclude={[e.id]} />
          </div>
        )}
        {others.length ? <ul className="link-list">{others.map(row)}</ul> : !adding && <p className="muted small">Nenhuma conexão ainda.</p>}
      </section>
      {e.kind !== 'note' && (
        <section className="block">
          <div className="block-head">
            <h4>Anotações vinculadas <span className="count">{notes.length}</span></h4>
            <Btn size="sm" variant="subtle" icon={<Plus size={14} />} onClick={newNote}>Nova nota</Btn>
          </div>
          {notes.length ? (
            <ul className="note-previews">
              {notes.map((c) => (
                <li key={c.key}>
                  <button type="button" className="note-preview" onClick={() => openEntity(c.other.id)}>
                    <strong>{c.other.name}</strong>
                    <span className="muted small clamp2">{c.other.summary || c.other.content || 'Sem conteúdo'}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="muted small">Nenhuma anotação ligada a este elemento.</p>}
        </section>
      )}
    </>
  );
}
