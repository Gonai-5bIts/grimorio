import regionUrl from '../assets/mapa-exemplo.webp';
import { withoutHistory } from '../lib/history';
import { DEFAULT_RELATION_TYPES, KINDS } from '../lib/kinds';
import { localDay } from '../lib/format';
import { layoutMindMap } from '../lib/mindmap';
import { db } from './db';
import { blankEntity, blankMap, uid } from './repo';
import { CAMPAIGN, ENTITIES, EXTRA_TYPES, LINKS, MAPS, PARTY, PIN_STYLES, SESSIONS } from './sample-data';
import type { Campaign, CampaignMap, Entity, Id, Relationship, Session } from './types';

// Desenhos feitos para o app. Sem eles, a campanha abre do mesmo jeito, só sem as imagens.
const ART: Record<string, string> = {
  'mapa-exemplo': regionUrl,
  ...Object.fromEntries(Object.entries(import.meta.glob<string>('../assets/exemplo/*.webp', { eager: true, query: '?url', import: 'default' }))
    .map(([path, url]) => [path.split('/').pop()!.replace('.webp', ''), url])),
};
async function picture(name: string): Promise<string> {
  try {
    const r = await fetch(ART[name], { signal: AbortSignal.timeout(8000) }); // internet ruim: melhor sem a imagem do que esperando
    const b = await r.blob();
    if (!r.ok || !b.type.startsWith('image/')) return '';
    return await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = no; f.readAsDataURL(b); });
  } catch { return ''; }
}

const DAY = 864e5;
const HOUR = 36e5;

/** Cria a campanha de exemplo. Tudo entra de uma vez: fechar a página no meio não deixa campanha pela metade. */
export const createSample = () => withoutHistory(() => createSampleRaw(false)) as Promise<Id>;
/** Só cria se não houver nenhuma campanha; senão devolve null. Conferido na mesma transação: duas abas não criam duas. */
export const createSampleIfEmpty = () => withoutHistory(() => createSampleRaw(true));
async function createSampleRaw(onlyIfEmpty: boolean): Promise<Id | null> {
  const names = [...new Set([...Object.values(ENTITIES).flatMap((e) => e.art ?? []), ...MAPS.map((m) => m.art)])];
  const art = new Map(await Promise.all(names.map(async (n) => [n, await picture(n)] as const)));

  const now = Date.now();
  const ids = new Map<string, Id>([...Object.keys(ENTITIES), ...SESSIONS.map((s) => s.key), ...MAPS.map((m) => m.key)].map((k) => [k, uid()]));
  const at = (key: string): Id => { const id = ids.get(key); if (!id) throw new Error(`Exemplo: "${key}" não existe.`); return id; };

  const c: Campaign = {
    id: uid(), ...CAMPAIGN,
    relationTypes: [...DEFAULT_RELATION_TYPES, ...EXTRA_TYPES].map((t) => ({ id: uid(), ...t })),
    pinStyles: PIN_STYLES.map((p) => ({ id: uid(), ...p })),
    createdAt: now, updatedAt: now,
  };

  let event = 0;
  const entities: Entity[] = Object.entries(ENTITIES).map(([key, d], i) => {
    const refs = new Set(KINDS[d.kind].fields.filter((f) => f.ref).map((f) => f.key));
    const fields = Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, refs.has(k) ? at(v) : v]));
    if (d.kind === 'event') fields.order = String(++event * 10);
    return blankEntity(c.id, d.kind, {
      id: at(key), name: d.name, category: d.category, summary: d.summary, content: d.content ?? '', secret: d.secret ?? '', fields,
      secrets: (d.secrets ?? []).map((s) => ({ id: uid(), text: s.text, clueIds: s.clues.map(at), revealed: !!s.found, revealedIn: s.found ? at(s.found) : null })),
      customFields: (d.custom ?? []).map((f) => ({ id: uid(), ...f })),
      tags: d.tags ?? [], favorite: !!d.favorite, parentId: d.parent ? at(d.parent) : null,
      createdAt: now - 24 * DAY + i * HOUR, updatedAt: now - i * 5 * HOUR, // datas espalhadas: a atividade recente parece a de uma campanha em uso
    });
  });

  const relationships: Relationship[] = LINKS.map(([from, type, to, label = '']) => {
    const t = c.relationTypes.find((r) => r.label === type);
    if (type && !t) throw new Error(`Exemplo: ligação "${type}" não existe.`);
    return { id: uid(), campaignId: c.id, sourceId: at(from), targetId: at(to), typeId: t?.id ?? null, label, createdAt: now, updatedAt: now };
  });
  const pos = layoutMindMap(entities, relationships);
  for (const e of entities) e.pos = pos.get(e.id) ?? null;

  const sessions: Session[] = SESSIONS.map((s, i) => ({
    id: at(s.key), campaignId: c.id, number: i + 1, title: s.title, date: localDay(new Date(now + s.day * DAY)), status: s.done ? 'done' : 'planned',
    items: s.items.map(([kind, text, status]) => ({ id: uid(), kind, text, status })),
    prep: s.prep ?? '', notes: s.notes ?? '', summary: s.summary ?? '', highlights: s.highlights ?? '', linkedIds: s.scene.map(at), createdAt: now, updatedAt: now,
  }));

  // mapa sem imagem não ajuda ninguém: os que não carregaram ficam de fora
  const drawn = MAPS.filter((m) => art.get(m.art));
  const has = (key: string) => drawn.some((m) => m.key === key);
  const maps: CampaignMap[] = drawn.map((m, i) => blankMap(c.id, {
    id: at(m.key), name: m.name, description: m.description, locationId: at(m.location), imageW: 1600, imageH: 1066, scale: m.scale, createdAt: now + i,
    pins: m.pins.map((p) => ({
      id: uid(), x: p.x, y: p.y, label: p.label ?? '', note: p.note ?? '', color: p.color, look: p.look, ...(p.known ? { known: p.known } : {}),
      entityId: p.entity ? at(p.entity) : null, mapId: p.map && has(p.map) ? at(p.map) : null,
    })),
  }));
  if (has(PARTY.map)) c.party = { mapId: at(PARTY.map), x: PARTY.x, y: PARTY.y };

  return db.transaction('rw', [db.campaigns, db.entities, db.images, db.relationships, db.sessions, db.maps, db.mapImages], async () => {
    if (onlyIfEmpty && await db.campaigns.count()) return null;
    await db.campaigns.add(c);
    await db.entities.bulkAdd(entities);
    await db.images.bulkAdd(Object.entries(ENTITIES).flatMap(([key, d]) => { const data = d.art && art.get(d.art); return data ? [{ id: at(key), campaignId: c.id, data, updatedAt: now }] : []; }));
    await db.relationships.bulkAdd(relationships);
    await db.sessions.bulkAdd(sessions);
    await db.maps.bulkAdd(maps);
    await db.mapImages.bulkAdd(drawn.map((m) => ({ id: at(m.key), campaignId: c.id, data: art.get(m.art)!, updatedAt: now })));
    return c.id;
  });
}
