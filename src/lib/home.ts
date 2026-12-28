import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { isAnimated, MAX_ANIMATED, MAX_ANIMATED_SIDE } from './animated';
import type { Campaign, CampaignCover, CampaignMap, Entity, Id, Relationship, Session } from '../db/types';
import { encode } from './image';
import { KINDS } from './kinds';
import { buildSky, type Sky } from './stars';
import { useLook } from './theme';

/** O que a tela inicial precisa saber de cada campanha, sem abrir nenhuma. */
export interface Glance {
  campaign: Campaign;
  count: number;
  links: number;
  sky: Sky;
  /** a próxima sessão planejada, ou nada */
  next?: Pick<Session, 'id' | 'number' | 'title' | 'date'>;
  cover?: CoverSource;
}

/** De onde sai a imagem da capa. Sem isto, vale a constelação. */
export interface CoverSource { from: 'map' | 'image'; id: Id; at: number; x?: number; y?: number }

/** A capa escolhida. `maps`: só os que têm imagem, do mais antigo ao mais novo. Mapa escolhido que sumiu volta para a automática. */
export function coverOf(campaignId: Id, cover: CampaignCover | null | undefined, maps: Pick<CampaignMap, 'id' | 'updatedAt'>[]): CoverSource | undefined {
  if (cover?.kind === 'stars') return undefined;
  if (cover?.kind === 'image') return { from: 'image', id: campaignId, at: cover.at ?? 0, x: cover.x, y: cover.y };
  const chosen = cover?.kind === 'map' ? maps.find((m) => m.id === cover.mapId) : undefined;
  if (chosen) return { from: 'map', id: chosen.id, at: chosen.updatedAt, x: cover!.x, y: cover!.y };
  return maps[0] && { from: 'map', id: maps[0].id, at: maps[0].updatedAt }; // o primeiro costuma ser o do mundo
}

const group = <T extends { campaignId: Id }>(rows: T[]) => {
  const m = new Map<Id, T[]>();
  for (const r of rows) { const l = m.get(r.campaignId); if (l) l.push(r); else m.set(r.campaignId, [r]); }
  return m;
};

/** O céu só é refeito quando muda o que ele desenha: com muitas campanhas, refazer todos a cada gravação travaria a tela. */
const skies = new Map<Id, { sign: string; sky: Sky }>();
function skyOf(id: Id, list: Entity[], rels: Relationship[]): Sky {
  const sign = JSON.stringify([
    list.map((e) => [e.id, e.name, e.kind, e.parentId, e.favorite, ...(KINDS[e.kind]?.fields ?? []).filter((f) => f.ref).map((f) => e.fields?.[f.key])]),
    rels.map((r) => [r.sourceId, r.targetId]),
  ]);
  const old = skies.get(id);
  if (old?.sign === sign) return old.sky;
  const sky = buildSky(list, rels, 70);
  skies.set(id, { sign, sky });
  return sky;
}

export function useGlances(): Glance[] | undefined {
  const campaigns = useLiveQuery(() => db.campaigns.orderBy('updatedAt').reverse().toArray(), []);
  const entities = useLiveQuery(async () => group<Entity>(await db.entities.toArray()), []);
  const rels = useLiveQuery(async () => group<Relationship>(await db.relationships.toArray()), []);
  const sessions = useLiveQuery(async () => group<Session>(await db.sessions.toArray()), []);
  const maps = useLiveQuery(async () => group(await db.maps.toArray()), []);
  const pictures = useLiveQuery(async () => new Set(await db.mapImages.toCollection().primaryKeys()), [maps]); // só os ids: as imagens são pesadas. Imagem nova não avisa esta consulta, mas sempre mexe no mapa
  const drawn = useMemo(() => {
    if (!campaigns || !entities || !rels) return undefined;
    const ids = new Set(campaigns.map((c) => c.id));
    for (const id of skies.keys()) if (!ids.has(id)) skies.delete(id);
    return new Map(campaigns.map((c) => [c.id, skyOf(c.id, entities.get(c.id) ?? [], rels.get(c.id) ?? [])]));
  }, [campaigns, entities, rels]);
  return useMemo(() => {
    if (!campaigns || !entities || !drawn || !sessions || !maps || !pictures) return undefined;
    return campaigns.map((campaign) => {
      const list = entities.get(campaign.id) ?? [];
      const sky = drawn.get(campaign.id)!;
      const next = (sessions.get(campaign.id) ?? []).filter((s) => s.status === 'planned').sort((a, b) => a.number - b.number)[0];
      const withImage = (maps.get(campaign.id) ?? []).filter((m) => pictures.has(m.id)).sort((a, b) => a.createdAt - b.createdAt);
      return { campaign, count: list.length, links: sky.links.length, sky, next, cover: coverOf(campaign.id, campaign.cover, withImage) };
    });
  }, [campaigns, entities, drawn, sessions, maps, pictures]);
}

/** A última campanha aberta; se ela não existe mais, a editada por último. */
export function lastOpened(glances: Glance[]): Glance | undefined {
  let id: string | null = null;
  try { id = localStorage.getItem('grimorio:last'); } catch { /* sem armazenamento */ }
  return glances.find((g) => g.campaign.id === id) ?? glances[0];
}

// ---------- capas ----------
const COVER_W = 640;
const thumbs = new Map<string, Promise<string>>();

/** Miniatura da capa. O original pode ter vários MB: guardar 50 deles abertos travaria a tela inicial. `play`: capa animada fica como é. */
async function makeThumb(from: CoverSource['from'], id: Id, play: boolean): Promise<string> {
  const data = (await (from === 'map' ? db.mapImages : db.images).get(id))?.data;
  return data ? shrinkCover(data, play && from === 'image') : '';
}
/** Sem `play`, devolve um quadro parado. */
export async function shrinkCover(data: string, play: boolean): Promise<string> {
  const img = new Image();
  img.src = data;
  await img.decode();
  // o limite vale aqui também: a capa pode ter vindo de um arquivo importado
  if (play && isAnimated(data) && data.length <= MAX_ANIMATED * 1.4 && Math.max(img.naturalWidth, img.naturalHeight) <= MAX_ANIMATED_SIDE) return data;
  const k = Math.min(1, COVER_W / img.naturalWidth, 4000 / img.naturalHeight);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return encode(c, 0.8);
}
let queue: Promise<unknown> = Promise.resolve(); // uma de cada vez: abrir várias imagens grandes juntas estoura a memória
const thumb = (from: CoverSource['from'], id: Id, at: number, play: boolean) => {
  const key = `${id}:${at}:${play}`;
  let t = thumbs.get(key);
  if (!t) {
    for (const k of thumbs.keys()) if (k.startsWith(`${id}:`)) thumbs.delete(k);
    t = queue.then(() => makeThumb(from, id, play)).catch(() => ''); // imagem estragada: fica o desenho da campanha
    queue = t; thumbs.set(key, t);
  }
  return t;
};

/** '' enquanto carrega ou se não há mapa com imagem. Só trabalha quando o cartão está na tela. */
export function useCover(cover: CoverSource | undefined, visible: boolean): string {
  const [src, setSrc] = useState('');
  const play = useLook((s) => s.motion === 'full');
  const id = cover?.id; const from = cover?.from ?? 'map'; const at = cover?.at ?? 0;
  useEffect(() => {
    if (!id) { setSrc(''); return; }
    if (!visible) return;
    let on = true;
    void thumb(from, id, at, play).then((s) => { if (on) setSrc(s); });
    return () => { on = false; };
  }, [from, id, at, visible, play]);
  return src;
}
