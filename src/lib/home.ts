import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { Campaign, Entity, Id, Relationship, Session } from '../db/types';
import { buildSky, type Sky } from './stars';

/** O que a tela inicial precisa saber de cada campanha, sem abrir nenhuma. */
export interface Glance {
  campaign: Campaign;
  count: number;
  links: number;
  sky: Sky;
  /** a próxima sessão planejada, ou nada */
  next?: Pick<Session, 'id' | 'number' | 'title' | 'date'>;
  cover?: { id: Id; at: number };
}

const group = <T extends { campaignId: Id }>(rows: T[]) => {
  const m = new Map<Id, T[]>();
  for (const r of rows) { const l = m.get(r.campaignId); if (l) l.push(r); else m.set(r.campaignId, [r]); }
  return m;
};

export function useGlances(): Glance[] | undefined {
  const campaigns = useLiveQuery(() => db.campaigns.orderBy('updatedAt').reverse().toArray(), []);
  const entities = useLiveQuery(async () => group<Entity>(await db.entities.toArray()), []);
  const rels = useLiveQuery(async () => group<Relationship>(await db.relationships.toArray()), []);
  const sessions = useLiveQuery(async () => group<Session>(await db.sessions.toArray()), []);
  const maps = useLiveQuery(async () => group(await db.maps.toArray()), []);
  return useMemo(() => {
    if (!campaigns || !entities || !rels || !sessions || !maps) return undefined;
    return campaigns.map((campaign) => {
      const list = entities.get(campaign.id) ?? [];
      const sky = buildSky(list, rels.get(campaign.id) ?? [], 70);
      const next = (sessions.get(campaign.id) ?? []).filter((s) => s.status === 'planned').sort((a, b) => a.number - b.number)[0];
      const map = (maps.get(campaign.id) ?? []).sort((a, b) => a.createdAt - b.createdAt)[0]; // o primeiro costuma ser o do mundo
      return { campaign, count: list.length, links: sky.links.length, sky, next, cover: map && { id: map.id, at: map.updatedAt } };
    });
  }, [campaigns, entities, rels, sessions, maps]);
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

/** Miniatura do mapa. O original pode ter vários MB: guardar 50 deles abertos travaria a tela inicial. */
async function makeThumb(mapId: Id): Promise<string> {
  const data = (await db.mapImages.get(mapId))?.data;
  if (!data) return '';
  const img = new Image();
  img.src = data;
  await img.decode();
  const k = Math.min(1, COVER_W / img.naturalWidth);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.min(Math.round(img.naturalHeight * k), COVER_W * 2));
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, Math.round(img.naturalHeight * k));
  return c.toDataURL('image/webp', 0.8);
}
let queue: Promise<unknown> = Promise.resolve(); // uma de cada vez: abrir várias imagens grandes juntas estoura a memória
const thumb = (id: Id, at: number) => {
  const key = `${id}:${at}`;
  let t = thumbs.get(key);
  if (!t) {
    for (const k of thumbs.keys()) if (k.startsWith(`${id}:`)) thumbs.delete(k);
    t = queue.then(() => makeThumb(id)).catch(() => ''); // imagem estragada: fica o desenho da campanha
    queue = t; thumbs.set(key, t);
  }
  return t;
};

/** '' enquanto carrega ou se não há mapa com imagem. Só trabalha quando o cartão está na tela. */
export function useCover(cover: Glance['cover'], visible: boolean): string {
  const [src, setSrc] = useState('');
  const id = cover?.id; const at = cover?.at ?? 0;
  useEffect(() => {
    if (!id) { setSrc(''); return; }
    if (!visible) return;
    let on = true;
    void thumb(id, at).then((s) => { if (on) setSrc(s); });
    return () => { on = false; };
  }, [id, at, visible]);
  return src;
}
