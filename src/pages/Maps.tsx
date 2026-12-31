import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Map as MapIcon, Plus, ArrowLeft, Trash2, Globe, ExternalLink, Image as ImageIcon, ImagePlus, ImageOff, Eye, EyeOff, Ellipsis,
  X, Copy, Link2, Search, Pencil, ChevronRight, Upload, Users, Download, MapPin as PinIcon, Loader2, RulerDimensionLine,
} from 'lucide-react';
import { db } from '../db/db';
import type { CampaignMap, Id, MapLink, MapPin } from '../db/types';
import { createBackup } from '../db/io';
import { createMap, deleteMap, safeUrl, uid, updateCampaign, updateMap, type Patch } from '../db/repo';
import { useCampaign, useLinkSuggest } from '../lib/campaign';
import { KINDS } from '../lib/kinds';
import { go, href, useRoute } from '../lib/router';
import { useUI } from '../lib/store';
import { save, saved, settled } from '../lib/save';
import { fmtNum, plural } from '../lib/format';
import { newStep } from '../lib/history';
import { shrinkImage } from '../lib/image';
import { COMPACT, hasTouch, isCompact, isTouch } from '../lib/device';
import { useMedia } from '../lib/narrow';
import { remember } from '../lib/remember';
import { replaceUrl } from '../lib/layers';
import { cleanLook, colorFor, DEFAULT_BRUSH, isFiltering, isHex, nextText, NO_FILTER, passes, pinName, pinTitle, type Brush, type PinFilter } from '../lib/pins';
import { norm } from '../lib/search';
import { AutoText, Btn, Empty, SelectField } from '../components/ui';
import { HoldBtn } from '../components/motion';
import { MapViewer, PARTY, type MapMode, type MapViewerHandle } from '../components/MapViewer';
import { MapHelp } from '../components/MapHelp';
import { Menu } from '../components/Menu';
import { OffMap } from '../components/OffMap';
import { PinBadge } from '../components/PinBadge';
import type { PinAction } from '../components/PinCard';
import { PinEditor } from '../components/PinEditor';
import { KnownMark } from '../components/PinKnown';
import '../maps.css';

// ---------- utilidades ----------

/** O mapa guarda até 4096 px de lado, para dar zoom sem borrar. */
const shrinkMap = (file: Blob) => shrinkImage(file, 4096);

const domainOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
const isImageUrl = (url: string) => { try { return /\.(png|jpe?g|webp|gif|avif|svg)$/i.test(new URL(url).pathname); } catch { return false; } };
const imageFile = (dt: DataTransfer | null) => [...(dt?.files ?? [])].find((f) => f.type.startsWith('image/'));
const isField = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]');

/** Baixa a imagem de um link (só quando o usuário pede). Muitos sites bloqueiam: aí explica o caminho manual. */
async function fetchImage(url: string): Promise<Blob> {
  let r: Response;
  try { r = await fetch(url, { referrerPolicy: 'no-referrer', credentials: 'omit' }); }
  catch { throw new Error('Esse site não deixa baixar a imagem por aqui. Salve a imagem no aparelho e envie o arquivo.'); }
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
      // Word e Excel copiam texto e imagem juntos: dentro de um campo, vale o texto
      if (f && isField(e.target) && e.clipboardData?.types.includes('text/plain')) return;
      if (f) { e.preventDefault(); fns.current.onImage(f); return; }
      if (isField(e.target)) return;
      const text = e.clipboardData?.getData('text')?.trim();
      if (text && /^https?:\/\/\S+$/i.test(text)) { e.preventDefault(); fns.current.onUrl(text); }
    };
    document.addEventListener('paste', h);
    return () => document.removeEventListener('paste', h);
  }, []);
  const [over, setOver] = useState(false);
  const own = useRef(false); // arrastando um cartão ou link desta mesma tela
  const zone = {
    onDragStart: () => { own.current = true; },
    onDragEnd: () => { own.current = false; },
    onDragOver: (e: React.DragEvent) => {
      if (own.current) return;
      const t = e.dataTransfer.types;
      if (t.includes('Files') || t.includes('text/uri-list')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true); }
    },
    onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); },
    onDrop: (e: React.DragEvent) => {
      setOver(false);
      if (own.current) { own.current = false; e.preventDefault(); return; }
      const f = imageFile(e.dataTransfer);
      if (f) { e.preventDefault(); fns.current.onImage(f); return; }
      if (e.dataTransfer.files.length) { e.preventDefault(); useUI.getState().toast('Só dá para soltar imagens aqui (PNG, JPG, WebP…).', 'error'); return; }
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
    return !!m;
  };
  const fromImage = async (f: Blob) => {
    try {
      const r = await shrinkMap(f);
      const name = f instanceof File && f.name ? f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Novo mapa' : 'Novo mapa';
      if (await create({ name, image: r.data, imageW: r.w, imageH: r.h })) toast('Mapa criado com a imagem.');
    } catch (err) { toast(err instanceof Error ? err.message : 'Falha ao ler a imagem.', 'error'); }
  };
  const fromUrl = (raw: string) => {
    const url = safeUrl(raw);
    if (!url) { toast('Link inválido: use um endereço http:// ou https://.', 'error'); return; }
    create({ name: domainOf(url), links: [{ id: uid(), label: domainOf(url), url }] });
  };
  const { over, zone } = useIntake(fromImage, fromUrl);

  return (
    <div className={`page atlas-list reveal ${over ? 'drop-over' : ''}`} {...zone}>
      <header className="page-head">
        <div><p className="eyebrow">Mundo</p><h1>Mapas <span className="count big">{maps.length}</span></h1></div>
        <Btn variant="primary" icon={<Plus size={16} />} onClick={() => create()}>Novo mapa</Btn>
      </header>
      {maps.length === 0 ? (
        <Empty icon={<MapIcon size={28} />} title="Nenhum mapa">
          <p className="muted atlas-empty-text">
            Envie a imagem de um mapa e marque nele locais, personagens e outros mapas (reino › cidade › taverna).
            Se o mapa mora em outro site, guarde o link aqui e abra com um toque.
          </p>
          {!isTouch() && <p className="tip">Também dá para arrastar uma imagem para esta tela ou colar com <kbd>Ctrl</kbd> + <kbd>V</kbd>.</p>}
          <Btn variant="primary" icon={<Plus size={16} />} onClick={() => create()}>Criar o primeiro</Btn>
          <MapHelp />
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
                    {campaign.party?.mapId === m.id && <span className="small atlas-card-loc"><Users size={12} /> O grupo está aqui</span>}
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

const brushKey = (id: Id) => `grimorio:map-brush:${id}`;
function readBrush(id: Id): Brush {
  try {
    const b = JSON.parse(localStorage.getItem(brushKey(id)) || 'null');
    if (b && isHex(b.color)) return { color: b.color, look: cleanLook(b.look) ?? {} };
  } catch { /* guardado de outro jeito: usa o padrão */ }
  return DEFAULT_BRUSH;
}

function MapEditor({ m, maps }: { m: CampaignMap; maps: CampaignMap[] }) {
  const d = useCampaign();
  const { openEntity, confirm, toast } = useUI();
  const suggest = useLinkSuggest();
  const route = useRoute();
  const image = useLiveQuery(async () => (await db.mapImages.get(m.id))?.data ?? '', [m.id], null as string | null);
  const viewer = useRef<MapViewerHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<Id | null>(null);
  const [edit, setEdit] = useState<{ id: Id; start: 'ligar' | 'criar' | null } | null>(null);
  const [goTo, setGoTo] = useState<{ id: Id } | null>(null);
  const [help, setHelp] = useState(() => !isCompact() && localStorage.getItem('grimorio:map-help') !== '1');
  const compact = useMedia(COMPACT);
  const [measureOn, setMeasureOn] = useState(false);
  const measuring = measureOn && !compact; // no computador, Medir usa a coluna ao lado do mapa; girar um tablet pode mudar isso
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const [sheet, setSheet] = useState(false); // tela estreita: a lateral vira uma folha
  const [brush, setBrushRaw] = useState<Brush>(() => readBrush(d.campaign.id));
  const setBrush = (b: Brush) => { setBrushRaw(b); try { localStorage.setItem(brushKey(d.campaign.id), JSON.stringify(b)); } catch { /* sem espaço: vale só agora */ } };
  const closeHelp = () => { setHelp(false); remember('grimorio:map-help', '1'); };
  const [fresh, setFresh] = useState<Id | null>(null);
  const [filter, setFilter] = useState<PinFilter>(NO_FILTER); // vale só enquanto o mapa está aberto
  // fila de "Ainda fora deste mapa": o ref anda na hora, para dois toques rápidos não porem o mesmo elemento
  const [queue, setQueueRaw] = useState<Id[]>([]);
  const queueRef = useRef<Id[]>([]);
  const setQueue = (l: Id[]) => { queueRef.current = l; setQueueRaw(l); };
  const [busy, setBusy] = useState(false);
  // para listas, passe uma função: ela parte do que está no banco, e duas edições seguidas não se atropelam
  const up = (patch: Patch<CampaignMap>) => saved(() => updateMap(m.id, patch));
  const setPin = (id: Id, patch: Partial<MapPin>) => up((c) => ({ pins: c.pins.map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  /** Com o dedo é fácil mudar sem querer: avisa e oferece a volta. */
  const movePin = async (id: Id, x: number, y: number, byTouch?: boolean) => {
    const old = m.pins.find((p) => p.id === id);
    if (!(await setPin(id, { x, y })) || !byTouch || !old) return;
    const text = 'Marcador mudou de lugar.'; const ui = useUI.getState();
    ui.toasts.filter((t) => t.text === text).forEach((t) => ui.dismissToast(t.id)); // só o último: vários avisos cobririam o mapa
    toast(text, 'ok', { label: 'Desfazer', run: () => void setPin(id, { x: old.x, y: old.y }) });
  };
  // chegou pela ficha ou voltou do mapa mental: ?marcador=<id>
  useEffect(() => {
    if (route.sub !== m.id) return;
    if (route.query.get('grupo')) { setEdit(null); setSheet(false); setSelected(null); setGoTo({ id: PARTY }); return; }
    const id = route.query.get('marcador');
    if (!id || !m.pins.some((p) => p.id === id)) return;
    setEdit(null); setSheet(false); setSelected(id); setGoTo({ id });
  }, [route]); // eslint-disable-line react-hooks/exhaustive-deps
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
      if (await up({ image: r.data, imageW: r.w, imageH: r.h, scale })) {
        // outra proporção: é outro desenho, ou um recorte. A régua antiga pode não valer mais
        const other = !!m.scale && m.imageW > 0 && m.imageH > 0 && Math.abs((r.w / r.h) / (m.imageW / m.imageH) - 1) > 0.02;
        if (other) toast('Imagem trocada. Ela tem outra proporção: confira a escala e o lugar dos marcadores.', 'info', { label: 'Refazer a escala', run: () => viewer.current?.setMode('scale') });
        else toast(image ? 'Imagem trocada.' : 'Imagem adicionada.');
      }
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
    if (await up({ image: '' })) toast('Imagem removida.');
  };

  const addLink = (raw: string) => {
    const url = safeUrl(raw);
    if (!url) { toast('Link inválido: use um endereço http:// ou https://.', 'error'); return false; }
    if (m.links.some((l) => l.url === url)) { toast('Esse link já está na lista.', 'info'); return false; }
    const l: MapLink = { id: uid(), label: domainOf(url), url };
    void up((c) => ({ links: [...c.links, l] })).then((ok) => ok && toast(isImageUrl(url) ? 'Link de imagem adicionado. Use "Prévia" para ver.' : 'Link adicionado.'));
    return true;
  };
  const removeLink = async (l: MapLink) => {
    if (await up((c) => ({ links: c.links.filter((x) => x.id !== l.id) }))) toast('Link removido.', 'ok', { label: 'Desfazer', run: () => up((c) => ({ links: [...c.links, l] })) });
  };

  const { over, zone } = useIntake((f) => setImage(f, true), addLink);

  /** a ficha e o editor ficam fora da área em tela cheia */
  const leaveFs = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
  const openEditor = (id: Id, start: 'ligar' | 'criar' | null = null) => { leaveFs(); setSelected(null); setHelp(false); setEdit({ id, start }); };
  const nextBrush = useRef(brush); nextBrush.current = brush;
  const partyMap = d.campaign.party ? maps.find((x) => x.id === d.campaign.party!.mapId) : undefined;
  const setParty = async (at: { x: number; y: number } | null) => {
    const old = d.campaign.party ?? null;
    if (!(await saved(() => updateCampaign(d.campaign.id, { party: at && { mapId: m.id, x: at.x, y: at.y } })))) return;
    if (!at || (old && old.mapId !== m.id)) toast(at ? `O grupo saiu de ${partyMap?.name ?? 'outro mapa'} e está aqui.` : 'O grupo saiu do mapa.', 'ok', { label: 'Desfazer', run: () => saved(() => updateCampaign(d.campaign.id, { party: old })) });
  };

  const place = (ids: Id[], series: boolean) => {
    setEdit(null); setSelected(null); setSheet(false); if (help) closeHelp();
    viewer.current?.setMode('pin', series);
    setQueue(ids);
  };
  const next = () => {
    const rest = queueRef.current.slice(1); setQueue(rest);
    if (!rest.length) viewer.current?.setMode('view');
  };
  // a campanha pode mudar no meio (outra aba, desfazer): sai da fila quem foi excluído ou já ganhou marcador
  useEffect(() => {
    const here = new Set(m.pins.map((p) => p.entityId));
    const left = queueRef.current.filter((id) => d.byId.has(id) && !here.has(id));
    if (left.length === queueRef.current.length) return;
    setQueue(left);
    if (!left.length) { viewer.current?.setMode('view'); toast('Não falta mais ninguém da lista.', 'info'); }
  }, [m.pins, d.byId]); // eslint-disable-line react-hooks/exhaustive-deps
  const addQueued = async (id: Id, x: number, y: number, series: boolean) => {
    const e = d.byId.get(id); next();
    if (!e) { toast('Este elemento não existe mais.', 'info'); return; }
    const p: MapPin = { id: uid(), x, y, label: '', entityId: id, mapId: null, note: '', color: colorFor(DEFAULT_BRUSH, e.kind), look: DEFAULT_BRUSH.look };
    if (!(await up((c) => ({ pins: c.pins.some((x) => x.entityId === id) ? c.pins : [...c.pins, p] })))) return;
    setFresh(p.id);
    if (!series) setSelected(p.id);
    else if (!queueRef.current.length) toast('Lista concluída.');
  };
  const addPin = async (x: number, y: number, series: boolean) => {
    if (queueRef.current.length) { await addQueued(queueRef.current[0], x, y, series); return; }
    const b = nextBrush.current;
    const p: MapPin = { id: uid(), x, y, label: '', entityId: null, mapId: null, color: b.color, note: '', look: b.look };
    // em sequência, "1" é seguido de "2"; muda já, para dois toques rápidos não repetirem o número
    if (series && b.look.text) { nextBrush.current = { ...b, look: { ...b.look, text: nextText(b.look.text) } }; setBrush(nextBrush.current); }
    if (!(await up((c) => ({ pins: [...c.pins, p] })))) return;
    setFresh(p.id);
    if (!series) openEditor(p.id);
  };
  const duplicate = async (p: MapPin) => {
    const text = p.look?.text; const next = text && nextText(text);
    // numerado: é o próximo da série, outro lugar. Sem número: uma cópia de verdade
    const rest = next && next !== text ? { look: { ...p.look, text: next }, known: undefined, label: '', note: '', entityId: null, mapId: null } : {};
    const n: MapPin = { ...p, ...rest, id: uid(), x: p.x > 0.94 ? p.x - 0.04 : p.x + 0.04, y: p.y };
    if (!(await up((c) => ({ pins: [...c.pins, n] })))) return;
    if (next && brush.look.text === next) setBrush({ ...brush, look: { ...brush.look, text: nextText(next) } }); // a série segue daqui
    setFresh(n.id); openEditor(n.id);
    toast(`Marcador duplicado. ${isTouch() ? 'Segure e arraste' : 'Arraste'} o novo para o lugar dele${!isTouch() && hasTouch() ? ' (com o dedo, segure antes)' : ''}.`);
  };
  const deletePin = async (old: MapPin) => {
    let p = old; // como está no banco: "Desfazer" devolve até o texto digitado um instante antes
    await settled(); newStep();
    if (!(await up((c) => { p = c.pins.find((x) => x.id === old.id) ?? old; return { pins: c.pins.filter((x) => x.id !== old.id) }; }))) return;
    setSelected(null); setEdit(null);
    toast('Marcador excluído.', 'ok', { label: 'Desfazer', run: () => up((c) => ({ pins: [...c.pins, p] })) });
  };
  const act = (p: MapPin, a: PinAction) => {
    if (a === 'fechar') { setSelected(null); return; }
    if (a === 'editar') { openEditor(p.id); return; }
    if (a === 'ligar' || a === 'criar') { openEditor(p.id, a); return; }
    if (a === 'grupo') { void setParty(p); return; }
    leaveFs();
    if (a === 'mapa') { if (p.mapId) go(d.campaign.id, 'mapas', p.mapId); return; }
    if (!p.entityId) return;
    if (a === 'ficha') { openEntity(p.entityId); return; }
    // o Voltar do navegador (e o botão no mapa mental) trazem de volta a este mesmo marcador
    replaceUrl(href(d.campaign.id, 'mapas', m.id, { marcador: p.id }));
    go(d.campaign.id, 'mapa', null, { foco: p.entityId, de: m.id, marcador: p.id });
  };
  const createFor = async (p: MapPin) => {
    const e = p.entityId ? d.byId.get(p.entityId) : undefined;
    const nm = await save(() => createMap(d.campaign.id, { name: pinName(p, d.byId, maps) || 'Novo mapa', locationId: e?.kind === 'location' ? e.id : null }));
    if (!nm) return;
    if (await setPin(p.id, { mapId: nm.id })) toast('Mapa criado e ligado ao marcador.', 'ok', { label: 'Abrir', run: () => go(d.campaign.id, 'mapas', nm.id) });
  };

  const remove = async () => {
    await settled(); // o que acabou de ser digitado entra no backup
    // sem cópia de segurança não apaga
    if (!(await saved(() => createBackup(d.campaign.id, `Antes de excluir o mapa ${m.name}`)))) return;
    if (!(await saved(() => deleteMap(m.id)))) return;
    go(d.campaign.id, 'mapas');
    toast(`Mapa "${m.name}" excluído. Recuperável em Configurações › Backups.`, 'info');
  };

  const editingPin = edit ? m.pins.find((p) => p.id === edit.id) : undefined;
  const side = useRef<HTMLElement>(null);
  useEffect(() => { if (side.current) side.current.scrollTop = 0; }, [edit?.id, help]);
  const closeSide = () => { setEdit(null); setSheet(false); if (help) closeHelp(); };
  const tool = (mode: MapMode) => { closeSide(); viewer.current?.setMode(mode); };
  const pickFile = () => fileInput.current?.click();

  return (
    <div className="page atlas-editor reveal">
      <header className="atlas-head">
        <nav className="atlas-crumbs" aria-label="Caminho">
          <a href={href(d.campaign.id, 'mapas')}><ArrowLeft size={14} /> Mapas</a>
          {parent && <><ChevronRight size={14} aria-hidden /><a href={href(d.campaign.id, 'mapas', parent.id)}>{parent.name}</a></>}
          <ChevronRight size={14} aria-hidden />
        </nav>
        <AutoText value={m.name} saveKey={`${m.id}:name`} onCommit={(name) => up({ name: name.trim() || 'Mapa sem nome' })} fallback="Mapa sem nome" inputClass="title-input" className="grow" ariaLabel="Nome do mapa" />
        {busy && <Loader2 size={16} className="spin muted" aria-label="Processando imagem" />}
        <Menu icon={<Ellipsis size={18} />} label="Mais opções do mapa" className="end-menu">
          {(close) => (
            <>
              {image && <Btn variant="ghost" icon={<RulerDimensionLine size={16} />} onClick={() => { close(); tool('scale'); }}>{m.scale ? 'Mudar escala' : 'Definir escala'}</Btn>}
              <Btn variant="ghost" icon={<Upload size={16} />} onClick={() => { close(); pickFile(); }}>{image ? 'Trocar imagem' : 'Enviar imagem'}</Btn>
              {image && <HoldBtn variant="ghost" icon={<ImageOff size={16} />} onConfirm={() => { close(); void removeImage(); }}
                hint="Segure para remover a imagem. Os marcadores ficam guardados e voltam se você enviar outra.">Remover imagem</HoldBtn>}
              <HoldBtn variant="ghost" className="danger-text" icon={<Trash2 size={16} />} onConfirm={remove}
                hint="Segure para excluir. A imagem, os marcadores e os links deste mapa serão apagados; os elementos ligados continuam existindo.">Excluir mapa</HoldBtn>
            </>
          )}
        </Menu>
      </header>

      <div className={`atlas-layout ${image ? 'has-image' : ''}`}>
        <section className={`atlas-main ${over ? 'drop-over' : ''}`} {...zone} aria-label="Imagem do mapa">
          {image === null ? <p className="muted pad">Abrindo o mapa…</p> : image ? (
            <MapViewer
              ref={viewer} map={m} image={image} maps={maps} selected={selected} onSelect={(id) => { setSelected(id); if (id) { setEdit(null); setSheet(false); } }}
              editing={editingPin?.id ?? null} fresh={fresh} goTo={goTo} brush={brush} autoBrush={DEFAULT_BRUSH} onBrush={setBrush}
              onAddPin={addPin} onMovePin={movePin} onAct={act} onSaveScale={(scale) => up({ scale })} onEsc={closeSide} sideOpen={!!editingPin || (help && !(measureOn && compact)) || sheet}
              helpOn={help && !editingPin} onHelp={() => { if (measureOn) viewer.current?.setMode('view'); setSelected(null); setSheet(false); if (help && !editingPin) closeHelp(); else { setEdit(null); setHelp(true); } }}
              onMode={(x) => { if (x !== 'pin') setQueue([]); setMeasureOn(x === 'measure'); if (x === 'measure') setEdit(null); }} panel={slot} placing={queue.length ? { name: d.byId.get(queue[0])?.name ?? '…', left: queue.length - 1 } : null} onSkip={next}
              filter={filter} onFilter={setFilter} onKnown={(id, known) => setPin(id, { known })}
              party={partyMap?.id === m.id ? d.campaign.party! : null} partyAway={partyMap && partyMap.id !== m.id ? partyMap : null} onParty={setParty}
              onPartyAway={() => { if (!partyMap) return; if (partyMap.id === m.id) setGoTo({ id: PARTY }); else { leaveFs(); go(d.campaign.id, 'mapas', partyMap.id, { grupo: '1' }); } }}
              listOn={sheet} onList={() => { setSelected(null); setEdit(null); if (help) closeHelp(); setSheet(!sheet); }}
            />
          ) : (
            <NoImage m={m} onPick={pickFile} />
          )}
          {over && <div className="atlas-drop-veil" aria-hidden><ImagePlus size={28} /> Solte a imagem ou o link aqui</div>}
        </section>

        <aside ref={side} className={`atlas-side ${editingPin || (help && !(measureOn && compact)) || sheet ? 'open' : ''}`} aria-label="Detalhes do mapa">
          {measuring && image ? <div ref={setSlot} className="trip-slot" /> : editingPin ? (
            <PinEditor key={editingPin.id} p={editingPin} m={m} maps={maps} start={edit!.start} fresh={fresh === editingPin.id}
              onChange={(patch) => setPin(editingPin.id, patch)}
              onLook={(color, look) => up((c) => ({ pins: c.pins.map((p) => (p.id === editingPin.id ? { ...p, color: color ?? p.color, look: cleanLook(look(p.look ?? {})) } : p)) }))}
              onBrush={(b) => setBrush({ ...b, look: b.look.text ? { ...b.look, text: nextText(b.look.text) } : b.look })}
              onDelete={() => deletePin(editingPin)} onDuplicate={() => duplicate(editingPin)} onClose={() => setEdit(null)} onCreateMap={() => createFor(editingPin)} />
          ) : help && image ? <MapHelp onTry={tool} onClose={closeHelp} /> : <>
          {image && <PinList m={m} maps={maps} selected={selected} filter={filter} onClose={() => setSheet(false)}
            onFocus={(p) => { setSheet(false); setGoTo({ id: p.id }); setSelected(p.id); }} onEdit={(p) => { setGoTo({ id: p.id }); openEditor(p.id); }} />}
          {image && <OffMap m={m} onPlace={place} />}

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
            onRename={(id, label) => up((c) => ({ links: c.links.map((l) => (l.id === id ? { ...l, label } : l)) }))} />

          </>}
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
        <span className="tip">{isTouch() ? 'Toque para escolher uma imagem ou tirar uma foto.' : <>Clique para escolher, arraste um arquivo ou cole com <kbd>Ctrl</kbd> + <kbd>V</kbd>.</>}</span>
        <span className="muted small">Fica guardada no aparelho e funciona sem internet.</span>
        {!m.links.length && <span className="muted small">Se o mapa mora em outro site, cole o link em "Links".</span>}
        {m.pins.length > 0 && <span className="small"><strong>{plural(m.pins.length, 'marcador guardado', 'marcadores guardados')}</strong> à espera de uma imagem.</span>}
      </button>
      <MapHelp />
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
                  <AutoText value={l.label} saveKey={`${m.id}:link:${l.id}`} onCommit={(label) => onRename(l.id, label.trim() || domainOf(l.url))} fallback={domainOf(l.url)} inputClass="input-sm atlas-link-label" ariaLabel="Rótulo do link" />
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

function PinList({ m, maps, selected, filter, onFocus, onEdit, onClose }: {
  m: CampaignMap; maps: CampaignMap[]; selected: Id | null; filter: PinFilter; onClose: () => void; onFocus: (p: MapPin) => void; onEdit: (p: MapPin) => void;
}) {
  const { byId } = useCampaign();
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const nq = norm(q.trim());
    return m.pins.map((p) => ({ p, title: pinTitle(p, byId, maps) }))
      .filter((r) => !nq || norm(r.title).includes(nq))
      .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR', { numeric: true }));
  }, [m.pins, byId, maps, q]);
  return (
    <section className="block">
      <div className="block-head"><h4><PinIcon size={14} /> Marcadores {m.pins.length > 0 && <span className="count">{m.pins.length}</span>}</h4>
        <Btn size="sm" variant="ghost" className="only-narrow" icon={<X size={14} />} onClick={onClose} aria-label="Fechar lista" title="Fechar" /></div>
      {m.pins.length === 0 ? (
        <p className="muted small">Nenhum ainda. Toque em Marcar e depois no mapa para guardar um local, alguém ou a entrada de outro mapa.</p>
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
              const off = isFiltering(filter) && !passes(p, e, filter);
              return (
                <li key={p.id} className={`${selected === p.id ? 'active' : ''} ${off ? 'is-off' : ''}`}>
                  <button type="button" className="atlas-pin-row" onClick={() => onFocus(p)} title={off ? 'Escondido pelo filtro. Toque para mostrar' : 'Centralizar no mapa'}>
                    <span className="pin-mini"><PinBadge p={p} e={e} size={22} /><KnownMark known={p.known} /></span>
                    <span className="grow truncate">{title}</span>
                    {off ? <EyeOff size={14} className="muted" aria-label="Escondido pelo filtro" /> : e && <span className="muted small">{KINDS[e.kind].label}</span>}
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
