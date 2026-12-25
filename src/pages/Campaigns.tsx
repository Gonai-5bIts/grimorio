import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, Plus, Download, Trash2, Sparkles } from 'lucide-react';
import { db } from '../db/db';
import { createCampaign, deleteCampaign } from '../db/repo';
import { downloadCampaign, slug } from '../db/io';
import { ImportBtn } from '../components/ImportReport';
import { AiGuideBtn, HoldBtn, ProgressBtn } from '../components/motion';
import { createSample } from '../db/sample';
import { go } from '../lib/router';
import { useUI } from '../lib/store';
import { save, saved } from '../lib/save';
import { plural } from '../lib/format';
import { Btn, Empty, relTime } from '../components/ui';

export function CampaignsPage() {
  const campaigns = useLiveQuery(() => db.campaigns.orderBy('updatedAt').reverse().toArray(), []);
  const counts = useLiveQuery(async () => {
    const all = await db.entities.toArray();
    const m = new Map<string, number>();
    all.forEach((e) => m.set(e.campaignId, (m.get(e.campaignId) ?? 0) + 1));
    return m;
  }, []);
  const { toast } = useUI();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [system, setSystem] = useState('');
  const [desc, setDesc] = useState('');

  const create = async () => {
    const c = await save(() => createCampaign(name, desc, system));
    if (c) go(c.id, 'visao');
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
        <AiGuideBtn />
        <ImportBtn>Importar</ImportBtn>
        <Btn variant="primary" icon={<Plus size={16} />} onClick={() => setCreating(true)}>Nova campanha</Btn>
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
              <span className="muted small">{plural(counts?.get(c.id) ?? 0, 'elemento', 'elementos')} · editada {relTime(c.updatedAt)}</span>
            </a>
            <div className="campaign-tools">
              <ProgressBtn size="sm" variant="ghost" icon={<Download size={14} />} title="Exportar JSON" aria-label={`Exportar ${c.name}`}
                run={() => downloadCampaign(c.id, `${slug(c.name)}.json`)} />
              <HoldBtn size="sm" variant="ghost" icon={<Trash2 size={14} />} title="Excluir campanha" aria-label={`Excluir ${c.name} (segure)`}
                hint="Segure para excluir a campanha inteira deste navegador. Um arquivo JSON com tudo é baixado antes, por segurança."
                onConfirm={async () => {
                  await downloadCampaign(c.id, `${slug(c.name)}-antes-de-excluir.json`);
                  if (await saved(() => deleteCampaign(c.id))) toast('Campanha excluída. A cópia em JSON foi baixada.', 'info');
                }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
