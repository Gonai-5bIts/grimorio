import { motionLevel } from './theme';

/** No celular o foco automático abriria o teclado por cima da tela. */
export const hasKeyboard = () => matchMedia('(hover: hover) and (pointer: fine)').matches && innerWidth > 900;
/** Tela estreita: nos mapas, o painel lateral vira uma folha que sobe da base. */
export const isNarrow = () => matchMedia('(max-width: 900px)').matches;
/** Celular deitado: pouca altura e dedo. A largura mínima deixa de fora o celular em pé com o teclado aberto. O mesmo texto está em maps.css e styles.css. */
export const LOW = '(max-height: 500px) and (min-width: 560px) and (pointer: coarse)';
export const COMPACT = `(max-width: 900px), ${LOW}`;
export const isLow = () => matchMedia(LOW).matches;
/** Nos mapas: tela estreita ou celular deitado, por mais largo que seja. Os painéis abrem por cima do mapa. */
export const isCompact = () => matchMedia(COMPACT).matches;
/** O dedo é o ponteiro principal: escolhe o texto do gesto certo (tocar, e não clicar). */
export const isTouch = () => matchMedia('(pointer: coarse)').matches;
/** Aceita o dedo, mesmo que o ponteiro principal seja o mouse. */
export const hasTouch = () => matchMedia('(any-pointer: coarse)').matches;
export const lessMotion = () => motionLevel() === 'off';

/** iPhone ou iPad (o iPad se apresenta como Mac, mas tem tela de toque). */
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
/** Aberto como app, pela tela inicial do aparelho. */
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
/** No iPhone, o que se escreve no navegador pode ser apagado depois de 7 dias de uso sem abrir o site; o app instalado escapa disso, mas começa vazio. */
export const iosBrowser = () => isIOS() && !isInstalled();
