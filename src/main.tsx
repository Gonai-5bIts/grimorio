import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/literata';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@xyflow/react/dist/base.css';
import './styles.css';
import './home.css';
import App from './App';
import { Boundary } from './components/Boundary';
import { requestPersistence } from './db/db';
import { iosBrowser } from './lib/device';
import { installHistory } from './lib/history';
import { listenInstall } from './lib/install';
import { useUI } from './lib/store';

installHistory();
listenInstall();
requestPersistence().then((ok) => {
  localStorage.setItem('grimorio:persistente', ok ? '1' : '0'); // o lembrete de exportar fica mais insistente sem isso
  if (!ok && !localStorage.getItem('grimorio:aviso-persistencia')) {
    localStorage.setItem('grimorio:aviso-persistencia', '1');
    useUI.getState().toast(iosBrowser()
      ? 'O iPhone e o iPad podem apagar suas campanhas se você ficar 7 dias usando o navegador sem abrir o Grimório. Exporte de vez em quando. Veja como em Configurações, Seus dados.'
      : 'Este navegador pode apagar os dados do site se faltar espaço. Instale o app (menu do navegador) ou exporte as campanhas de vez em quando.', 'info');
  }
});

// app instalável e offline: só no site publicado (o arquivo único abre sem servidor)
if (import.meta.env.PROD && import.meta.env.MODE !== 'arquivo' && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(console.error); });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Boundary><App /></Boundary>
  </StrictMode>,
);
