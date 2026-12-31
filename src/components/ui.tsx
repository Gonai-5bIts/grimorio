import {
  forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode,
} from 'react';
import { Bold, Heading, ImagePlus, Italic, Link2, List, Quote, Trash2, X } from 'lucide-react';
import type { Entity, EntityKind } from '../db/types';
import { KINDS } from '../lib/kinds';
import { debounced } from '../lib/save';
import { isTouch } from '../lib/device';
import { shrinkImage } from '../lib/image';
import { useUI } from '../lib/store';
import { pendingLink } from '../lib/links';

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'danger' | 'subtle';
  size?: 'sm' | 'md';
  icon?: ReactNode;
};

export const Btn = forwardRef<HTMLButtonElement, BtnProps>(function Btn(
  { variant = 'subtle', size = 'md', icon, children, className = '', type = 'button', onPointerMove, onPointerLeave, ...rest }, ref,
) {
  // botão ímã: os principais acompanham um pouco o cursor
  const magnet = variant === 'primary' && size === 'md';
  return (
    <button ref={ref} type={type} className={`btn btn-${variant} btn-${size} ${children ? '' : 'btn-icon'} ${magnet ? 'btn-magnet' : ''} ${className}`} {...rest}
      onPointerMove={(e) => {
        onPointerMove?.(e);
        if (!magnet || e.pointerType !== 'mouse') return;
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--mx', `${((e.clientX - r.left) / r.width - 0.5) * 10}px`);
        e.currentTarget.style.setProperty('--my', `${((e.clientY - r.top) / r.height - 0.5) * 8}px`);
      }}
      onPointerLeave={(e) => {
        onPointerLeave?.(e);
        if (magnet) { e.currentTarget.style.removeProperty('--mx'); e.currentTarget.style.removeProperty('--my'); }
      }}>
      {icon}
      {children && <span>{children}</span>}
    </button>
  );
});

export function KindIcon({ kind, size = 16 }: { kind: EntityKind; size?: number }) {
  const I = KINDS[kind].icon;
  return <I size={size} strokeWidth={1.8} aria-hidden />;
}

export function KindChip({ kind, text }: { kind: EntityKind; text?: string }) {
  return (
    <span className="chip" style={{ '--k': KINDS[kind].color } as React.CSSProperties}>
      <KindIcon kind={kind} size={12} />
      {text ?? KINDS[kind].label}
    </span>
  );
}

export function Avatar({ e, size = 40 }: { e: Pick<Entity, 'kind' | 'image' | 'name'>; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, '--k': KINDS[e.kind].color } as React.CSSProperties}>
      {e.image ? <img src={e.image} alt="" loading="lazy" /> : <KindIcon kind={e.kind} size={Math.round(size * 0.45)} />}
    </span>
  );
}

// Altura automática em lote: medir campo por campo refaz o desenho da página inteira a cada um (300 itens = segundos).
const toFit = new Set<HTMLElement>();
const fit = (el: HTMLElement) => { if (!toFit.size) queueMicrotask(fitAll); toFit.add(el); };
function fitAll() {
  const els = [...toFit].filter((el) => el.isConnected); toFit.clear();
  const held = els.map((el) => el.parentElement!.offsetHeight);
  // a moldura segura a altura enquanto se mede: a página não encolhe, a rolagem não pula e a barra de rolagem não some
  els.forEach((el, i) => { el.parentElement!.style.minHeight = `${held[i]}px`; el.style.height = 'auto'; });
  const tall = els.map((el) => el.scrollHeight);
  els.forEach((el, i) => { el.style.height = `${Math.min(tall[i] + 2, 640)}px`; el.parentElement!.style.minHeight = ''; });
}
// mudou de largura (girou o aparelho, apareceu a barra de rolagem): as linhas quebram em outro lugar
const widths = new WeakMap<Element, number>();
let sizes: ResizeObserver | undefined; // um só para todos: assim as mudanças chegam juntas
const watchWidth = () => (sizes ??= new ResizeObserver((all) => {
  for (const { target } of all) { const el = target as HTMLElement; const w = el.offsetWidth; if (w && w !== widths.get(el)) { widths.set(el, w); fit(el); } }
}));

/** Campo de texto com salvamento automático (debounce + ao sair do campo).
 *  Com `suggest`, o botão "Citar ficha" (ou digitar "[[") abre a lista de elementos para criar um link.
 *  Com `format`, aparecem também os botões de título, lista, negrito, itálico e citação.
 *  Com `wrap`, é um campo de uma linha que cresce para mostrar o texto todo; Enter termina a edição.
 *  Com `fallback`, sair do campo vazio põe esse texto (nome obrigatório). */
export function AutoText({
  value, onCommit, saveKey, multiline, wrap, label, placeholder, className = '', rows = 3, autoFocus, inputClass = '', suggest, format, ariaLabel, list, fallback, type,
}: {
  value: string; onCommit: (v: string) => void; saveKey: string; multiline?: boolean; wrap?: boolean; label?: string;
  placeholder?: string; className?: string; rows?: number; autoFocus?: boolean; inputClass?: string;
  suggest?: (q: string) => string[]; format?: boolean; ariaLabel?: string; list?: string; fallback?: string; type?: 'date';
}) {
  const [v, setV] = useState(value);
  const focused = useRef(false);
  const latest = useRef(value);
  const id = useId();
  const restored = useUI((s) => s.restored);
  const own = useRef<{ text: string; sent: boolean } | null>(null); // digitado aqui e ainda não confirmado pelo banco
  useEffect(() => {
    latest.current = value;
    const o = own.current;
    if (o && o.text !== value && (!o.sent || useUI.getState().saveState === 'error')) return; // ainda vai gravar, ou a gravação falhou: o texto fica na tela
    own.current = null;
    if (!focused.current) setV(value);
  }, [value, restored]);
  const [sug, setSug] = useState<{ start: number; end: number; items: string[]; active: number } | null>(null);
  const selAfter = useRef<[number, number] | null>(null);
  const byButton = useRef(0); // quantos caracteres o botão pôs ("[[" e às vezes um espaço): se a pessoa desistir, eles saem
  const el = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const commitLater = (nv: string) => {
    own.current = { text: nv, sent: false };
    debounced(saveKey, () => {
      if (nv === latest.current) { own.current = null; return; }
      own.current = { text: nv, sent: true }; onCommit(nv);
    });
  };
  const look = (text: string, caret: number) => {
    const p = suggest ? pendingLink(text, caret) : null;
    const items = p ? suggest!(p.query).slice(0, 6) : [];
    setSug(p && items.length ? { start: p.start, end: caret, items, active: 0 } : null);
  };
  const put = (nv: string, a: number, b = a) => { selAfter.current = [a, b]; setV(nv); commitLater(nv); el.current?.focus(); };
  /** Abre a lista de fichas no lugar do cursor. */
  const cite = () => {
    const t = el.current; if (!t || !suggest) return;
    if (sug) { drop(); return; }
    const items = suggest('').slice(0, 6);
    if (!items.length) { useUI.getState().toast('Ainda não há ficha para citar. Crie uma na Biblioteca.', 'info'); return; }
    const at = focused.current ? t.selectionEnd ?? v.length : v.length; // sem cursor no campo, vai para o fim do texto
    const gap = at && !/\s|\(/.test(v[at - 1]) ? ' ' : '';
    const start = at + gap.length + 2;
    byButton.current = gap.length + 2;
    put(`${v.slice(0, at)}${gap}[[${v.slice(at)}`, start);
    setSug({ start, end: start, items, active: 0 });
  };
  /** Fecha a lista. Se o botão a abriu e nada foi digitado, tira os colchetes. */
  const drop = () => {
    if (sug && byButton.current && sug.end === sug.start && v.slice(sug.start - 2, sug.start) === '[[') {
      const at = sug.start - byButton.current;
      const nv = v.slice(0, at) + v.slice(sug.start);
      if (focused.current) selAfter.current = [at, at];
      setV(nv); commitLater(nv);
    }
    byButton.current = 0; setSug(null);
  };
  /** Negrito e itálico abraçam o trecho; título, lista e citação valem para as linhas escolhidas. Clicar de novo tira. */
  const around = (m: string) => {
    const t = el.current; if (!t) return;
    const [a, b] = [t.selectionStart ?? 0, t.selectionEnd ?? 0]; const s = v.slice(a, b); const n = m.length;
    if (s && v.slice(a - n, a) === m && v.slice(b, b + n) === m) { put(v.slice(0, a - n) + s + v.slice(b + n), a - n, b - n); return; }
    const x = s || 'texto';
    put(v.slice(0, a) + m + x + m + v.slice(b), a + n, a + n + x.length);
  };
  const prefix = (m: string) => {
    const t = el.current; if (!t) return;
    const a = v.lastIndexOf('\n', (t.selectionStart ?? 0) - 1) + 1; const e0 = v.indexOf('\n', t.selectionEnd ?? 0); const b = e0 < 0 ? v.length : e0;
    const lines = v.slice(a, b).split('\n'); const on = lines.every((l) => l.startsWith(m));
    const nl = lines.map((l) => (on ? l.slice(m.length) : m + l.replace(/^(#{1,3} |- |> )/, ''))).join('\n');
    put(v.slice(0, a) + nl + v.slice(b), a + nl.length);
  };
  const change = (raw: string, at: number) => {
    const line = (t: string) => (wrap ? t.replace(/\s*\n\s*/g, ' ') : t); // colado com quebras: vira uma linha só
    const nv = line(raw); const caret = nv === raw ? at : line(raw.slice(0, at)).length;
    if (nv !== raw) selAfter.current = [caret, caret];
    setV(nv); commitLater(nv); look(nv, caret);
  };
  const pick = (name: string) => {
    if (!sug) return;
    const rest = v.slice(sug.end);
    const tail = rest.startsWith(']]') ? '' : ']]';
    const nv = v.slice(0, sug.start) + name + tail + rest;
    byButton.current = 0; setSug(null); put(nv, sug.start + name.length + 2);
  };
  useEffect(() => {
    if (!selAfter.current || !el.current) return;
    el.current.setSelectionRange(...selAfter.current); selAfter.current = null;
  }, [v]);
  const listId = `${id}-links`;
  const listing = !!sug;
  useEffect(() => { if (listing) document.getElementById(listId)?.scrollIntoView({ block: 'nearest' }); }, [listing, listId]); // perto do fim da tela a lista ficaria cortada
  const common = {
    id, value: v, placeholder, autoFocus, className: `input ${wrap ? 'wrap-input' : ''} ${inputClass}`, 'aria-label': ariaLabel,
    onFocus: (ev: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      focused.current = true;
      if (autoFocus) ev.target.select(); // nome provisório: digitar já substitui
    },
    onBlur: () => {
      focused.current = false; drop();
      const t = own.current ? v : latest.current; // nada daqui esperando: mostra o que está gravado, que outra aba pode ter mudado
      if (fallback && !t.trim()) { setV(fallback); commitLater(fallback); } else if (!own.current) setV(t);
    },
    onChange: (ev: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (wrap && (ev.nativeEvent as InputEvent).inputType === 'insertLineBreak') { el.current?.blur(); return; } // teclado do celular: o Enter chega como texto
      change(ev.target.value, ev.target.selectionStart ?? ev.target.value.length);
    },
    onKeyDown: (ev: React.KeyboardEvent) => {
      if (wrap && !sug && ev.key === 'Enter' && !ev.nativeEvent.isComposing) { ev.preventDefault(); if (isTouch()) el.current?.blur(); return; } // no celular fecha o teclado; no computador o foco fica, para o Tab seguir daqui
      if (!sug) return;
      const n = sug.items.length;
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault(); setSug({ ...sug, active: (sug.active + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n });
      } else if (ev.key === 'Enter' || ev.key === 'Tab') { ev.preventDefault(); pick(sug.items[sug.active]); }
      else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); drop(); }
    },
    ...(suggest ? { 'aria-autocomplete': 'list' as const, 'aria-controls': sug ? listId : undefined, 'aria-activedescendant': sug ? `${listId}-${sug.active}` : undefined } : {}),
  };
  const ta = el; const area = multiline || wrap;
  useEffect(() => { // altura automática
    const el = ta.current; if (!el || type) return;
    if (!area) { if (el.offsetWidth) fit(el); return; } // numa aba escondida mediria zero, e o campo de uma linha ficaria espremido
    fit(el);
    const ro = watchWidth(); ro.observe(el); // avisa também ao começar: a largura inicial entra por aí, sem medir campo por campo
    return () => ro.unobserve(el);
  }, [v, area, type]);
  return (
    <div className={`field ${className}`}>
      {suggest && area ? (
        <div className={`text-tools ${wrap ? 'wrap-tools' : ''}`}>
          {label && <label htmlFor={id}>{label}</label>}
          {format && (
            <div className="row format-tools" role="group" aria-label="Formatar o texto">
              {([[Heading, 'Título', 'Transforma a linha em título', () => prefix('# ')], [List, 'Lista', 'Transforma as linhas em lista', () => prefix('- ')], [Bold, 'Negrito', 'Destaca o trecho selecionado', () => around('**')], [Italic, 'Itálico', 'Inclina o trecho selecionado', () => around('*')], [Quote, 'Citação', 'Põe a linha em destaque, como uma fala ou um bilhete', () => prefix('> ')]] as const).map(([I, name, tip, run]) => (
                <button key={name} type="button" className="tool-btn" aria-label={name} title={`${name}: ${tip}`} onMouseDown={(ev) => ev.preventDefault()} onClick={run}><I size={14} /> {name}</button>
              ))}
            </div>
          )}
          <button type="button" className="tool-btn cite-btn" aria-expanded={!!sug} title="Põe no texto o nome de um personagem, local ou outra ficha. Quem ler pode clicar nele para abrir. Atalho: digite [["
            onMouseDown={(ev) => ev.preventDefault()} onClick={cite}><Link2 size={15} /> Citar ficha</button>
        </div>
      ) : label && <label htmlFor={id}>{label}</label>}
      <div className="autotext-wrap">
        {area ? <textarea ref={el} rows={wrap ? 1 : rows} enterKeyHint={wrap ? 'done' : undefined} {...common} /> : <input ref={el} type={type} list={list} {...common} />}
        {sug && (
          <ul className="link-suggest" id={listId} role="listbox" aria-label="Fichas para citar" onAnimationEnd={(ev) => ev.currentTarget.scrollIntoView({ block: 'nearest' })}>
            <li className="suggest-tip" role="presentation" onMouseDown={(ev) => ev.preventDefault()}>Escolha, ou digite o nome para procurar</li>
            {sug.items.map((n, i) => (
              <li key={n} id={`${listId}-${i}`} role="option" aria-selected={i === sug.active}
                onMouseDown={(ev) => { ev.preventDefault(); pick(n); }}>{n}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function SelectField({
  label, value, onChange, options, className = '',
}: { label?: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; className?: string }) {
  const id = useId();
  return (
    <div className={`field ${className}`}>
      {label && <label htmlFor={id}>{label}</label>}
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

export function TagInput({ tags, onChange, onRemove, suggestions }: { tags: string[]; onChange: (t: string[]) => void; onRemove: (t: string) => void; suggestions: string[] }) {
  const [draft, setDraft] = useState('');
  const listId = useId();
  const add = (raw: string) => {
    const t = raw.trim().replace(/^#/, '');
    if (t && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) onChange([...tags, t]);
    setDraft('');
  };
  return (
    <div className="tag-input">
      {tags.map((t) => (
        <span key={t} className="tag">
          #{t}
          <button type="button" aria-label={`Remover etiqueta ${t}`} onClick={() => onRemove(t)}><X size={12} /></button>
        </span>
      ))}
      <input
        className="tag-draft" value={draft} list={listId} placeholder={tags.length ? '' : 'Adicionar etiqueta…'}
        onChange={(e) => (e.target.value.endsWith(',') ? add(e.target.value.slice(0, -1)) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); add(draft); }
          if (e.key === 'Backspace' && !draft && tags.length) onRemove(tags[tags.length - 1]);
        }}
        onBlur={() => draft && add(draft)}
      />
      <datalist id={listId}>{suggestions.filter((s) => !tags.includes(s)).map((s) => <option key={s} value={s} />)}</datalist>
    </div>
  );
}

/** Foto do elemento, reduzida para no máx. 640 px: mantém o banco leve. */
export function ImagePicker({ e, onChange, onError }: { e: Entity; onChange: (v: string) => void; onError: (m: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="image-picker">
      <button type="button" className="image-slot" onClick={() => input.current?.click()} aria-label="Escolher imagem" title="Escolher imagem">
        {e.image ? <img src={e.image} alt="" /> : <><KindIcon kind={e.kind} size={28} /><ImagePlus size={14} className="image-plus" /></>}
      </button>
      {e.image && <Btn size="sm" variant="ghost" icon={<Trash2 size={14} />} aria-label="Remover imagem" title="Remover imagem" onClick={() => onChange('')} />}
      <input
        ref={input} type="file" accept="image/*" hidden
        onChange={async (ev) => {
          const f = ev.target.files?.[0]; ev.target.value = '';
          if (!f) return;
          try { onChange((await shrinkImage(f, 640)).data); } catch (err) { onError(err instanceof Error ? err.message : 'Falha ao ler imagem.'); }
        }}
      />
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <p className="empty-title">{title}</p>
      {children}
    </div>
  );
}

export const fmtDate = (t: number) =>
  new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });

export function relTime(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  if (s < 86400 * 7) return `há ${Math.floor(s / 86400)} d`;
  return fmtDate(t);
}
