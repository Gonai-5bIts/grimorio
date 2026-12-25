import { Component, lazy, type ComponentType, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { settled } from '../lib/save';
import { useUI } from '../lib/store';
import { Btn } from './ui';

const KEY = 'grimorio:recarregou';

/** Tela carregada só quando abre. Numa aba antiga, depois de publicada uma versão nova, o arquivo dela
 *  já não existe: recarrega uma vez para pegar a versão atual. Se falhar de novo, mostra o aviso. */
export const lazyPage = (load: () => Promise<{ default: ComponentType }>) => lazy(async () => {
  try { return await load(); } catch (err) {
    const last = Number(sessionStorage.getItem(KEY)) || 0;
    await settled();
    if (Date.now() - last < 20_000 || useUI.getState().saveState === 'error') throw err;
    sessionStorage.setItem(KEY, String(Date.now()));
    location.reload();
    return new Promise<never>(() => {});
  }
});

/** Erro numa tela não derruba o app inteiro: explica e oferece a saída. */
export class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err: unknown) { console.error(err); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="center-page" role="alert">
        <h2>Esta tela não abriu</h2>
        <p className="muted">Suas campanhas continuam guardadas neste navegador. Recarregue para tentar de novo.</p>
        <Btn variant="primary" icon={<RefreshCw size={16} />} onClick={async () => { await settled(); location.reload(); }}>Recarregar</Btn>
      </div>
    );
  }
}
