import Dexie, { type Table } from 'dexie';
import { create } from 'zustand';
import { writeCopy, type CopyRecord } from '../db/copies';
import { db } from '../db/db';
import { markExported } from '../db/io';
import type { Id } from '../db/types';
import { settled } from './save';

// Cópia automática numa pasta escolhida pelo mestre. Só em navegadores que deixam o site gravar em pasta
// (Chrome e Edge de computador, em geral); nos outros vale o lembrete de exportar.

type Perm = { mode: 'readwrite' };
type Dir = FileSystemDirectoryHandle & { queryPermission?(o: Perm): Promise<PermissionState>; requestPermission?(o: Perm): Promise<PermissionState> };
type Picker = (o: { id: string; mode: 'readwrite'; startIn: string }) => Promise<Dir>;
const picker = () => (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker;
export const canUseFolder = () => typeof window !== 'undefined' && !!picker();

/** Banco à parte: a pasta é deste navegador, não faz parte das campanhas nem dos arquivos exportados. */
const store = new Dexie('grimorio-pasta') as Dexie & { dir: Table<{ id: string; dir: Dir }, string>; copies: Table<CopyRecord, string> };
store.version(1).stores({ dir: 'id', copies: 'id' });

/** off: desligada. on: copiando. ask: o navegador quer a permissão de novo. lost: a pasta sumiu. error: não gravou. */
export type FolderStatus = 'loading' | 'off' | 'on' | 'ask' | 'lost' | 'error';
interface FolderState { status: FolderStatus; name: string; error: string; at: number }
export const useFolder = create<FolderState>(() => ({ status: 'loading', name: '', error: '', at: 0 }));
const set = useFolder.setState;

let current: Dir | null = null;
const allowed = async (d: Dir) => !d.queryPermission || (await d.queryPermission({ mode: 'readwrite' })) === 'granted';

/** Ao abrir o app: há pasta guardada, e ainda podemos gravar nela? */
export async function loadFolder() {
  if (!canUseFolder()) { set({ status: 'off' }); return; }
  try {
    const saved = (await store.dir.get('pasta'))?.dir;
    if (!saved) { current = null; set({ status: 'off', name: '' }); return; }
    current = saved;
    set({ status: (await allowed(saved)) ? 'on' : 'ask', name: saved.name, error: '' });
  } catch (e) { console.error(e); set({ status: 'off' }); }
}

function failed(e: unknown) {
  console.error(e);
  const name = (e as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') set({ status: 'ask' });
  else if (name === 'NotFoundError') set({ status: 'lost' });
  else set({ status: 'error', error: name === 'QuotaExceededError' ? 'O disco está sem espaço.' : name === 'NoModificationAllowedError' ? 'O arquivo está aberto em outro programa.' : 'O computador não deixou gravar o arquivo.' });
}

/** Duas abas do app não gravam o mesmo arquivo ao mesmo tempo. */
const alone = <T,>(fn: () => Promise<T>): Promise<T> => (navigator.locks ? navigator.locks.request('grimorio-pasta', fn) as Promise<T> : fn());

async function copy(ids: Id[], force: boolean): Promise<boolean> {
  const dir = current; if (!dir) return false;
  await settled();
  return alone(async () => {
    try {
      if (!(await allowed(dir))) { set({ status: 'ask' }); return false; }
      for (const id of ids) {
        const r = await writeCopy(dir, id, await store.copies.get(id), force);
        if (current !== dir) return false; // desligaram ou trocaram de pasta no meio
        if (r) { await store.copies.put(r); markExported([id]); }
      }
      set({ status: 'on', error: '', at: Date.now() });
      return true;
    } catch (e) { if (current === dir) failed(e); return false; }
  });
}

/** Chamada de tempos em tempos: só grava se a campanha mudou. Depois de um erro tenta de novo sozinha. */
export async function autoCopy(id: Id) {
  const s = useFolder.getState().status;
  if (s === 'on' || s === 'error' || s === 'lost') await copy([id], false);
}
const allIds = async () => (await db.campaigns.toCollection().primaryKeys()) as Id[];
/** A última cópia desta campanha (para mostrar na tela). */
export const lastCopy = (id: Id) => store.copies.get(id);

/** Escolhe a pasta e já copia tudo. Precisa vir de um clique. Devolve null se a pessoa desistiu. */
export async function chooseFolder(): Promise<boolean | null> {
  let dir: Dir;
  try { dir = await picker()!({ id: 'grimorio', mode: 'readwrite', startIn: 'documents' }); }
  catch (e) { if ((e as { name?: string })?.name === 'AbortError') return null; throw e; }
  await store.copies.clear(); // pasta nova: nada foi copiado para ela ainda
  await store.dir.put({ id: 'pasta', dir });
  current = dir;
  set({ status: 'on', name: dir.name, error: '' });
  return copy(await allIds(), true);
}

/** O navegador pediu a permissão de novo. Precisa vir de um clique. */
export async function resumeFolder(): Promise<boolean> {
  if (!current) return false;
  if (current.requestPermission && (await current.requestPermission({ mode: 'readwrite' })) !== 'granted') return false;
  return copy(await allIds(), false);
}
export const copyNow = async () => copy(await allIds(), true);

/** Para de copiar. Os arquivos que já estão na pasta ficam lá. */
export async function stopFolder() {
  current = null;
  await store.dir.clear(); await store.copies.clear();
  set({ status: 'off', name: '', error: '' });
}
