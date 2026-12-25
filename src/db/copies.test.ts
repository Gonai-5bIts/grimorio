import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { db } from './db';
import { COPIES_DIR, writeCopy } from './copies';
import { createCampaign, createEntity, updateCampaign } from './repo';
import { importFile } from './io';

/** Pasta de mentira, com as mesmas chamadas que o navegador oferece. */
class Dir {
  kind = 'directory'; files = new Map<string, string>(); dirs = new Map<string, Dir>(); cut = false; fail: string | null = null;
  constructor(public name = 'pasta') {}
  async getDirectoryHandle(n: string) { if (this.fail) throw new DOMException('x', this.fail); let d = this.dirs.get(n); if (!d) this.dirs.set(n, d = new Dir(n)); return d; }
  async getFileHandle(n: string, o?: { create?: boolean }) {
    if (!this.files.has(n)) { if (!o?.create) throw new DOMException('x', 'NotFoundError'); this.files.set(n, ''); }
    return {
      createWritable: async () => { let t = ''; return { write: async (b: Blob) => { t = await b.text(); }, close: async () => { this.files.set(n, this.cut ? t.slice(0, 5) : t); }, abort: async () => {} }; },
      getFile: async () => new Blob([this.files.get(n)!]),
    };
  }
  async removeEntry(n: string) { this.files.delete(n); }
  async *values() { for (const n of [...this.files.keys()]) yield { kind: 'file', name: n }; }
}
const make = () => { const d = new Dir(); return { d, root: d as unknown as FileSystemDirectoryHandle, files: () => d.dirs.get(COPIES_DIR)!.files }; };
afterEach(() => { vi.useRealTimers(); });

describe('cópia em pasta', () => {
  it('grava um arquivo que o próprio app importa de volta, e não repete se nada mudou', async () => {
    const c = await createCampaign('Valmora: a Queda'); await createEntity(c.id, 'location', { name: 'Porto' });
    const { root, files } = make();
    const r = (await writeCopy(root, c.id))!;
    expect([...files().keys()]).toEqual([r.file]);
    expect(r.file).toMatch(/^valmora-a-queda-[a-z0-9]{12}-\d{4}-\d\d-\d\d\.json$/);
    const { ids, report } = await importFile(files().get(r.file)!);
    expect([report.entities, (await db.campaigns.get(ids[0]))!.name]).toEqual([1, 'Valmora: a Queda']);
    expect(await writeCopy(root, c.id, r)).toBeNull();
    files().delete(r.file); // apagaram a cópia da pasta: faz de novo
    expect(await writeCopy(root, c.id, r)).not.toBeNull();
  });

  it('guarda 7 dias, troca o nome no mesmo dia e nunca toca em arquivo alheio', async () => {
    const c = await createCampaign('Um'); const other = await createCampaign('Outra');
    const { root, files } = make();
    const theirs = (await writeCopy(root, other.id))!.file;
    files().set('minhas-fotos.json', 'x'); files().set('um-2020-01-01.json', 'x');
    vi.useFakeTimers({ toFake: ['Date'] });
    for (let i = 1; i <= 9; i++) { vi.setSystemTime(new Date(2027, 0, i, 12)); await updateCampaign(c.id, { description: `dia ${i}` }); await writeCopy(root, c.id); }
    await updateCampaign(c.id, { name: 'Dois' }); await writeCopy(root, c.id);
    const all = [...files().keys()];
    expect(all).toEqual(expect.arrayContaining([theirs, 'minhas-fotos.json', 'um-2020-01-01.json']));
    const mine = all.filter((f) => /-2027-/.test(f)).map((f) => `${f.split('-')[0]} ${f.slice(-7, -5)}`).sort();
    expect(mine).toEqual(['dois 09', 'um 03', 'um 04', 'um 05', 'um 06', 'um 07', 'um 08']);
  });

  it('cópia cortada ou pasta sumida é erro, nunca "copiado"; campanha excluída não mexe na pasta', async () => {
    const c = await createCampaign('X'); const { d, root, files } = make();
    const r = (await writeCopy(root, c.id))!;
    d.dirs.get(COPIES_DIR)!.cut = true;
    await expect(writeCopy(root, c.id, r, true)).rejects.toThrow(/incompleta/);
    d.fail = 'NotFoundError';
    await expect(writeCopy(root, c.id, r)).rejects.toMatchObject({ name: 'NotFoundError' });
    d.fail = null;
    await db.campaigns.delete(c.id);
    expect(await writeCopy(root, c.id, r)).toBeNull();
    expect(files().size).toBe(1);
  });
});
