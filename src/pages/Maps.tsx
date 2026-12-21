import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Map as MapIcon, Plus, ArrowLeft, Trash2, Globe, ExternalLink, Image as ImageIcon, ImagePlus, ImageOff, Eye, EyeOff,
  X, Copy, Link2, Search, Pencil, ChevronRight, Upload, Download, MapPin as PinIcon, Loader2,
} from 'lucide-react';
import { db } from '../db/db';
import type { CampaignMap, Id, MapLink, MapPin } from '../db/types';
import { createMap, deleteMap, safeUrl, uid, updateMap } from '../db/repo';
import { useCampaign, useLinkSuggest } from '../lib/campaign';
import { KINDS } from '../lib/kinds';
import { go, href, useRoute } from '../lib/router';
import { useUI } from '../lib/store';
import { save } from '../lib/save';
import { AutoText, Avatar, Btn, Empty, SelectField } from '../components/ui';
import { EntityPicker } from '../components/EntityPicker';
import { MapViewer, PIN_COLORS, PinBadge, fmtNum, pinTitle, type MapViewerHandle } from '../components/MapViewer';
import '../maps.css';

// ---------- utilidades ----------

/** Reduz a imagem do mapa para no máx. 4096 px de lado (webp 0.85) e devolve o tamanho final. */
async function shrinkMap(file: Blob, max = 4096): Promise<{ data: string; w: number; h: number }> {
  if (!file.type.startsWith('image/')) throw new Error('O arquivo não é uma imagem.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Não deu para ler essa imagem.')); i.src = url;
    });
    const w0 = img.naturalWidth || 1024; const h0 = img.naturalHeight || 1024; // SVG sem tamanho
    const k = Math.min(1, max / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL('image/webp', 0.85), w: c.width, h: c.height };
  } finally { URL.revokeObjectURL(url); }
}

const domainOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
const isImageUrl = (url: string) => { try { return /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(new URL(url).pathname); } catch { return false; } };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const imageFile = (dt: DataTransfer | null) => [...(dt?.files ?? [])].find((f) => f.type.startsWith('image/'));
const isField = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]');

/** Baixa a imagem de um link (só quando o usuário pede). Muitos sites bloqueiam: aí explica o caminho manual. */
async function fetchImage(url: string): Promise<Blob> {
  let r: Response;
  try { r = await fetch(url, { referrerPolicy: 'no-referrer', credentials: 'omit' }); }
  catch { throw new Error('Esse site não deixa baixar a imagem por aqui. Salve a imagem no computador e envie o arquivo.'); }
  if (!r.ok) throw new Error(`O site respondeu com erro ${r.status}.`);
  const b = await r.blob();
  if (!b.type.startsWith('image/')) throw new Error('O link não devolveu uma imagem.');
  if (b.size > 40 * 1024 * 1024) throw new Error('Imagem grande demais (mais de 40 MB).');
  return b;
}

/** Colar (Ctrl+V) e arrastar-e-soltar: imagem vira imagem do mapa; link vira link. */
function useIntake(onImage: (f: Blob) => void, onUrl: (u: string) => void) {
  const fns = useRef({ onImage, onUrl }); fns.current = { onImage, onUrl };
  useEffect(() => {
    const h = (e: ClipboardEvent) => {
      if (useUI.getState().confirmReq || useUI.getState().drawer.length) return;
      const f = imageFile(e.clipboardData);
      if (f) { e.preventDefault(); fns.current.onImage(f); return; }
      if (isField(e.target)) return;
      const text = e.clipboardData?.getData('text')?.trim();
      if (text && /^https?:\/\/\S+$/i.test(text)) { e.preventDefault(); fns.current.onUrl(text); }
    };
    document.addEventListener('paste', h);
    return () => document.removeEventListener('paste', h);
  }, []);
  const [over, setOver] = useState(false);
  const zone = {
    onDragOver: (e: React.DragEvent) => {
      const t = e.dataTransfer.types;
      if (t.includes('Files') || t.includes('text/uri-list')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true); }
    },
    onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); },
    onDrop: (e: React.DragEvent) => {
      setOver(false);
      const f = imageFile(e.dataTransfer);
      if (f) { e.preventDefault(); fns.current.onImage(f); return; }
      const u = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')).split('\n').find((l) => l && !l.startsWith('#'))?.trim();
      if (u) { e.preventDefault(); fns.current.onUrl(u); }
    },
  };
  return { over, zone };
}

// ---------- página ----------

export function MapsPage() {
  const { campaign } = useCampaign();
  const { sub } = useRoute();
  const maps = useLiveQuery(() => db.maps.where('campaignId').equals(campaign.id).toArray(), [campaign.id]);
  if (!maps) return null;
  if (sub) {
    const m = maps.find((x) => x.id === sub);
    return m ? <MapEditor key={m.id} m={m} maps={maps} /> : (
      <div className="page"><Empty icon={<MapIcon size={28} />} title="Mapa não encontrado"><a className="btn btn-subtle btn-md" href={href(campaign.id, 'mapas')}>Ver mapas</a></Empty></div>
    );
  }
  return <MapList maps={maps} />;
}

function MapList({ maps }: { maps: CampaignMap[] }) {
  const { campaign, byId } = useCampaign();
  const toast = useUI((s) => s.toast);
  // miniaturas: só nesta tela (no editor carrega apenas a imagem do mapa aberto)
  const thumbs = useLiveQuery(async () => {
    const t = new Map<Id, string>();
    (await db.mapImages.where('campaignId').equals(campaign.id).toArray()).forEach((i) => t.set(i.id, i.data));
    return t;
  }, [campaign.id]);
  const sorted = useMemo(() => [...maps].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')), [maps]);
  const create = async (patch: Partial<CampaignMap> = {}) => {
    const m = await save(() => createMap(campaign.id, patch));
    if (m) go(campaign.id, 'mapas', m.id);
  };
  const fromImage = async (f: Blob) => {
    try {
      const r = await shrinkMap(f);
      const name = f instanceof File && f.name ? f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Novo mapa' : 'Novo mapa';
      await create({ name, image: r.data, imageW: r.w, imageH: r.h });
      toast('Mapa criado com a imagem.');
    } catch (err) { toast(err instanceof Error ? err.message : 'Falha ao ler a imagem.', 'error'); }
  };
  const fromUrl = (raw: string) => {
    const url = safeUrl(raw);
    if (!url) { toast('Link inválido: use um endereço http:// ou https://.', 'error'); return; }
    create({ name: domainOf(url), links: [{ id: uid(), label: domainOf(url), url }] });
  };
  const { over, zone } = useIntake(fromImage, fromUrl);

  return (
    <div className={`page atlas-list ${over ? 'drop-over' : ''}`} {...zone}>
      <header className="page-head">
        <div><p className="eyebrow">Mundo</p><h1>Mapas <span className="count big">{maps.length}</span></h1></div>
        <Btn variant="primary" icon={<Plus size={16} />} onClick={() => create()}>Novo mapa</Btn>
      </header>
      {maps.length === 0 ? (
        <Empty icon={<MapIcon size={28} />} title="Nenhum mapa">
          <p className="muted atlas-empty-text">
            Envie a imagem de um mapa e marque nele locais, personagens e outros mapas (reino › cidade › taverna).
            Se o mapa mora em outro site, guarde o link aqui e abra com um clique.
          </p>
          <p className="muted small">Dica: arraste uma imagem para esta tela ou cole com Ctrl+V para criar um mapa na hora.</p>
          <Btn variant="primary" icon={<Plus size={16} />} onClick={() => create()}>Criar o primeiro</Btn>
        </Empty>
      ) : (
        <ul className="atlas-cards">
          {sorted.map((m) => {
            const t = thumbs?.get(m.id);
            const loc = m.locationId ? byId.get(m.locationId) : undefined;
            return (
              <li key={m.id}>
                <a className="atlas-card" href={href(campaign.id, 'mapas', m.id)}>
                  <span className="atlas-thumb">
                    {t ? <img src={t} alt="" loading="lazy" /> : (
                      <span className="atlas-thumb-empty">
                        {m.links.length ? <><Globe size={26} /><span className="small truncate">{domainOf(m.links[0].url)}</span></> : <MapIcon size={26} />}
                      </span>
                    )}
                  </span>
                  <span className="atlas-card-body">
                    <strong className="truncate">{m.name}</strong>
                    <span className="muted small">{plural(m.pins.length, 'marcador', 'marcadores')} · {plural(m.links.length, 'link', 'links')}</span>
                    {loc && <span className="small atlas-card-loc"><PinIcon size={12} style={{ color: KINDS.location.color }} /> {loc.name}</span>}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
      {over && <div className="atlas-drop-veil" aria-hidden><ImagePlus size={28} /> Solte para criar um mapa</div>}
    </div>
  );
}

// ---------- editor ----------

function MapEditor({ m, maps }: { m: CampaignMap; maps: CampaignMap[] }) {
  const d = useCampaign();
  const { openEntity, confirm, toast } = useUI();
  const suggest = useLinkSuggest();
  const image = useLiveQuery(async () => (await db.mapImages.get(m.id))?.data ?? '', [m.id], null as string | null);
  const viewer = useRef<MapViewerHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<Id | null>(null);
  const [editing, setEditing] = useState<Id | null>(null);
  const [fresh, setFresh] = useState<Id | null>(null);
  const [busy, setBusy] = useState(false);
  const up = (patch: Partial<CampaignMap>) => save(() => updateMap(m.id, patch));
  // listas são relidas do banco na hora de gravar: duas edições seguidas não se atropelam
  const upList = (fn: (cur: CampaignMap) => Partial<CampaignMap>) => save(async () => {
    const cur = await db.maps.get(m.id); if (cur) await updateMap(m.id, fn(cur));
  });
  const setPin = (id: Id, patch: Partial<MapPin>) => upList((c) => ({ pins: c.pins.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  const parent = maps.find((o) => o.id !== m.id && o.pins.some((p) => p.mapId === m.id));
  const locations = useMemo(() => d.entities.filter((e) => e.kind === 'location').sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')), [d.entities]);
  const loc = m.locationId ? d.byId.get(m.locationId) : undefined;

  const setImage = async (file: Blob, ask = false) => {
    if (ask && image && !(await confirm({ title: 'Trocar a imagem do mapa?', message: 'Os marcadores continuam no mesmo ponto relativo da nova imagem.', confirmLabel: 'Trocar' }))) return;
    setBusy(true);
    try {
      const r = await shrinkMap(file);
      // a escala está em px da imagem: acompanha a mudança de tamanho
      const scale = m.scale && m.imageW ? { ...m.scale, px: (m.scale.px * r.w) / m.imageW } : m.scale;
      await up({ image: r.data, imageW: r.w, imageH: r.h, scale });
      toast(image ? 'Imagem trocada.' : 'Imagem adicionada.');
    } catch (err) { toast(err instanceof Error ? err.message : 'Falha ao ler a imagem.', 'error'); }
    finally { setBusy(false); }
  };
  const importLink = async (l: MapLink) => {
    setBusy(true);
    try { const b = await fetchImage(l.url); setBusy(false); await setImage(b, true); }
    catch (err) { toast(err instanceof Error ? err.message : 'Falha ao baixar a imagem.', 'error'); }
    finally { setBusy(false); }
  };
  const removeImage = async () => {
    if (!(await confirm({ title: 'Remover a imagem?', message: 'Os marcadores ficam guardados e voltam a aparecer se você enviar outra imagem.', confirmLabel: 'Remover', danger: true }))) return;
    await up({ image: '' });
    toast('Imagem removida.');
  };

  const addLink = (raw: string) => {
    const url = safeUrl(raw);
    if (!url) { toast('Link inválido: use um endereço http:// ou https://.', 'error'); return false; }
    if (m.links.some((l) => l.url === url)) { toast('Esse link já está na lista.', 'info'); return false; }
    const l: MapLink = { id: uid(), label: domainOf(url), url };
    upList((c) => ({ links: [...c.links, l] }));
    toast(isImageUrl(url) ? 'Link de imagem adicionado. Use "Prévia" para ver.' : 'Link adicionado.');
    return true;
  };
  const removeLink = (l: MapLink) => {
    upList((c) => ({ links: c.links.filter((x) => x.id !== l.id) }));
    toast('Link removido.', 'ok', { label: 'Desfazer', run: () => upList((c) => ({ links: [...c.links, l] })) });
  };

  const { over, zone } = useIntake((f) => setImage(f, true), addLink);

  const addPin = (x: number, y: number) => {
    const p: MapPin = { id: uid(), x, y, label: '', entityId: null, mapId: null, color: PIN_COLORS[0], note: '' };
    upList((c) => ({ pins: [...c.pins, p] }));
    setFresh(p.id); setSelected(p.id); setEditing(p.id);
    toast('Marcador adicionado.');
  };
  const deletePin = (p: MapPin) => {
    upList((c) => ({ pins: c.pins.filter((x) => x.id !== p.id) }));
    setSelected(null); if (editing === p.id) setEditing(null);
    toast('Marcador excluído.', 'ok', { label: 'Desfazer', run: () => upList((c) => ({ pins: [...c.pins, p] })) });
  };
  const openPin = (p: MapPin, target: 'entity' | 'map') => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (target === 'entity' && p.entityId && d.byId.has(p.entityId)) openEntity(p.entityId);
    else if (target === 'map' && p.mapId) go(d.campaign.id, 'mapas', p.mapId);
  };
  const createFor = async (p: MapPin) => {
    const e = p.entityId ? d.byId.get(p.entityId) : undefined;
    const nm = await save(() => createMap(d.campaign.id, { name: pinTitle(p, d.byId, maps) === 'Marcador' ? 'Novo mapa' : pinTitle(p, d.byId, maps), locationId: e?.kind === 'location' ? e.id : null }));
    if (!nm) return;
    await setPin(p.id, { mapId: nm.id });
    toast('Mapa criado e ligado ao marcador.', 'ok', { label: 'Abrir', run: () => go(d.campaign.id, 'mapas', nm.id) });
  };

  const remove = async () => {
    if (!(await confirm({ title: `Excluir o mapa "${m.name}"?`, message: 'A imagem, os marcadores e os links deste mapa serão apagados. Os elementos ligados continuam existindo.', confirmLabel: 'Excluir', danger: true }))) return;
    await save(() => deleteMap(m.id));
    go(d.campaign.id, 'mapas');
    toast('Mapa excluído.');
  };

  const editingPin = editing ? m.pins.find((p) => p.id === editing) : undefined;
  const pickFile = () => fileInput.current?.click();

  return (
    <div className="page atlas-editor">
      <header className="atlas-head">
        <nav className="atlas-crumbs" aria-label="Caminho">
          <a href={href(d.campaign.id, 'mapas')}><ArrowLeft size={14} /> Mapas</a>
          {parent && <><ChevronRight size={14} aria-hidden /><a href={href(d.campaign.id, 'mapas', parent.id)}>{parent.name}</a></>}
          <ChevronRight size={14} aria-hidden />
        </nav>
        <AutoText value={m.name} saveKey={`${m.id}:name`} onCommit={(name) => up({ name: name.trim() || 'Mapa sem nome' })} inputClass="title-input" className="grow" ariaLabel="Nome do mapa" />
        {busy && <Loader2 size={16} className="spin muted" aria-label="Processando imagem" />}
        <Btn variant="ghost" icon={<Trash2 size={16} />} aria-label="Excluir mapa" title="Excluir mapa" onClick={remove} />
      </header>

      <div className="atlas-layout">
        <section className={`atlas-main ${over ? 'drop-over' : ''}`} {...zone} aria-label="Imagem do mapa">
          {image === null ? <p className="muted pad">Abrindo o mapa…</p> : image ? (
            <MapViewer
              ref={viewer} map={m} image={image} maps={maps} selected={selected} onSelect={setSelected} fresh={fresh}
              onAddPin={addPin} onMovePin={(id, x, y) => setPin(id, { x, y })} onOpenPin={openPin}
              onEditPin={(p) => { setEditing(p.id); setSelected(null); }} onDeletePin={deletePin}
              onSaveScale={(scale) => up({ scale })}
              tools={<>
                <Btn size="sm" variant="ghost" icon={<Upload size={15} />} onClick={pickFile} aria-label="Trocar imagem" title="Trocar imagem (também dá para arrastar ou colar)" />
                <Btn size="sm" variant="ghost" icon={<ImageOff size={15} />} onClick={removeImage} aria-label="Remover imagem" title="Remover imagem" />
              </>}
            />
          ) : (
            <NoImage m={m} onPick={pickFile} />
          )}
          {over && <div className="atlas-drop-veil" aria-hidden><ImagePlus size={28} /> Solte a imagem ou o link aqui</div>}
        </section>

        <aside className="atlas-side">
          {editingPin && (
            <PinEditor key={editingPin.id} p={editingPin} m={m} maps={maps} onChange={(patch) => setPin(editingPin.id, patch)}
              onDelete={() => deletePin(editingPin)} onClose={() => setEditing(null)} onCreateMap={() => createFor(editingPin)} />
          )}

          <section className="block">
            <AutoText label="Descrição" multiline rows={2} value={m.description} saveKey={`${m.id}:desc`} onCommit={(description) => up({ description })} suggest={suggest} placeholder="Região, época, o que os jogadores já conhecem…" />
            <div className="row gap-sm atlas-loc">
              <SelectField label="Representa o local" className="grow" value={m.locationId ?? ''} onChange={(v) => up({ locationId: v || null })}
                options={[{ value: '', label: '— nenhum —' }, ...locations.map((e) => ({ value: e.id, label: e.name }))]} />
              {loc && <Btn variant="ghost" icon={<ExternalLink size={15} />} onClick={() => openEntity(loc.id)} aria-label={`Abrir ficha de ${loc.name}`} title={`Abrir ficha de ${loc.name}`} />}
            </div>
            {m.scale && <p className="muted small">Escala: {fmtNum(m.scale.px)} px = {fmtNum(m.scale.units)} {m.scale.label}</p>}
          </section>

          <LinksBlock m={m} onAdd={addLink} onRemove={removeLink} onImport={importLink}
            onRename={(id, label) => upList((c) => ({ links: c.links.map((l) => (l.id === id ? { ...l, label } : l)) }))} />

          {image && <PinList m={m} maps={maps} selected={selected}
            onFocus={(p) => { viewer.current?.focusPin(p.id); setSelected(p.id); }} onEdit={(p) => setEditing(p.id)} />}
        </aside>
      </div>
      <input ref={fileInput} type="file" accept="image/*" hidden
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setImage(f); }} />
    </div>
  );
}

/** Sem imagem própria: os links ganham destaque ("o mapa está em outro site") e há a área para enviar. */
function NoImage({ m, onPick }: { m: CampaignMap; onPick: () => void }) {
  return (
    <div className="atlas-noimage">
      {m.links.length > 0 && (
        <div className="atlas-elsewhere">
          <p className="eyebrow"><Globe size={13} /> Este mapa está em outro site</p>
          <ul>
            {m.links.map((l) => (
              <li key={l.id}>
                <a className="atlas-big-link" href={l.url} target="_blank" rel="noopener noreferrer" title={`Abrir ${l.url} em nova aba`}>
                  {isImageUrl(l.url) ? <ImageIcon size={18} /> : <Globe size={18} />}
                  <span className="grow"><strong className="block truncate">{l.label}</strong><span className="muted small">{domainOf(l.url)}</span></span>
                  <ExternalLink size={16} />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <button type="button" className="atlas-dropzone" onClick={onPick}>
        <ImagePlus size={30} />
        <strong>{m.links.length ? 'Ou envie a imagem para marcar locais aqui' : 'Envie a imagem do mapa'}</strong>
        <span className="muted small">Clique para escolher, arraste um arquivo ou cole com Ctrl+V. Fica guardada no aparelho, funciona offline.</span>
        {!m.links.length && <span className="muted small">Se o mapa mora em outro site, cole o link em "Links".</span>}
      </button>
    </div>
  );
}

function LinksBlock({ m, onAdd, onRemove, onRename, onImport }: {
  m: CampaignMap; onAdd: (raw: string) => boolean; onRemove: (l: MapLink) => void;
  onRename: (id: Id, label: string) => void; onImport: (l: MapLink) => void;
}) {
  const toast = useUI((s) => s.toast);
  const [draft, setDraft] = useState('');
  const [preview, setPreview] = useState<Set<Id>>(() => new Set());
  const [broken, setBroken] = useState<Set<Id>>(() => new Set());
  const toggle = (id: Id) => setPreview((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const copy = (url: string) => navigator.clipboard?.writeText(url).then(() => toast('Link copiado.'), () => toast('Não deu para copiar.', 'error'));
  return (
    <section className="block">
      <div className="block-head"><h4><Link2 size={14} /> Links {m.links.length > 0 && <span className="count">{m.links.length}</span>}</h4></div>
      <form className="row gap-sm" onSubmit={(e) => { e.preventDefault(); if (draft.trim() && onAdd(draft)) setDraft(''); }}>
        <input className="input grow" inputMode="url" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Cole o link de um site ou imagem…" aria-label="Endereço do link" />
        <Btn type="submit" icon={<Plus size={16} />} aria-label="Adicionar link" title="Adicionar link" disabled={!draft.trim()} />
      </form>
      {!m.links.length && <p className="muted small">Mapa interativo em outro site, imagem hospedada, referência… Dica: colar um link fora dos campos também adiciona.</p>}
      <ul className="atlas-links">
        {m.links.map((l) => {
          const img = isImageUrl(l.url);
          return (
            <li key={l.id} className="atlas-link">
              <div className="row gap-sm">
                <span className="atlas-link-ico" title={img ? 'Link de imagem' : 'Site'}>{img ? <ImageIcon size={16} /> : <Globe size={16} />}</span>
                <div className="grow">
                  <AutoText value={l.label} saveKey={`${m.id}:link:${l.id}`} onCommit={(label) => onRename(l.id, label.trim() || domainOf(l.url))} inputClass="input-sm atlas-link-label" ariaLabel="Rótulo do link" />
                  <span className="muted small truncate block" title={l.url}>{domainOf(l.url)}</span>
                </div>
                <a className="btn btn-ghost btn-sm btn-icon" href={l.url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${l.label} em nova aba`} title="Abrir em nova aba"><ExternalLink size={15} /></a>
                <Btn size="sm" variant="ghost" icon={<Copy size={14} />} onClick={() => copy(l.url)} aria-label="Copiar link" title="Copiar link" />
                <Btn size="sm" variant="ghost" icon={<X size={14} />} onClick={() => onRemove(l)} aria-label={`Remover link ${l.label}`} title="Remover link" />
              </div>
              {img && (
                <div className="row gap-sm wrap atlas-link-actions">
                  <Btn size="sm" variant="ghost" icon={preview.has(l.id) ? <EyeOff size={14} /> : <Eye size={14} />} onClick={() => toggle(l.id)} aria-pressed={preview.has(l.id)}
                    title="A imagem só é carregada do outro site quando você pede (o site fica sabendo do acesso).">
                    {preview.has(l.id) ? 'Fechar prévia' : 'Prévia'}
                  </Btn>
                  <Btn size="sm" variant="ghost" icon={<Download size={14} />} onClick={() => onImport(l)}
                    title="Baixa a imagem e guarda no mapa, para usar offline e pôr marcadores. Alguns sites não permitem.">
                    Usar como imagem do mapa
                  </Btn>
                </div>
              )}
              {preview.has(l.id) && (
                broken.has(l.id)
                  ? <p className="muted small">Não deu para carregar a prévia (o site pode bloquear). Abra em nova aba.</p>
                  : (
                    <a href={l.url} target="_blank" rel="noopener noreferrer" className="atlas-link-preview" title="Abrir a imagem em nova aba">
                      <img src={l.url} alt={`Prévia de ${l.label}`} referrerPolicy="no-referrer" loading="lazy" onError={() => setBroken((s) => new Set(s).add(l.id))} />
                    </a>
                  )
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function PinList({ m, maps, selected, onFocus, onEdit }: {
  m: CampaignMap; maps: CampaignMap[]; selected: Id | null; onFocus: (p: MapPin) => void; onEdit: (p: MapPin) => void;
}) {
  const { byId } = useCampaign();
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const nq = q.trim().toLocaleLowerCase('pt-BR');
    return m.pins.map((p) => ({ p, title: pinTitle(p, byId, maps) }))
      .filter((r) => !nq || r.title.toLocaleLowerCase('pt-BR').includes(nq))
      .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
  }, [m.pins, byId, maps, q]);
  return (
    <section className="block">
      <div className="block-head"><h4><PinIcon size={14} /> Marcadores {m.pins.length > 0 && <span className="count">{m.pins.length}</span>}</h4></div>
      {m.pins.length === 0 ? (
        <p className="muted small">Ligue "Editar marcadores" e clique no mapa para marcar locais, personagens ou a entrada de outro mapa.</p>
      ) : (
        <>
          {m.pins.length > 3 && (
            <div className="atlas-search">
              <Search size={14} aria-hidden />
              <input className="input input-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar marcador…" aria-label="Buscar marcador" />
            </div>
          )}
          <ul className="atlas-pin-list">
            {rows.map(({ p, title }) => {
              const e = p.entityId ? byId.get(p.entityId) : undefined;
              return (
                <li key={p.id} className={selected === p.id ? 'active' : ''}>
                  <button type="button" className="atlas-pin-row" onClick={() => onFocus(p)} title="Centralizar no mapa">
                    <PinBadge p={p} e={e} size={22} />
                    <span className="grow truncate">{title}</span>
                    {e && <span className="muted small">{KINDS[e.kind].label}</span>}
                  </button>
                  <Btn size="sm" variant="ghost" icon={<Pencil size={13} />} onClick={() => onEdit(p)} aria-label={`Editar ${title}`} title="Editar marcador" />
                </li>
              );
            })}
            {!rows.length && <li className="muted small">Nada encontrado.</li>}
          </ul>
        </>
      )}
    </section>
  );
}

function PinEditor({ p, m, maps, onChange, onDelete, onClose, onCreateMap }: {
  p: MapPin; m: CampaignMap; maps: CampaignMap[]; onChange: (patch: Partial<MapPin>) => void;
  onDelete: () => void; onClose: () => void; onCreateMap: () => void;
}) {
  const { byId } = useCampaign();
  const openEntity = useUI((s) => s.openEntity);
  const e = p.entityId ? byId.get(p.entityId) : undefined;
  const [picking, setPicking] = useState(false);
  const box = useRef<HTMLElement>(null);
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, []);
  const others = maps.filter((x) => x.id !== m.id).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  // local ligado que já tem mapa próprio: sugere a ligação (drill-down)
  const locMap = e?.kind === 'location' && !p.mapId ? others.find((x) => x.locationId === e.id) : undefined;
  return (
    <section ref={box} className="block atlas-pin-editor" aria-label="Editar marcador">
      <div className="block-head">
        <h4><PinBadge p={p} e={e} size={18} /> Marcador</h4>
        <Btn size="sm" variant="ghost" icon={<X size={14} />} onClick={onClose} aria-label="Fechar edição do marcador" title="Fechar" />
      </div>
      <AutoText label="Rótulo" value={p.label} saveKey={`${m.id}:pin:${p.id}:label`} onCommit={(label) => onChange({ label })}
        placeholder={e?.name ?? (p.mapId ? maps.find((x) => x.id === p.mapId)?.name : undefined) ?? 'Nome do marcador'} autoFocus={!p.label && !e} />

      <div className="field">
        <label>Elemento</label>
        {e && !picking ? (
          <div className="row gap-sm">
            <button type="button" className="atlas-entity" onClick={() => openEntity(e.id)} title="Abrir ficha"><Avatar e={e} size={22} /><span className="truncate">{e.name}</span></button>
            <Btn size="sm" variant="ghost" onClick={() => setPicking(true)}>Trocar</Btn>
            <Btn size="sm" variant="ghost" icon={<X size={14} />} onClick={() => onChange({ entityId: null })} aria-label="Desligar elemento" title="Desligar elemento" />
          </div>
        ) : picking || !p.entityId ? (
          picking
            ? <EntityPicker onPick={(x) => { onChange({ entityId: x.id, color: KINDS[x.kind].color }); setPicking(false); }} />
            : <Btn size="sm" icon={<Plus size={14} />} onClick={() => setPicking(true)}>Ligar a um elemento</Btn>
        ) : <p className="muted small">Elemento excluído. <button type="button" className="linklike" onClick={() => onChange({ entityId: null })}>Desligar</button></p>}
      </div>

      <div className="field">
        <label htmlFor={`pm-${p.id}`}>Leva ao mapa</label>
        <div className="row gap-sm">
          <select id={`pm-${p.id}`} className="input grow" value={p.mapId ?? ''} onChange={(ev) => onChange({ mapId: ev.target.value || null })}>
            <option value="">— nenhum —</option>
            {others.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          {!p.mapId && <Btn size="sm" variant="ghost" icon={<Plus size={14} />} onClick={onCreateMap} title="Cria um mapa novo (ex.: a cidade deste ponto) e liga a este marcador">Novo</Btn>}
        </div>
        {locMap && <Btn size="sm" variant="ghost" icon={<MapIcon size={14} />} onClick={() => onChange({ mapId: locMap.id })}>Ligar ao mapa "{locMap.name}"</Btn>}
      </div>

      <div className="field">
        <label>Cor</label>
        <div className="atlas-colors" role="group" aria-label="Cor do marcador">
          {PIN_COLORS.map((c) => (
            <button key={c} type="button" className="atlas-swatch" style={{ background: c }} aria-pressed={p.color === c} aria-label={`Cor ${c}`} title={c} onClick={() => onChange({ color: c })} />
          ))}
          {e && (
            <Btn size="sm" variant="ghost" aria-pressed={p.color === KINDS[e.kind].color} onClick={() => onChange({ color: KINDS[e.kind].color })}
              title={`Cor do tipo (${KINDS[e.kind].label})`}>Cor do tipo</Btn>
          )}
        </div>
      </div>

      <AutoText label="Nota" multiline rows={2} value={p.note} saveKey={`${m.id}:pin:${p.id}:note`} onCommit={(note) => onChange({ note })} placeholder="O que há aqui, quem guarda, perigo…" />
      <div className="row gap-sm">
        <Btn size="sm" variant="danger" icon={<Trash2 size={14} />} onClick={onDelete}>Excluir marcador</Btn>
        <span className="grow" />
        <Btn size="sm" onClick={onClose}>Pronto</Btn>
      </div>
    </section>
  );
}
