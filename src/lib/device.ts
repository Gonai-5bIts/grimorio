import { motionLevel } from './theme';

/** No celular o foco automático abriria o teclado por cima da tela. */
export const hasKeyboard = () => matchMedia('(hover: hover) and (pointer: fine)').matches && innerWidth > 900;
/** Tela estreita: nos mapas, o painel lateral vira uma folha que sobe da base. */
export const isNarrow = () => matchMedia('(max-width: 900px)').matches;
export const lessMotion = () => motionLevel() === 'off';
