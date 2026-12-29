import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ImagePlus, Map as MapIcon, Sparkles, Wand2, X } from 'lucide-react';
import { db } from '../../db/db';
import { setCover } from '../../db/repo';
import type { CampaignCover, Id } from '../../db/types';
import { isAnimated, readCover } from '../../lib/animated';
import { coverOf, shrinkCover, useCover, type CoverSource } from '../../lib/home';
import { isTouch } from '../../lib/device';
import { useBackLayer } from '../../lib/layers';
import { errorMessage, saved } from '../../lib/save';
import { buildSky } from '../../lib/stars';
import { useUI } from '../../lib/store';
import { useLook } from '../../lib/theme';
import { trapTab } from '../Overlays';
import { Btn } from '../ui';
import { SkyCover } from './Constellation';

const pct = (v: number | undefined) => `${((v ?? 0.5) * 100).toFixed(1)}%`;
export const framing = (c?: { x?: number; y?: number }) => ({ objectPosition: `${pct(c?.x)} ${pct(c?.y)}` });

function MapChoice({ id, at, name, on, pick }: { id: Id; at: number; name: string; on: boolean; pick: () => void }) {
  const source = useMemo<CoverSource>(() => ({ from: 'map', id, at }), [id, at]);
  const src = useCover(source, true);
  return (
    <button type="button" className="cover-map" aria-pressed={on} title={`Usar o mapa "${name}" como capa`} onClick={pick}>
      {src ? <img src={src} alt="" /> : <MapIcon size={18} />}<span className="truncate">{name}</span>
    </button>
  );
}

/** Escolhe a capa que aparece no cartão da tela inicial. Só grava ao salvar. */
export function CoverDialog({ campaignId, close }: { campaignId: Id; close: () => void }) {
  const toast = useUI((s) => s.toast);
  const data = useLiveQuery(async () => {
    const [campaign, maps, pictures, image, entities, rels] = await Promise.all([
      db.campaigns.get(campaignId), db.maps.where('campaignId').equals(campaignId).sortBy('createdAt'),
      db.mapImages.where('campaignId').equals(campaignId).primaryKeys(), db.images.get(campaignId),
      db.entities.where('campaignId').equals(campaignId).toArray(), db.relationships.where('campaignId').equals(campaignId).toArray(),
    ]);
    const has = new Set(pictures);
    return campaign && { campaign, maps: maps.filter((m) => has.has(m.id)), image: image?.data ?? '', sky: buildSky(entities, rels, 70) };
  }, [campaignId]);
  const [draft, setDraft] = useState<CampaignCover | null>();
  const [upload, setUpload] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null); const file = useRef<HTMLInputElement>(null);
  const shut = useRef(close); shut.current = close;
  useBackLayer(true, close);
  const cover = draft === undefined ? data?.campaign.cover ?? null : draft;
  const picture = upload || data?.image || '';

  const read = async (f: Blob | null | undefined) => {
    if (!f) return;
    setBusy(true);
    try { setUpload(await readCover(f)); setDraft({ kind: 'image', x: 0.5, y: 0.5 }); }
    catch (e) { toast(errorMessage(e, 'Não deu para ler essa imagem.'), 'error'); } finally { setBusy(false); }
  };
  const latest = useRef(read); latest.current = read;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut.current(); } else if (e.key === 'Tab' && box.current) trapTab(e, box.current);
    };
    const onPaste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); void latest.current(f); } };
    window.addEventListener('keydown', onKey, true); window.addEventListener('paste', onPaste);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('paste', onPaste); if (prev && document.contains(prev)) prev.focus(); };
  }, []);

  // o mesmo caminho do cartão: o que aparece aqui é o que vai aparecer lá
  const source = useMemo(() => (data && cover?.kind !== 'image' ? coverOf(campaignId, cover, data.maps) : undefined), [data, cover, campaignId]);
  const mapSrc = useCover(source, true);
  // com as animações reduzidas, o GIF aparece parado aqui também, como no cartão
  const moves = useMemo(() => isAnimated(picture), [picture]);
  const play = useLook((s) => s.motion === 'full');
  const [still, setStill] = useState('');
  useEffect(() => {
    if (!moves || play) { setStill(''); return; }
    let on = true;
    void shrinkCover(picture, false).catch(() => '').then((s) => { if (on) setStill(s); });
    return () => { on = false; };
  }, [moves, play, picture]);
  const src = cover?.kind === 'image' ? (moves && !play ? still : picture) : source ? mapSrc : '';
  const gest = useRef<{ x: number; y: number; fx: number; fy: number; rx: number; ry: number } | null>(null);
  const aim = (x: number, y: number) => {
    const at = { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
    if (cover?.kind === 'image') setDraft({ ...cover, ...at });
    else if (source) setDraft({ kind: 'map', mapId: source.id, ...at }); // enquadrar a automática fixa o mapa dela
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    const img = e.currentTarget.querySelector('img'); if (!img || e.button !== 0) return;
    const w = img.clientWidth; const h = img.clientHeight; const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    e.currentTarget.setPointerCapture(e.pointerId);
    gest.current = { x: e.clientX, y: e.clientY, fx: cover?.x ?? 0.5, fy: cover?.y ?? 0.5, rx: img.naturalWidth * k - w, ry: img.naturalHeight * k - h };
  };
  const move = (e: PointerEvent) => {
    const g = gest.current; if (!g) return;
    aim(g.rx > 1 ? g.fx - (e.clientX - g.x) / g.rx : g.fx, g.ry > 1 ? g.fy - (e.clientY - g.y) / g.ry : g.fy);
  };
  const nudge = (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] }[e.key]; if (!d || !src) return;
    e.preventDefault(); aim((cover?.x ?? 0.5) + d[0], (cover?.y ?? 0.5) + d[1]);
  };
  const keep = async () => {
    setBusy(true);
    const ok = await saved(() => setCover(campaignId, cover && { ...cover, at: Date.now() }, cover?.kind === 'image' ? picture : ''));
    setBusy(false);
    if (ok) { toast('Capa salva.'); close(); }
  };
  if (!data) return null;
  const about = cover?.kind === 'stars' ? 'O desenho das ligações da campanha. Muda sozinho conforme você cria.'
    : cover?.kind === 'map' ? 'Este mapa fica fixo como capa. Se ele for excluído, volta para a automática.'
      : cover?.kind === 'image' && moves ? (play ? 'O seu GIF fica se mexendo no cartão. Ele vai inteiro nos backups e nos arquivos exportados.'
        : 'O seu GIF está parado porque as animações estão reduzidas, nas Configurações da tela inicial ou no seu aparelho.')
      : cover?.kind === 'image' ? 'A sua imagem. Ela vai junto nos backups e nos arquivos exportados.'
        : 'O Grimório escolhe: o primeiro mapa com imagem ou, sem mapa, a constelação.';
  const opt = (on: boolean, icon: React.ReactNode, label: string, title: string, pick: () => void) => (
    <button type="button" className="cover-opt" aria-pressed={on} title={title} disabled={busy} onClick={pick}>{icon}{label}</button>
  );
  return (
    <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div ref={box} className="cover-box" role="dialog" aria-modal="true" aria-labelledby="cv-t" tabIndex={-1}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.stopPropagation(); } }}
        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); void read(e.dataTransfer.files[0]); }}>
        <header className="cover-head">
          <h2 id="cv-t">Capa de {data.campaign.name}</h2>
          <Btn size="sm" variant="ghost" icon={<X size={16} />} aria-label="Fechar sem salvar" title="Fechar sem salvar (Esc)" onClick={close} />
        </header>
        <div className={`cover-view ${src ? 'can-aim' : ''}`} tabIndex={src ? 0 : -1} role="group" aria-label={src ? 'Prévia da capa. Use as setas para enquadrar.' : 'Prévia da capa'}
          onPointerDown={down} onPointerMove={move} onPointerUp={() => { gest.current = null; }} onPointerCancel={() => { gest.current = null; }} onKeyDown={nudge}>
          {src ? <img key={src.length} src={src} alt="" draggable={false} style={framing(cover ?? undefined)} /> : <SkyCover sky={data.sky} />}
        </div>
        <p className="muted small" aria-live="polite">{about}{src ? ' Arraste a prévia para escolher a parte que aparece.' : ''}</p>
        <div className="cover-opts" role="group" aria-label="Tipo de capa">
          {opt(!cover, <Wand2 size={16} />, 'Automática', 'O Grimório escolhe a capa', () => setDraft(null))}
          {opt(cover?.kind === 'stars', <Sparkles size={16} />, 'Constelação', 'Usa o desenho das ligações, mesmo que haja mapas', () => setDraft({ kind: 'stars' }))}
          {opt(cover?.kind === 'image', <ImagePlus size={16} />, picture && cover?.kind === 'image' ? 'Trocar imagem' : 'Imagem ou GIF', 'Escolher uma imagem ou um GIF animado do aparelho (GIF: até 6 MB). Também dá para arrastar ou colar aqui.', () => (picture && cover?.kind !== 'image' ? setDraft({ kind: 'image' }) : file.current?.click()))}
          <input ref={file} type="file" accept="image/*" hidden aria-label="Imagem da capa" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void read(f); }} />
        </div>
        {data.maps.length > 0 && (
          <section className="cover-maps-box">
            <h3>Ou um mapa desta campanha</h3>
            <div className="cover-maps">
              {data.maps.map((m) => <MapChoice key={m.id} id={m.id} at={m.updatedAt} name={m.name || 'Sem nome'} on={cover?.kind === 'map' && cover.mapId === m.id} pick={() => setDraft({ kind: 'map', mapId: m.id })} />)}
            </div>
          </section>
        )}
        <div className="modal-actions">
          <span className="muted small grow">{isTouch() ? 'GIF: até 6 MB.' : 'Também dá para arrastar ou colar aqui. GIF colado costuma vir parado: prefira o arquivo.'}</span>
          <Btn variant="ghost" onClick={close}>Cancelar</Btn>
          <Btn variant="primary" disabled={busy} onClick={() => void keep()}>Salvar capa</Btn>
        </div>
      </div>
    </div>
  );
}
