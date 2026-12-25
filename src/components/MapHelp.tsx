import { useState, type ReactNode } from 'react';
import {
  BookOpen, ChevronDown, Circle, Ear, Eye, ListPlus, LocateFixed, Map as MapIcon, MapPinPlus, Network, Palette, Ruler, RulerDimensionLine, Users, X, type LucideIcon,
} from 'lucide-react';
import { Btn } from './ui';

export type HelpTry = 'pin' | 'measure' | 'scale' | 'party';
interface Item { icon: LucideIcon; title: string; does: string; when: string; go?: HelpTry; goLabel?: string }

// Só entra aqui o que já existe na tela: cada função nova traz o próprio texto.
const ITEMS: Item[] = [
  { icon: MapPinPlus, title: 'Marcar', go: 'pin', goLabel: 'Pôr um marcador',
    does: 'Põe um marcador no mapa. Ele pode ser um ponto solto ou alguém, um lugar ou um objeto da campanha.',
    when: 'os jogadores perguntam o que há naquela vila. Você toca nela e lê a ficha, sem procurar.' },
  { icon: ListPlus, title: 'Ainda fora deste mapa',
    does: 'Mostra quem da campanha não tem marcador aqui. Escolha um e toque no lugar dele, ou coloque vários em sequência.',
    when: 'o mapa é novo e você já criou dez locais na campanha.' },
  { icon: Users, title: 'O grupo está aqui', go: 'party', goLabel: 'Pôr o grupo no mapa',
    does: 'Um símbolo especial, um só na campanha, que mostra onde o grupo parou. O botão Grupo leva até ele.',
    when: 'a sessão acaba no meio da viagem e você quer retomar do lugar certo.' },
  { icon: Ear, title: 'O que o grupo sabe',
    does: 'Anota em cada ponto se só você sabe dele, se o grupo ouviu falar ou se já foi lá. É um lembrete seu: quem olhar a tela continua vendo o marcador.',
    when: 'a campanha ficou um mês parada e ninguém lembra por onde já passou.' },
  { icon: BookOpen, title: 'Abrir ficha',
    does: 'Toque num marcador ligado à campanha e abra tudo o que você escreveu sobre ele, sem sair do mapa.',
    when: 'o grupo entra na taverna e você precisa do nome do dono.' },
  { icon: Network, title: 'Ver no mapa mental',
    does: 'Leva ao ponto exato do elemento no mapa mental, com as ligações dele. "Voltar ao mapa" traz você de volta.',
    when: 'o grupo prende um contrabandista e você quer ver para quem ele trabalha.' },
  { icon: MapIcon, title: 'Entrar em outro mapa',
    does: 'Um marcador pode levar a outro mapa: do reino para a cidade, da cidade para a taverna. Escolha em "Leva ao mapa", ao editar.',
    when: 'o grupo chega à capital e você quer abrir a planta dela com um toque.' },
  { icon: Palette, title: 'Mudar a aparência',
    does: 'Formato, ícone, número, foto da ficha, cor e tamanho. Comece por um modelo pronto e salve os seus.',
    when: 'você quer reconhecer masmorras, tavernas e portos sem ler os nomes, ou numerar as salas de uma masmorra.' },
  { icon: Ruler, title: 'Medir um caminho', go: 'measure', goLabel: 'Medir agora',
    does: 'Toque em cada curva ou parada: o mapa soma a distância e diz quanto tempo leva a pé, a cavalo ou no ritmo que você criar. No fim, dá para levar o grupo até lá.',
    when: 'alguém pergunta se dá para chegar às minas antes do anoitecer.' },
  { icon: Circle, title: 'Ver o alcance', go: 'measure', goLabel: 'Abrir Medir',
    does: 'Em Medir, escolha Alcance e toque num ponto. Um círculo mostra tudo que fica até certa distância, com a lista do que há dentro e o tempo até cada lugar.',
    when: 'o ladrão fugiu há meio dia e o grupo quer saber até onde ele pode ter chegado.' },
  { icon: RulerDimensionLine, title: 'Definir escala', go: 'scale', goLabel: 'Definir agora',
    does: 'Ensina ao mapa quanto vale um trecho, para a medida sair em km, léguas ou metros. Basta fazer uma vez.',
    when: 'o mapa tem uma régua desenhada ou você sabe a distância entre duas cidades.' },
  { icon: Eye, title: 'Mostrar',
    does: 'Deixa à mostra só um tipo, uma etiqueta ou o que o grupo já conhece, e escolhe quando os nomes aparecem. Nada é apagado.',
    when: 'o mapa está cheio e você só quer ver as missões.' },
  { icon: LocateFixed, title: 'Achar um marcador',
    does: 'Na lista de marcadores, toque num nome para ir até ele. Na ficha, "Nos mapas" faz o mesmo.',
    when: 'você lembra o nome do lugar, mas não onde o colocou.' },
];

/** O que cada ferramenta do mapa faz e em que hora da mesa ela ajuda. */
export function MapHelp({ onTry, onClose, extra }: { onTry?: (t: HelpTry) => void; onClose?: () => void; extra?: ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="map-help" aria-label="Como usar os mapas">
      <div className="block-head">
        <h4>Como usar</h4>
        {onClose && <Btn size="sm" variant="ghost" icon={<X size={14} />} onClick={onClose} aria-label="Fechar ajuda" title="Fechar" />}
      </div>
      <p>Seu mapa pode guardar o que existe em cada lugar:</p>
      <ol className="map-help-steps">
        <li>Toque em <strong>Marcar</strong> e depois no lugar do mapa.</li>
        <li>Ligue o ponto a alguém ou algo da campanha, ou só dê um nome.</li>
        <li>Na mesa, toque no marcador para abrir a ficha ou ver as ligações no mapa mental.</li>
      </ol>
      {onTry && <Btn variant="primary" icon={<MapPinPlus size={16} />} onClick={() => onTry('pin')}>Pôr um marcador</Btn>}
      {extra}
      <ul className="map-help-list">
        {ITEMS.map((x) => {
          const on = open === x.title; const I = x.icon;
          return (
            <li key={x.title} className={on ? 'open' : ''}>
              <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : x.title)}><I size={16} aria-hidden /><span className="grow">{x.title}</span><ChevronDown size={14} aria-hidden /></button>
              {on && (
                <div className="map-help-body">
                  <p>{x.does}</p>
                  <p><strong>Use quando</strong> {x.when}</p>
                  {x.go && onTry && x.go !== 'pin' && <Btn size="sm" onClick={() => onTry(x.go!)}>{x.goLabel}</Btn>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
