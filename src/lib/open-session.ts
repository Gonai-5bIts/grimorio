import type { Id } from '../db/types';
import { isNarrow } from './device';
import { go } from './router';
import { useUI } from './store';

/** Vai para uma sessão a partir da ficha. Em tela estreita a ficha cobre tudo: sem fechá-la, o toque pareceria não fazer nada. */
export function openSession(campaignId: Id, sessionId: Id) {
  if (isNarrow()) useUI.getState().closeDrawer();
  go(campaignId, 'sessoes', sessionId);
}
