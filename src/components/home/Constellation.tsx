import { useEffect, useRef } from 'react';
import { KINDS } from '../../lib/kinds';
import { drawOrder, seed, type Sky } from '../../lib/stars';
import { useLook } from '../../lib/theme';

const TAU = Math.PI * 2;
const INTRO = 2400; // ms até o desenho ficar completo
const ease = (t: number) => 1 - (1 - t) ** 3;
const clamp = (v: number) => Math.min(1, Math.max(0, v));

interface Paint { text: string; line: string; bg: string; dark: boolean; serif: string; colors: string[] }
function readPaint(sky: Sky, dark: boolean): Paint {
  const css = getComputedStyle(document.documentElement);
  const v = (n: string) => css.getPropertyValue(n).trim();
  return { text: v('--text'), line: v('--accent'), bg: v('--bg'), dark, serif: v('--serif'), colors: sky.stars.map((s) => KINDS[s.kind]?.color ?? '#a8a296') };
}

interface Frame { w: number; h: number; area: [number, number, number, number]; progress: number; time: number; mx: number; my: number; hot: number; labels: number; dust: number; size: number }
interface Placed { x: number; y: number; r: number }

/** Desenha um quadro e devolve onde cada ponto ficou (para saber sobre qual o mouse está). */
function draw(g: CanvasRenderingContext2D, sky: Sky, order: number[], p: Paint, f: Frame): Placed[] {
  g.clearRect(0, 0, f.w, f.h);
  const [ax, ay, aw, ah] = f.area;
  // poeira ao fundo: dá profundidade, quase não se move
  g.fillStyle = p.text;
  for (let i = 0; i < f.dust; i++) {
    const a = seed(`px${i}`); const b = seed(`py${i}`); const c = seed(`pz${i}`);
    g.globalAlpha = (p.dark ? 0.1 + c * 0.34 : 0.05 + c * 0.1) * f.progress * (0.75 + 0.25 * Math.sin(f.time / 1700 + i));
    g.beginPath(); g.arc(a * f.w + f.mx * (3 + c * 5), b * f.h + f.my * (3 + c * 5), 0.5 + c * 0.7, 0, TAU); g.fill();
  }
  const at = sky.stars.map((s, i): Placed => {
    const depth = 8 + seed(`${s.id}z`) * 16;
    const phase = seed(s.id) * TAU;
    return {
      x: ax + s.x * aw + f.mx * depth + Math.sin(f.time / 3100 + phase) * 2.6,
      y: ay + s.y * ah + f.my * depth + Math.cos(f.time / 3700 + phase * 1.7) * 2.6,
      r: (2 + s.weight * 3.6) * f.size * ease(clamp((f.progress - order[i] * 0.7) / 0.16)),
    };
  });
  const near = new Set<number>();
  g.lineCap = 'round';
  for (const [a, b] of sky.links) {
    const [from, to] = order[a] <= order[b] ? [a, b] : [b, a];
    const grow = ease(clamp((f.progress - order[from] * 0.7 - 0.05) / 0.24));
    if (!grow) continue;
    const hot = f.hot === a || f.hot === b;
    if (hot) { near.add(a); near.add(b); }
    g.globalAlpha = hot ? 0.95 : f.hot >= 0 ? 0.16 : p.dark ? 0.36 : 0.42;
    g.strokeStyle = hot ? p.colors[f.hot] : p.line; g.lineWidth = (hot ? 1.8 : 1) * Math.max(0.8, f.size);
    g.beginPath(); g.moveTo(at[from].x, at[from].y);
    g.lineTo(at[from].x + (at[to].x - at[from].x) * grow, at[from].y + (at[to].y - at[from].y) * grow); g.stroke();
  }
  at.forEach((q, i) => {
    if (q.r <= 0.05) return;
    const dim = f.hot >= 0 && i !== f.hot && !near.has(i) ? 0.35 : 1;
    const twinkle = 0.86 + 0.14 * Math.sin(f.time / 900 + seed(sky.stars[i].id) * 40);
    const r = i === f.hot ? q.r * 1.5 : q.r;
    if (p.dark) {
      const halo = r * 5.5; const glow = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, halo);
      glow.addColorStop(0, p.colors[i]); glow.addColorStop(1, 'transparent');
      g.globalAlpha = 0.34 * dim * twinkle; g.fillStyle = glow;
      g.beginPath(); g.arc(q.x, q.y, halo, 0, TAU); g.fill();
      g.globalAlpha = dim; g.fillStyle = p.colors[i];
      g.beginPath(); g.arc(q.x, q.y, r, 0, TAU); g.fill();
      g.globalAlpha = 0.75 * dim * twinkle; g.fillStyle = '#fff';
      g.beginPath(); g.arc(q.x, q.y, r * 0.45, 0, TAU); g.fill();
    } else { // no papel: ponto de tinta com um anel, como carta celeste desenhada à mão
      g.globalAlpha = 1; g.fillStyle = p.bg; g.beginPath(); g.arc(q.x, q.y, r + 2.5, 0, TAU); g.fill();
      g.globalAlpha = dim; g.fillStyle = p.colors[i]; g.beginPath(); g.arc(q.x, q.y, r, 0, TAU); g.fill();
      g.strokeStyle = p.text; g.lineWidth = 1; g.globalAlpha = 0.55 * dim; g.stroke();
    }
  });
  // nomes: o ponto sob o mouse e os mais ligados, sem um cobrir o outro
  if (f.labels || f.hot >= 0) {
    type Box = [number, number, number, number];
    const boxes: Box[] = [];
    const hit = (b: Box, c: Box) => b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1];
    const max = sky.stars.length > 24 ? 22 : 34;
    const list = f.hot >= 0 ? [f.hot] : sky.stars.map((_, i) => i).slice(0, f.labels);
    g.textBaseline = 'middle';
    for (const i of list) {
      const show = i === f.hot ? 1 : clamp((f.progress - 0.8) / 0.2);
      if (!show) continue;
      const hot = i === f.hot;
      g.font = `${hot ? 600 : 500} ${hot ? 16 : 13}px ${p.serif}`;
      const raw = sky.stars[i].name || 'Sem nome'; const name = !hot && raw.length > max ? `${raw.slice(0, max - 1).trimEnd()}…` : raw.length > 60 ? `${raw.slice(0, 59)}…` : raw;
      const w = g.measureText(name).width; const q = at[i];
      const right = q.x + q.r + 9; const left = q.x - q.r - 9 - w; const gap = q.r + 14;
      const spots: [number, number][] = [[right, q.y], [left, q.y], [q.x - w / 2, q.y + gap], [q.x - w / 2, q.y - gap]];
      const boxAt = ([bx, by]: [number, number]): Box => [bx - 4, by - 10, bx + w + 4, by + 10];
      const inside = (b: Box) => b[0] >= Math.min(ax, q.x) - 30 && b[2] <= f.w - 8;
      // cabe sem cobrir outro nome nem outro ponto? se não couber em lado nenhum, fica sem nome (o mouse mostra)
      const free = (s: [number, number]) => { const b = boxAt(s); return inside(b) && !boxes.some((c) => hit(b, c)) && !at.some((o, j) => j !== i && o.x > b[0] - o.r && o.x < b[2] + o.r && o.y > b[1] - o.r && o.y < b[3] + o.r); };
      const spot = hot ? (right + w > f.w - 8 ? spots[1] : spots[0]) : spots.find(free);
      if (!spot) continue;
      const [x, y] = spot; boxes.push(boxAt(spot));
      g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = p.bg; g.globalAlpha = 0.85 * show; g.strokeText(name, x, y);
      g.fillStyle = p.text; g.globalAlpha = (hot ? 1 : 0.74) * show; g.fillText(name, x, y);
    }
  }
  g.globalAlpha = 1;
  return at;
}

function fit(c: HTMLCanvasElement): [number, number] {
  const w = c.clientWidth; const h = c.clientHeight; const k = Math.min(2, devicePixelRatio || 1);
  if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) { c.width = Math.round(w * k); c.height = Math.round(h * k); }
  c.getContext('2d')!.setTransform(k, 0, 0, k, 0, 0);
  return [w, h];
}

/** Desenho parado, para a capa de quem não tem mapa. */
export function SkyCover({ sky }: { sky: Sky }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useLook((s) => s.theme);
  useEffect(() => {
    const c = ref.current!; const paint = readPaint(sky, theme === 'dark'); const order = drawOrder(sky);
    const go = () => {
      const [w, h] = fit(c); if (!w || !h) return;
      draw(c.getContext('2d')!, sky, order, paint, { w, h, area: [w * 0.14, h * 0.18, w * 0.72, h * 0.64], progress: 1, time: 0, mx: 0, my: 0, hot: -1, labels: 0, dust: 26, size: sky.stars.length < 7 ? 1.5 : sky.stars.length < 20 ? 0.95 : 0.7 });
    };
    const ro = new ResizeObserver(go); ro.observe(c);
    return () => ro.disconnect();
  }, [sky, theme]);
  return <canvas ref={ref} className="sky-cover" aria-hidden />;
}

/** A constelação viva do destaque. Tudo o que ela mostra também existe na biblioteca: para leitor de tela é enfeite. */
export function Constellation({ id, sky, onPick }: { id: string; sky: Sky; onPick: (i: number, at: { x: number; y: number }) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useLook((s) => s.theme); const motion = useLook((s) => s.motion);
  const pick = useRef(onPick); pick.current = onPick;
  /** sobrevive a uma mudança nos dados ou no tema: a entrada é uma só por campanha, e o movimento segue de onde estava */
  const life = useRef({ id: '', progress: 0, time: 0, mx: 0, my: 0 });
  useEffect(() => {
    const c = ref.current!; const box = c.parentElement!; const g = c.getContext('2d')!;
    const paint = readPaint(sky, theme === 'dark'); const order = drawOrder(sky);
    const alive = motion === 'full';
    if (life.current.id !== id) life.current = { id, progress: 0, time: 0, mx: 0, my: 0 };
    const now0 = life.current; if (!alive) Object.assign(now0, { progress: 1, mx: 0, my: 0 });
    let { progress, time, mx, my } = now0; let last = 0; let raf = 0; let hot = -1;
    let tx = mx; let ty = my; let px = -1; let py = -1;
    let visible = true; let size: [number, number] = [0, 0]; let at: Placed[] = [];
    const paintNow = () => {
      const [w, h] = size; if (!w || !h) return;
      const wide = w > 900;
      const area: Frame['area'] = wide ? [w * 0.5, h * 0.15, w * 0.4, h * 0.66] : [w * 0.12, h * 0.12, w * 0.76, h * 0.7];
      at = draw(g, sky, order, paint, { w, h, area, progress, time, mx, my, hot, labels: wide ? 6 : 0, dust: Math.round(Math.min(170, (w * h) / 6500)), size: sky.stars.length < 7 ? 1.7 : 1.15 });
    };
    // com a janela sem foco ou a aba escondida, para tudo: não gasta placa de vídeo de graça
    const running = () => alive && visible && !document.hidden && (document.hasFocus() || progress < 1);
    const tick = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(60, now - last) : 16;
      if (last && dt < 15) { raf = requestAnimationFrame(tick); return; } // tela de 144 Hz não precisa de 144 quadros disto
      last = now; time += dt;
      if (progress < 1) { progress = Math.min(1, progress + dt / INTRO); }
      const k = 1 - Math.exp(-dt / 220); mx += (tx - mx) * k; my += (ty - my) * k;
      Object.assign(now0, { progress, time, mx, my });
      paintNow(); find();
      if (running()) raf = requestAnimationFrame(tick); else last = 0;
    };
    const wake = () => { if (!raf && running()) { last = 0; raf = requestAnimationFrame(tick); } };
    const find = () => {
      let best = -1; let d = 22;
      if (px >= 0) at.forEach((q, i) => { const e = Math.hypot(q.x - px, q.y - py); if (e < d) { d = e; best = i; } });
      if (best === hot) return;
      hot = best; box.style.cursor = hot >= 0 ? 'pointer' : '';
      if (!raf) paintNow();
    };
    const overButton = (e: Event) => !!(e.target as Element).closest?.('a, button');
    const move = (e: PointerEvent) => {
      const r = c.getBoundingClientRect(); const x = e.clientX - r.left; const y = e.clientY - r.top;
      if (alive) { tx = 0.5 - x / r.width; ty = 0.5 - y / r.height; }
      if (overButton(e) || e.pointerType === 'touch') { px = -1; } else { px = x; py = y; }
      find(); wake();
    };
    const leave = () => { tx = 0; ty = 0; px = -1; find(); };
    const click = (e: MouseEvent) => {
      if (overButton(e) || !!getSelection()?.toString()) return;
      const r = c.getBoundingClientRect(); px = e.clientX - r.left; py = e.clientY - r.top; find();
      if (hot >= 0) pick.current(hot, { x: e.clientX, y: e.clientY });
    };
    const ro = new ResizeObserver(() => { size = fit(c); paintNow(); }); ro.observe(c);
    const io = new IntersectionObserver(([x]) => { visible = x.isIntersecting; wake(); }); io.observe(c);
    box.addEventListener('pointermove', move); box.addEventListener('pointerleave', leave); box.addEventListener('click', click);
    window.addEventListener('focus', wake); document.addEventListener('visibilitychange', wake);
    void document.fonts?.ready.then(() => { if (!raf) paintNow(); });
    size = fit(c); paintNow(); wake();
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); box.style.cursor = '';
      box.removeEventListener('pointermove', move); box.removeEventListener('pointerleave', leave); box.removeEventListener('click', click);
      window.removeEventListener('focus', wake); document.removeEventListener('visibilitychange', wake);
    };
  }, [id, sky, theme, motion]);
  return <canvas ref={ref} className="constellation" aria-hidden />;
}
