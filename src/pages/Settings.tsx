import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CoverDialog } from '../components/home/CoverDialog';
import { Download, ImageIcon, Plus, X, RotateCcw, Save, HardDrive } from 'lucide-react';
import { db } from '../db/db';
import { useCampaign } from '../lib/campaign';
import { useUI } from '../lib/store';
import { save } from '../lib/save';
import { updateCampaign, uid } from '../db/repo';
import { createBackup, downloadAll, downloadCampaign, restoreBackup, slug } from '../db/io';
import { AiGuideBtn, HoldBtn, ProgressBtn } from '../components/motion';
import { FolderPanel } from '../components/FolderCopy';
import { ImportBtn } from '../components/ImportReport';
import { SendBtn } from '../components/SendBtn';
import { canSend } from '../lib/send';
import { go } from '../lib/router';
import { AutoText, Btn } from '../components/ui';

export function SettingsPage() {
  const { campaign, relationships } = useCampaign();
  const { toast } = useUI();
  const [covering, setCovering] = useState(false);
  const backups = useLiveQuery(() => db.backups.where('campaignId').equals(campaign.id).reverse().sortBy('createdAt'), [campaign.id]);
  const storage = useLiveQuery(async () => {
    const est = await navigator.storage?.estimate?.();
    const persisted = await navigator.storage?.persisted?.();
    return { used: est?.usage ?? 0, quota: est?.quota ?? 0, persisted: !!persisted };
  }, [backups?.length]);
  const up = (patch: Parameters<typeof updateCampaign>[1]) => save(() => updateCampaign(campaign.id, patch));
  const types = campaign.relationTypes;
  const usage = (id: string) => relationships.filter((r) => r.typeId === id).length;

  return (
    <div className="page settings">
      <header className="page-head"><div><p className="eyebrow">Campanha</p><h1>Configurações</h1></div></header>

      <section className="panel">
        <h2>Dados da campanha</h2>
        <div className="grid2">
          <AutoText label="Nome" value={campaign.name} saveKey="c:name" fallback="Sem nome" onCommit={(name) => up({ name: name.trim() || 'Sem nome' })} />
          <AutoText label="Sistema" value={campaign.system} saveKey="c:system" onCommit={(system) => up({ system })} placeholder="Opcional" />
          <AutoText label="Premissa" multiline className="span2" value={campaign.description} saveKey="c:desc" onCommit={(description) => up({ description })} />
        </div>
        <div className="row gap wrap">
          <Btn icon={<ImageIcon size={16} />} onClick={() => setCovering(true)}>Mudar capa</Btn>
          <span className="muted small">A imagem do cartão desta campanha na tela inicial: uma sua, um mapa ou a constelação.</span>
        </div>
      </section>

      {covering && <CoverDialog campaignId={campaign.id} close={() => setCovering(false)} />}

      <section className="panel">
        <div className="block-head">
          <h2>Tipos de relacionamento</h2>
          <Btn size="sm" icon={<Plus size={14} />} onClick={() => up((c) => ({ relationTypes: [...c.relationTypes, { id: uid(), label: 'novo tipo', color: '#a8a296' }] }))}>Tipo</Btn>
        </div>
        <p className="muted small">Aparecem ao conectar elementos e colorem as linhas do mapa. Qualquer conexão também aceita um rótulo livre.</p>
        <ul className="reltypes">
          {types.map((t) => (
            <li key={t.id}>
              <input type="color" value={t.color} aria-label={`Cor de ${t.label}`} onChange={(e) => { const color = e.target.value; up((c) => ({ relationTypes: c.relationTypes.map((x) => (x.id === t.id ? { ...x, color } : x)) })); }} />
              <AutoText value={t.label} saveKey={`rt:${t.id}`} className="grow" onCommit={(label) => up((c) => ({ relationTypes: c.relationTypes.map((x) => (x.id === t.id ? { ...x, label } : x)) }))} />
              <span className="muted small">{usage(t.id)} em uso</span>
              <HoldBtn size="sm" variant="ghost" icon={<X size={14} />} aria-label={`Remover tipo ${t.label} (segure)`} title="Remover tipo"
                hint={usage(t.id) ? `Segure para remover "${t.label}". ${usage(t.id) === 1 ? 'A conexão que o usa continua' : `As ${usage(t.id)} conexões que o usam continuam`}, com o texto "${t.label}" como rótulo livre.` : `Segure para remover "${t.label}".`}
                onConfirm={async () => {
                  await save(async () => {
                    await db.transaction('rw', [db.relationships, db.campaigns], async () => {
                      await db.relationships.where('campaignId').equals(campaign.id).filter((r) => r.typeId === t.id)
                        .modify((r) => { r.label = r.label || t.label; r.typeId = null; });
                      await updateCampaign(campaign.id, (c) => ({ relationTypes: c.relationTypes.filter((x) => x.id !== t.id) }));
                    });
                  });
                }} />
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h2>Exportar e importar</h2>
        <p className="muted small">O arquivo JSON contém tudo (inclusive imagens). {canSend() && 'Enviar manda esse arquivo por WhatsApp, Drive ou e-mail, para abrir em outro aparelho. '}Importar cria uma campanha nova; se você já tiver a do arquivo, pergunta antes de trocar. Para uma IA editar esta campanha, mande o arquivo exportado (as instruções já vão dentro). Para criar uma do zero, cole o guia na conversa com ela.</p>
        <div className="row gap wrap">
          {canSend() && <SendBtn c={campaign} variant="primary">Enviar campanha</SendBtn>}
          <ProgressBtn variant={canSend() ? 'subtle' : 'primary'} icon={<Download size={16} />} doneLabel="Exportada" run={() => downloadCampaign(campaign.id, `${slug(campaign.name)}.json`)}>Exportar esta campanha</ProgressBtn>
          <ProgressBtn icon={<HardDrive size={16} />} doneLabel="Backup baixado" run={downloadAll}>Backup de todas as campanhas</ProgressBtn>
          <ImportBtn>Importar arquivo</ImportBtn>
          <AiGuideBtn />
        </div>
      </section>

      <FolderPanel campaignId={campaign.id} />

      <section className="panel">
        <div className="block-head">
          <h2>Backups automáticos</h2>
          <ProgressBtn size="sm" icon={<Save size={14} />} doneLabel="Criado" run={() => createBackup(campaign.id, 'Manual')}>Criar agora</ProgressBtn>
        </div>
        <p className="muted small">Feitos ao abrir a campanha, a cada 10 minutos com ela aberta, ao sair e antes de cada exclusão ou troca por um arquivo (guarda os 10 últimos). Ficam neste navegador: servem para voltar atrás, não para o caso de os dados dele serem apagados.</p>
        {backups?.length ? (
          <ul className="backup-list">
            {backups.map((b) => (
              <li key={b.id}>
                <span className="grow">{new Date(b.createdAt).toLocaleString('pt-BR')} <span className="muted small">· {b.label} · {(b.data.length / 1024).toFixed(0)} KB</span></span>
                <Btn size="sm" variant="ghost" icon={<RotateCcw size={14} />} onClick={async () => {
                  const id = await save(() => restoreBackup(b.id));
                  if (id) { toast('Restaurado como nova campanha (a atual não foi alterada).'); go(id, 'visao'); }
                }}>Restaurar cópia</Btn>
              </li>
            ))}
          </ul>
        ) : <p className="muted small">Nenhum backup ainda.</p>}
        {storage && (
          <p className="muted small">
            Armazenamento: {(storage.used / 1048576).toFixed(1)} MB usados{storage.quota ? ` de ${(storage.quota / 1073741824).toFixed(1)} GB` : ''}.{' '}
            {storage.persisted ? 'O navegador marcou os dados como persistentes.' : 'O navegador pode apagar dados se faltar espaço: exporte backups.'}
          </p>
        )}
      </section>
    </div>
  );
}
