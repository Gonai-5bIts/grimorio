import { create } from 'zustand';
import { isInstalled } from './device';

// O convite de instalação do Chrome, do Edge e do Android. O iPhone não tem: lá é pelo Compartilhar.
interface Invite extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
export const useInstall = create<{ invite: Invite | null; installed: boolean }>(() => ({ invite: null, installed: false }));

export function listenInstall() {
  useInstall.setState({ installed: isInstalled() });
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); useInstall.setState({ invite: e as Invite }); });
  window.addEventListener('appinstalled', () => useInstall.setState({ invite: null, installed: true }));
}

/** Precisa vir de um toque. O convite só serve uma vez. */
export async function installApp(): Promise<boolean> {
  const { invite } = useInstall.getState();
  if (!invite) return false;
  useInstall.setState({ invite: null });
  await invite.prompt();
  return (await invite.userChoice).outcome === 'accepted';
}
/** O arquivo único, aberto com dois cliques, não tem o que instalar. */
export const installable = () => import.meta.env.MODE !== 'arquivo' && location.protocol.startsWith('http');
