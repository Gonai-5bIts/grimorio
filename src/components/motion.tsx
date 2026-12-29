import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Bot, Check, Star } from 'lucide-react';
import { useUI } from '../lib/store';
import { errorMessage } from '../lib/save';
import { holdQuestion } from '../lib/format';
import { aiGuideText } from '../lib/ai-guide';
import { Btn } from './ui';

type BtnBase = Omit<React.ComponentProps<typeof Btn>, 'onClick'>;

/** Segurar para confirmar: ações destrutivas sem caixa de diálogo.
 *  Um toque rápido só explica o que vai acontecer. Funciona com Enter/Espaço segurados.
 *  Leitor de tela e controle por voz não seguram: para eles, abre a caixa de confirmação. */
export function HoldBtn({ onConfirm, hint, ms = 900, className = '', style, ...rest }: BtnBase & {
  onConfirm: () => unknown; hint: string; ms?: number;
}) {
  const { toast, confirm } = useUI.getState(); // ações da loja: não mudam
  const [state, setState] = useState<'idle' | 'holding' | 'done'>('idle');
  const t0 = useRef(0);
  const touched = useRef(0); // último toque, clique ou tecla de verdade
  const timer = useRef<number>(0);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; clearTimeout(timer.current); }; }, []);
  // trocar de janela ou de aba no meio cancela: soltar a tecla lá fora não chega aqui
  useEffect(() => {
    if (state !== 'holding') return;
    const cancel = () => { clearTimeout(timer.current); setState('idle'); };
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', cancel);
    return () => { window.removeEventListener('blur', cancel); document.removeEventListener('visibilitychange', cancel); };
  }, [state]);
  const start = () => {
    if (state !== 'idle') return;
    t0.current = Date.now();
    setState('holding');
    timer.current = window.setTimeout(fire, ms);
  };
  const fire = async () => {
    setState('done');
    navigator.vibrate?.(18);
    try { await onConfirm(); } catch (err) { toast(errorMessage(err, 'Não deu certo.'), 'error'); }
    setTimeout(() => alive.current && setState('idle'), 450);
  };
  const ask = async () => {
    if (state !== 'idle') return;
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {}); // a caixa ficaria atrás da tela cheia
    const q = holdQuestion(hint);
    if (await confirm({ title: q.title, message: q.message, confirmLabel: q.verb, danger: true })) await fire();
  };
  const stop = (tap: boolean) => {
    touched.current = Date.now();
    if (state !== 'holding') return;
    clearTimeout(timer.current);
    setState('idle');
    if (tap && Date.now() - t0.current < 300) toast(hint, 'info');
  };
  return (
    <Btn {...rest} className={`hold-btn is-${state} ${className}`}
      style={{ ...style, '--hold': `${ms}ms` } as CSSProperties}
      title={`${rest.title ?? ''} (segure)`.trim()}
      onPointerDown={(e) => { if (e.button === 0) start(); }}
      onPointerUp={() => stop(true)} onPointerLeave={() => stop(false)} onPointerCancel={() => stop(false)} onBlur={() => stop(false)}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => { if (e.detail === 0 && Date.now() - touched.current > 700) void ask(); }}
      onKeyDown={(e) => { touched.current = Date.now(); if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); start(); } }}
      onKeyUp={(e) => { if (e.key === 'Enter' || e.key === ' ') stop(true); }}
    />
  );
}

/** Botão que vira barra de progresso enquanto a tarefa roda e termina com um "feito". Se `run` devolver `false`, volta ao normal sem dizer que fez. */
export function ProgressBtn({ run, onDone, doneLabel = 'Pronto', children, icon, className = '', ...rest }: BtnBase & {
  run: () => Promise<unknown>; onDone?: () => void; doneLabel?: string;
}) {
  const toast = useUI((s) => s.toast);
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const el = useRef<HTMLButtonElement>(null);
  const [w, setW] = useState<number>();
  const click = async () => {
    if (state !== 'idle') return;
    setW(el.current?.offsetWidth);
    setState('busy');
    const t = Date.now();
    try {
      if ((await run()) === false) { setState('idle'); setW(undefined); return; }
      await new Promise((r) => setTimeout(r, Math.max(0, 650 - (Date.now() - t)))); // dá tempo de ver a barra
      setState('done');
      setTimeout(() => { setState('idle'); setW(undefined); onDone?.(); }, 1300);
    } catch (err) {
      setState('idle'); setW(undefined);
      toast(errorMessage(err, 'Não deu certo.'), 'error');
    }
  };
  return (
    <Btn ref={el} {...rest} className={`prog-btn is-${state} ${className}`} style={{ minWidth: w }} aria-busy={state === 'busy'}
      onClick={click} icon={<>{state === 'done' ? <Check size={16} className="prog-check" /> : icon}<span className="prog-fill" aria-hidden /></>}>
      {children && (state === 'done' ? doneLabel : children)}
    </Btn>
  );
}

/** Copia as instruções para uma IA criar ou editar o arquivo da campanha. */
export const AiGuideBtn = () => (
  <ProgressBtn icon={<Bot size={16} />} doneLabel="Guia copiado" title="Copia as instruções e um modelo de arquivo. Cole na conversa com a IA antes de pedir a campanha."
    run={() => navigator.clipboard.writeText(aiGuideText())}>Copiar guia para IA</ProgressBtn>
);

/** Estrela que se enche de baixo para cima e solta faíscas ao ser marcada. */
export function FavStar({ on, size = 16 }: { on: boolean; size?: number }) {
  const prev = useRef(on);
  const [burst, setBurst] = useState(0);
  useEffect(() => {
    if (on && !prev.current) setBurst((b) => b + 1);
    prev.current = on;
  }, [on]);
  return (
    <span key={burst} className={`fav-star ${on ? 'is-on' : ''} ${burst ? 'burst' : ''}`} aria-hidden>
      <Star size={size} />
      <Star size={size} fill="currentColor" className="fav-fill" />
    </span>
  );
}

/** Indicador que desliza até o item ativo (abas, seletores, menu lateral). */
export function useSlide<T extends HTMLElement>(selector: string) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const box = ref.current; if (!box) return;
    const place = () => {
      const a = box.querySelector<HTMLElement>(selector);
      if (!a) { box.classList.contains('slide-on') && box.classList.remove('slide-on'); return; }
      box.style.setProperty('--sx', `${a.offsetLeft}px`);
      box.style.setProperty('--sy', `${a.offsetTop}px`);
      box.style.setProperty('--sw', `${a.offsetWidth}px`);
      box.style.setProperty('--sh', `${a.offsetHeight}px`);
      if (!box.classList.contains('slide-on')) box.classList.add('slide-on');
    };
    place();
    // a primeira posição aparece já no lugar; só depois o indicador passa a deslizar
    const ready = window.setTimeout(() => box.classList.add('slide-ready'), 60);
    const ro = new ResizeObserver(place); ro.observe(box);
    const mo = new MutationObserver(place);
    for (const c of box.children) mo.observe(c, { attributes: true, attributeFilter: ['aria-pressed', 'class'] });
    mo.observe(box, { childList: true });
    return () => { clearTimeout(ready); ro.disconnect(); mo.disconnect(); };
  }, [selector]);
  return ref;
}

export function Segmented({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  const ref = useSlide<HTMLDivElement>('[aria-pressed="true"]');
  return <div ref={ref} className={`segmented ${className}`} role="group" aria-label={label}>{children}</div>;
}

/** Controle deslizante com balão: mostra o valor e balança para o lado do arrasto. */
export function Slider({ label, min, max, step, value, text, onChange }: { label: string; min: number; max: number; step: number; value: number; text: string; onChange: (v: number) => void }) {
  const box = useRef<HTMLDivElement>(null); const last = useRef(value); const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  const slide = (v: number) => {
    const push = ((v - last.current) / (max - min || 1)) * 900; last.current = v;
    box.current?.style.setProperty('--tilt', `${Math.max(-24, Math.min(24, -push))}deg`);
    clearTimeout(timer.current); timer.current = window.setTimeout(() => box.current?.style.setProperty('--tilt', '0deg'), 90);
    onChange(v);
  };
  return (
    <div ref={box} className="slider" style={{ '--at': pct / 100 } as React.CSSProperties}>
      <output className="slider-bubble" aria-hidden>{text}</output>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label} aria-valuetext={text} onChange={(e) => slide(Number(e.target.value))} />
    </div>
  );
}

/** Carregando: linhas de caderno sendo escritas. O conteúdo depois entra com `.reveal`. */
export function Loading({ label }: { label: string }) {
  return (
    <div className="loading" role="status" aria-live="polite">
      <span className="loading-lines" aria-hidden><i /><i /><i /></span>
      <span className="muted small">{label}</span>
    </div>
  );
}
