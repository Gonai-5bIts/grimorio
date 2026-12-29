import { Send } from 'lucide-react';
import type { Campaign } from '../db/types';
import { sendCampaign } from '../lib/send';
import { ProgressBtn } from './motion';

type Props = Omit<React.ComponentProps<typeof ProgressBtn>, 'run' | 'icon'>;
/** Abre o "compartilhar" do aparelho com a campanha. Mostre só onde `canSend()`. */
export const SendBtn = ({ c, size, ...rest }: Props & { c: Campaign }) => (
  <ProgressBtn size={size} icon={<Send size={size === 'sm' ? 15 : 16} />} doneLabel="Enviada" title="Enviar: manda a campanha inteira por WhatsApp, Drive ou e-mail, para abrir em outro aparelho"
    run={() => sendCampaign(c.id, c.name)} {...rest} />
);
