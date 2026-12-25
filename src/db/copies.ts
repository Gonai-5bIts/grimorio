import { localDay } from '../lib/format';
import { exportReadable, signature, slug } from './io';
import { db } from './db';
import type { Id } from './types';

// Cópias da campanha numa pasta do computador: uma por dia, as 7 últimas de cada campanha.
// Assim um erro copiado hoje não apaga a versão boa de ontem.

export const COPIES_DIR = 'Copias do Grimorio';
export const KEEP_DAYS = 7;
/** O que já foi copiado: evita gravar de novo quando nada mudou. */
export interface CopyRecord { id: Id; sig: string; file: string; at: number }

/** Pedaço do id que identifica a campanha no nome do arquivo, mesmo se ela mudar de nome. */
const tagOf = (id: Id) => id.replace(/[^a-z0-9]/gi, '').slice(0, 12).toLowerCase();
const fileName = (name: string, id: Id, day: string) => `${slug(name).slice(0, 60)}-${tagOf(id)}-${day}.json`;
const dayOf = (file: string, id: Id): string | null => {
  const m = /^[a-z0-9-]+-([a-z0-9]+)-(\d{4}-\d{2}-\d{2})\.json$/.exec(file);
  return m && m[1] === tagOf(id) ? m[2] : null;
};

const has = (dir: FileSystemDirectoryHandle, file: string) => dir.getFileHandle(file).then(() => true, (e) => { if (e?.name === 'NotFoundError') return false; throw e; });

/** Grava a cópia de hoje se algo mudou. Devolve o registro novo, ou null se não havia o que copiar. */
export async function writeCopy(root: FileSystemDirectoryHandle, id: Id, last?: CopyRecord, force = false): Promise<CopyRecord | null> {
  const c = await db.campaigns.get(id);
  if (!c) return null; // excluída: as cópias dela ficam na pasta
  const sig = await signature(id); // antes de ler os dados: uma mudança no meio faz copiar de novo na próxima
  const dir = await root.getDirectoryHandle(COPIES_DIR, { create: true });
  if (!force && last?.sig === sig && (await has(dir, last.file))) return null;
  const blob = new Blob([JSON.stringify(await exportReadable(id))], { type: 'application/json' });
  const file = fileName(c.name, id, localDay());
  const handle = await dir.getFileHandle(file, { create: true });
  const out = await handle.createWritable();
  try { await out.write(blob); await out.close(); } catch (e) { await out.abort().catch(() => {}); throw e; }
  // só conta como copiado o que está mesmo no disco
  if ((await handle.getFile()).size !== blob.size) throw new Error('A cópia ficou incompleta no disco.');
  await prune(dir, id, file).catch(console.error); // sobrar cópia velha não é motivo para dizer que falhou
  return { id, sig, file, at: Date.now() };
}

/** Apaga só arquivos com o nosso nome e desta campanha: os mais velhos e o de hoje com o nome antigo dela. */
async function prune(dir: FileSystemDirectoryHandle, id: Id, current: string) {
  const mine: { file: string; day: string }[] = [];
  for await (const h of (dir as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) {
    const day = h.kind === 'file' ? dayOf(h.name, id) : null;
    if (day) mine.push({ file: h.name, day });
  }
  const today = dayOf(current, id);
  const days = [...new Set(mine.map((m) => m.day))].sort().reverse().slice(0, KEEP_DAYS);
  for (const m of mine) if (m.file !== current && (m.day === today || !days.includes(m.day))) await dir.removeEntry(m.file);
}
