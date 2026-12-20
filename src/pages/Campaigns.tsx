import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, Plus, Upload, Download, Trash2, Sparkles } from 'lucide-react';
import { db } from '../db/db';
import { createCampaign, deleteCampaign } from '../db/repo';
import { downloadJSON, exportCampaign, importFile, slug } from '../db/io';
import { createSample } from '../db/sample';
import { go } from '../lib/router';
import { useUI } from '../lib/store';
import { save } from '../lib/save';
import { Btn, Empty, relTime } from '../components/ui';

export function CampaignsPage() {
  const campaigns = useLiveQuery(() => db.campaigns.orderBy('updatedAt').reverse().toArray(), []);
  const counts = useLiveQuery(async () => {
    const all = await db.entities.toArray();
    const m = new Map<string, number>();
    all.forEach((e) => m.set(e.campaignId, (m.get(e.campaignId) ?? 0) + 1));
    return m;
  }, []);
  const { toast, confirm } = useUI();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [system, setSystem] = useState('');
  const [desc, setDesc] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const create = async () => {
    const c = await save(() => createCampaign(name, desc, system));
    if (c) go(c.id, 'visao');
  };

  const onImport = async (f: File) => {
    try {
      const ids = await importFile(await f.text());
      toast(ids.length > 1 ? `${ids.length} campanhas importadas.` : 'Campanha importada.');
      if (ids.length === 1) go(ids[0], 'visao');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Falha ao importar.', 'error');
    }
  };

  return (
    <div className="campaigns-page">
      <header className="campaigns-head">
        <div className="brand big"><BookOpen size={26} strokeWidth={1.5} /><span>Grimório</span></div>
        <p className="muted">Sua mesa de preparação: personagens, lugares, tramas e sessões ligados num só lugar. Tudo fica salvo neste navegador.</p>
      </header>

      <section className="campaigns-actions">
        <h1>Campanhas</h1>
        <span className="grow" />
        <Btn icon={<Upload size={16} />} onClick={() => file.current?.click()}>Importar</Btn>
        <Btn variant="primary" icon={<Plus size={16} />} onClick={() => setCreating(true)}>Nova campanha</Btn>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onImport(f); }} />
      </section>

      {creating && (
        <form className="card create-card" onSubmit={(e) => { e.preventDefault(); create(); }}>
          <div className="field"><label htmlFor="cn">Nome</label><input id="cn" className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="A Queda de Valmora" required /></div>
          <div className="field"><label htmlFor="cs">Sistema (opcional)</label><input id="cs" className="input" value={system} onChange={(e) => setSystem(e.target.value)} placeholder="Qualquer um: D&D, Tormenta, Ordem Paranormal, próprio…" /></div>
          <div className="field span2"><label htmlFor="cd">Premissa (opcional)</label><textarea id="cd" className="input" rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Do que se trata a campanha, em uma frase" /></div>
          <div className="row gap span2 end">
            <Btn variant="ghost" onClick={() => setCreating(false)}>Cancelar</Btn>
            <Btn variant="primary" type="submit">Criar campanha</Btn>
          </div>
        </form>
      )}

      {campaigns && campaigns.length === 0 && !creating && (
        <Empty icon={<BookOpen size={28} />} title="Nenhuma campanha ainda">
          <p className="muted">Crie a primeira ou abra um exemplo pronto para explorar o app.</p>
          <div className="row gap center">
            <Btn variant="primary" icon={<Plus size={16} />} onClick={() => setCreating(true)}>Nova campanha</Btn>
            <Btn icon={<Sparkles size={16} />} onClick={async () => { const id = await save(createSample); if (id) go(id, 'visao'); }}>Abrir exemplo</Btn>
          </div>
        </Empty>
      )}

      <ul className="campaign-grid">
        {campaigns?.map((c) => (
          <li key={c.id} className="campaign-card">
            <a href={`#/c/${c.id}/visao`} className="campaign-link">
              <h2>{c.name}</h2>
              {c.system && <span className="muted small">{c.system}</span>}
              <p className="clamp2">{c.description || <span className="muted">Sem premissa.</span>}</p>
              <span className="muted small">{counts?.get(c.id) ?? 0} elementos · editada {relTime(c.updatedAt)}</span>
            </a>
            <div className="campaign-tools">
              <Btn size="sm" variant="ghost" icon={<Download size={14} />} title="Exportar JSON" aria-label={`Exportar ${c.name}`}
                onClick={async () => downloadJSON(await exportCampaign(c.id), `${slug(c.name)}.json`)} />
              <Btn size="sm" variant="ghost" icon={<Trash2 size={14} />} title="Excluir campanha" aria-label={`Excluir ${c.name}`}
                onClick={async () => {
                  const ok = await confirm({
                    title: `Excluir "${c.name}"?`,
                    message: 'Todos os elementos, conexões, sessões e backups internos desta campanha serão apagados deste navegador. Um arquivo JSON será baixado antes, por segurança.',
                    confirmLabel: 'Baixar cópia e excluir', danger: true,
                  });
                  if (!ok) return;
                  downloadJSON(await exportCampaign(c.id), `${slug(c.name)}-antes-de-excluir.json`);
                  await save(() => deleteCampaign(c.id));
                  toast('Campanha excluída. A cópia em JSON foi baixada.', 'info');
                }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
