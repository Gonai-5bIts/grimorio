import { Suspense, useEffect } from 'react';
import { CampaignProvider, useCampaign } from './lib/campaign';
import { remember } from './lib/remember';
import { dropQuery, useRoute } from './lib/router';
import { useUI } from './lib/store';
import { kindBySection } from './lib/kinds';
import { createBackup } from './db/io';
import { errorMessage } from './lib/save';
import { autoCopy, loadFolder } from './lib/folder';
import { Shell } from './components/Shell';
import { Drawer } from './components/EntitySheet';
import { ConfirmDialog, Toasts } from './components/Overlays';
import { ImportChoiceDialog } from './components/ImportChoice';
import { ImportReportDialog } from './components/ImportReport';
import { Loading } from './components/motion';
import { Boundary, lazyPage } from './components/Boundary';
import { CampaignsPage } from './pages/Campaigns';
import { Overview } from './pages/Overview';
import { EntityLibrary } from './pages/EntityLibrary';
import { SessionsPage } from './pages/Sessions';
import { SearchPage } from './pages/Search';
import { SettingsPage } from './pages/Settings';
import { TimelinePage } from './pages/Timeline';
import { TableModePage } from './pages/TableMode';

// o mapa (React Flow) é a parte mais pesada: só baixa quando for aberto
const MindMap = lazyPage(() => import('./pages/MindMap').then((m) => ({ default: m.MindMap })));
const MapsPage = lazyPage(() => import('./pages/Maps').then((m) => ({ default: m.MapsPage })));

export default function App() {
  const route = useRoute();
  const closeDrawer = useUI((s) => s.closeDrawer);
  useEffect(() => { void loadFolder(); }, []);
  const wanted = route.campaignId ? route.query.get('abrir') : null; // busca e constelação da tela inicial: abre direto na ficha
  useEffect(() => { closeDrawer(); }, [route.campaignId, closeDrawer]);
  useEffect(() => {
    if (!wanted) return;
    useUI.getState().openEntity(wanted, true);
    dropQuery(); // recarregar a página não reabre a ficha
  }, [wanted]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !useUI.getState().confirmReq && useUI.getState().drawer.length) useUI.getState().closeDrawer();
    };
    // arquivo solto fora de uma área que o aceite: o navegador sairia do app para abri-lo
    const onDrag = (e: DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('dragover', onDrag); window.addEventListener('drop', onDrag);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('dragover', onDrag); window.removeEventListener('drop', onDrag);
    };
  }, []);
  return (
    <>
      {route.campaignId
        ? (
          <CampaignProvider id={route.campaignId} notFound={<NotFound />}>
            <AutoBackup />
            <Shell><Boundary key={route.section}><Page /></Boundary></Shell>
            <Drawer />
          </CampaignProvider>
        )
        : <CampaignsPage />}
      <ImportChoiceDialog />
      <ImportReportDialog />
      <ConfirmDialog />
      <Toasts />
    </>
  );
}

function Page() {
  const { section } = useRoute();
  const kind = kindBySection(section);
  if (kind) return <EntityLibrary kind={kind} key={kind} />;
  switch (section) {
    case 'mapa': return <Suspense fallback={<Loading label="Abrindo o mapa…" />}><MindMap /></Suspense>;
    case 'mapas': return <Suspense fallback={<Loading label="Abrindo os mapas…" />}><MapsPage /></Suspense>;
    case 'sessoes': return <SessionsPage />;
    case 'linha-do-tempo': return <TimelinePage />;
    case 'mesa': return <TableModePage />;
    case 'busca': return <SearchPage />;
    case 'config': return <SettingsPage />;
    default: return <Overview />;
  }
}

/** Backup automático ao abrir a campanha, a cada 10 min com ela aberta e ao sair (no celular, o sistema costuma
 *  fechar a página antes dos 10 min: o da próxima abertura guarda o que ficou); cópia na pasta a cada 5 min e ao
 *  trocar de aba. Todos ignoram quando nada mudou desde a última vez. */
function AutoBackup() {
  const { campaign } = useCampaign();
  useEffect(() => {
    const id = campaign.id;
    remember('grimorio:last', id);
    const run = () => createBackup(id).catch(backupFailed);
    const start = setTimeout(run, 1200); // depois da animação de abrir
    const t = setInterval(run, 10 * 60 * 1000);
    const copy = () => { void autoCopy(id); };
    const first = setTimeout(copy, 8000); // o que ficou por copiar ao fechar da última vez
    const t2 = setInterval(copy, 5 * 60 * 1000);
    const onHide = () => { if (document.visibilityState === 'hidden') copy(); };
    document.addEventListener('visibilitychange', onHide);
    return () => { clearInterval(t); clearInterval(t2); clearTimeout(first); clearTimeout(start); document.removeEventListener('visibilitychange', onHide); run(); copy(); };
  }, [campaign.id]);
  return null;
}

let warnedBackup = false;
function backupFailed(err: unknown) {
  console.error(err);
  if (warnedBackup) return; // avisa uma vez por visita, sem encher a tela
  warnedBackup = true;
  useUI.getState().toast(`Backup automático falhou: ${errorMessage(err, 'erro desconhecido.')}`, 'error');
}

function NotFound() {
  return (
    <div className="center-page">
      <h2>Campanha não encontrada</h2>
      <p className="muted">Ela pode ter sido excluída ou o link está errado.</p>
      <a className="btn btn-primary btn-md" href="#/">Ver campanhas</a>
    </div>
  );
}
