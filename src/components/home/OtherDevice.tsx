import { MonitorSmartphone, SquareArrowUp } from 'lucide-react';
import { isIOS, isTouch } from '../../lib/device';
import { installable, installApp, useInstall } from '../../lib/install';
import { canSend } from '../../lib/send';
import { useUI } from '../../lib/store';
import { Btn } from '../ui';

/** Os três passos para levar a campanha de um aparelho a outro. */
export function OtherDevice() {
  const send = canSend();
  return (
    <section className="hs-row" id="outro-aparelho">
      <h3>Usar em outro aparelho</h3>
      <p className="muted small">A campanha feita no computador não aparece sozinha no celular, nem o contrário: ela viaja num arquivo. Para levar:</p>
      <ol className="hs-steps small">
        <li>{send ? <>Toque em <strong>Enviar</strong> no cartão da campanha (o aviãozinho) e mande para você mesmo: WhatsApp, e-mail ou Drive.</>
          : <>Use <strong>Exportar</strong> no cartão da campanha (a seta para baixo) e mande o arquivo para você mesmo: WhatsApp, e-mail ou Drive.{!isTouch() && <> No celular, o botão costuma se chamar <strong>Enviar</strong>.</>}</>}</li>
        <li>No outro aparelho, baixe esse arquivo.</li>
        <li>Lá, abra o Grimório, toque em <strong>Importar</strong> e escolha o arquivo.</li>
      </ol>
      <p className="muted small">Para trazer de volta, faça o mesmo caminho. O Grimório reconhece a campanha, diz qual é a mais nova e pergunta se quer trocar. Ele <strong>não junta</strong> duas versões: se mudar as duas ao mesmo tempo, você escolhe uma. Por isso, mexa num aparelho de cada vez.</p>
    </section>
  );
}

/** Instalar como app, com o caminho certo para cada aparelho. */
export function InstallCard() {
  const { invite, installed } = useInstall(); const toast = useUI((s) => s.toast);
  if (installed || !installable()) return null;
  const ios = isIOS();
  if (!invite && !ios && !isTouch()) return null; // no computador sem convite, não há o que oferecer
  return (
    <section className="hs-row">
      <h3>Instalar como app</h3>
      {ios ? (
        <>
          <p className="muted small">Abre em tela cheia, funciona sem internet e escapa da limpeza de 7 dias do navegador. Mas o app instalado <strong>começa vazio</strong>, então a ordem importa:</p>
          <ol className="hs-steps small">
            <li>Aqui, no navegador, {canSend() ? <>toque em <strong>Enviar</strong> no cartão de cada campanha sua e guarde em Arquivos.</> : <>use <strong>Exportar</strong> em cada campanha sua.</>}</li>
            <li>Toque em Compartilhar <SquareArrowUp size={14} aria-hidden className="inline-icon" /> (se não aparecer, está no menu de três pontos) e em <strong>Adicionar à Tela de Início</strong>.</li>
            <li>Abra o Grimório pelo ícone novo e use <strong>Importar</strong>.</li>
          </ol>
          <p className="muted small">O que está no navegador continua lá, separado do app.</p>
        </>
      ) : (
        <>
          <p className="muted small">Abre em tela cheia, com ícone próprio, e funciona sem internet. As campanhas deste navegador continuam aparecendo no app.</p>
          {invite ? <div className="row"><Btn icon={<MonitorSmartphone size={16} />} onClick={() => void installApp().then((ok) => { if (ok) toast('Instalando. O ícone aparece junto dos seus apps.'); }).catch(() => toast('O navegador não abriu a instalação. Tente pelo menu dele.', 'info'))}>Instalar</Btn></div>
            : <p className="muted small">Abra o menu do navegador (os três pontos) e toque em <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>. Se já instalou, abra pelo ícone.</p>}
        </>
      )}
    </section>
  );
}
