import {
  forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode,
} from 'react';
import { X, ImagePlus, Trash2 } from 'lucide-react';
import type { Entity, EntityKind } from '../db/types';
import { KINDS } from '../lib/kinds';
import { debounced } from '../lib/save';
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

/** Campo de texto com salvamento automático (debounce + ao sair do campo).
 *  Com `suggest`, digitar "[[" abre a lista de elementos para criar um link. */
export function AutoText({
  value, onCommit, saveKey, multiline, label, placeholder, className = '', rows = 3, autoFocus, inputClass = '', suggest, ariaLabel, list,
}: {
  value: string; onCommit: (v: string) => void; saveKey: string; multiline?: boolean; label?: string;
  placeholder?: string; className?: string; rows?: number; autoFocus?: boolean; inputClass?: string;
  suggest?: (q: string) => string[]; ariaLabel?: string; list?: string;
}) {
  const [v, setV] = useState(value);
  const focused = useRef(false);
  const latest = useRef(value);
  const id = useId();
  useEffect(() => { if (!focused.current) setV(value); latest.current = value; }, [value]);
  const [sug, setSug] = useState<{ start: number; end: number; items: string[]; active: number } | null>(null);
  const caretAfter = useRef<number | null>(null);
  const el = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const commitLater = (nv: string) => debounced(saveKey, () => { if (nv !== latest.current) onCommit(nv); });
  const look = (text: string, caret: number) => {
    const p = suggest ? pendingLink(text, caret) : null;
    const items = p ? suggest!(p.query).slice(0, 6) : [];
    setSug(p && items.length ? { start: p.start, end: caret, items, active: 0 } : null);
  };
  const change = (nv: string, caret: number) => { setV(nv); commitLater(nv); look(nv, caret); };
  const pick = (name: string) => {
    if (!sug) return;
    const rest = v.slice(sug.end);
    const tail = rest.startsWith(']]') ? '' : ']]';
    const nv = v.slice(0, sug.start) + name + tail + rest;
    caretAfter.current = sug.start + name.length + 2;
    setSug(null); setV(nv); commitLater(nv);
  };
  useEffect(() => {
    if (caretAfter.current == null || !el.current) return;
    el.current.setSelectionRange(caretAfter.current, caretAfter.current); caretAfter.current = null;
  }, [v]);
  const listId = `${id}-links`;
  const common = {
    id, value: v, placeholder, autoFocus, className: `input ${inputClass}`, 'aria-label': ariaLabel,
    onFocus: (ev: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      focused.current = true;
      if (autoFocus) ev.target.select(); // nome provisório: digitar já substitui
    },
    onBlur: () => { focused.current = false; setSug(null); },
    onChange: (ev: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => change(ev.target.value, ev.target.selectionStart ?? ev.target.value.length),
    onKeyDown: (ev: React.KeyboardEvent) => {
      if (!sug) return;
      const n = sug.items.length;
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault(); setSug({ ...sug, active: (sug.active + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n });
      } else if (ev.key === 'Enter' || ev.key === 'Tab') { ev.preventDefault(); pick(sug.items[sug.active]); }
      else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); setSug(null); }
    },
    ...(suggest ? { 'aria-autocomplete': 'list' as const, 'aria-controls': sug ? listId : undefined, 'aria-activedescendant': sug ? `${listId}-${sug.active}` : undefined } : {}),
  };
  const ta = el;
  useEffect(() => { // altura automática
    const el = ta.current; if (!el) return;
    el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight + 2, 640)}px`;
  }, [v, multiline]);
  return (
    <div className={`field ${className}`}>
      {label && <label htmlFor={id}>{label}</label>}
      <div className="autotext-wrap">
        {multiline ? <textarea ref={el} rows={rows} {...common} /> : <input ref={el} list={list} {...common} />}
        {sug && (
          <ul className="link-suggest" id={listId} role="listbox" aria-label="Elementos para citar">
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

export function TagInput({ tags, onChange, suggestions }: { tags: string[]; onChange: (t: string[]) => void; suggestions: string[] }) {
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
          <button type="button" aria-label={`Remover etiqueta ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}><X size={12} /></button>
        </span>
      ))}
      <input
        className="tag-draft" value={draft} list={listId} placeholder={tags.length ? '' : 'Adicionar etiqueta…'}
        onChange={(e) => (e.target.value.endsWith(',') ? add(e.target.value.slice(0, -1)) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); add(draft); }
          if (e.key === 'Backspace' && !draft && tags.length) onChange(tags.slice(0, -1));
        }}
        onBlur={() => draft && add(draft)}
      />
      <datalist id={listId}>{suggestions.filter((s) => !tags.includes(s)).map((s) => <option key={s} value={s} />)}</datalist>
    </div>
  );
}

/** Reduz a imagem para no máx. 640px: mantém o banco leve. */
async function shrink(file: File, max = 640): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Imagem inválida.')); i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/webp', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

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
          try { onChange(await shrink(f)); } catch (err) { onError(err instanceof Error ? err.message : 'Falha ao ler imagem.'); }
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
