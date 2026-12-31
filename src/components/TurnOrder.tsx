import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowDownUp, ArrowUp, ChevronLeft, ChevronRight, CircleHelp, Eraser, MoreVertical, Play, Plus, Swords, Trash2, Undo2, UserMinus, Users } from 'lucide-react';
import type { Entity, Fighter, Id, Session, Turns } from '../db/types';
import { uid, updateSession } from '../db/repo';
import { useCampaign } from '../lib/campaign';
import { hasKeyboard, isIOS, isTouch } from '../lib/device';
import { withoutHistory } from '../lib/history';
import { removeWithUndo } from '../lib/removal';
import { debounced, flushPending, save, saved, settled } from '../lib/save';
import { norm } from '../lib/search';
import { useUI } from '../lib/store';
import { add, baseName, canGoBack, fighterName, flip, freshNumbers, MAX_FIGHTERS, newTurns, patchFighter, place, readNumber, remove, settleLoose, shift, showNumber, step } from '../lib/turns';
import { Menu } from './Menu';
import { AutoText, Avatar, Btn } from './ui';

/** Muda a ordem a partir do que está gravado agora: dois toques seguidos valem por dois. */
type Where = Pick<Session, 'id' | 'campaignId'>;
const change = (s: Where, fn: (t: Turns) => Turns) => updateSession(s.id, (c) => (c.turns ? { turns: fn(c.turns) } : {}));

// Números digitados que ainda não puseram a pessoa no lugar dela.
const waiting = new Set<() => void>();
const placeAll = () => { for (const f of [...waiting]) f(); };
let pressed = false; // botão do mouse apertado agora
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => { pressed = true; }, true);
  for (const e of ['pointerup', 'pointercancel']) window.addEventListener(e, () => { pressed = false; setTimeout(placeIdle); }, true); // depois do clique: a lista não anda debaixo do mouse
  window.addEventListener('pagehide', placeAll); // recarregou com o cursor no campo
}
const typing = new Set<() => void>(); // o cursor ainda está no campo: espera sair
const placeIdle = () => { for (const f of [...waiting]) if (!typing.has(f)) f(); };

/** Quem tinha o foco saiu da tela: ele vai para o vizinho, e não para o começo da página. */
const keepFocus = (find: () => HTMLElement | null | undefined) => setTimeout(() => { if (document.activeElement === document.body) find()?.focus({ preventScroll: true }); }, 120);

/** De quem é a vez, com Voltar e Próximo. No celular fica presa no alto, em qualquer aba. */
export function TurnBar({ s }: { s: Session }) {
  const { byId } = useCampaign();
  const t = s.turns; if (!t?.list.length) return null;
  const now = t.list.find((f) => f.id === t.at);
  const allOut = t.list.every((f) => f.out);
  // passar a vez não entra no Desfazer: seriam dezenas de passos por combate, e o Voltar daqui já resolve
  const pass = async (dir: 1 | -1) => {
    placeAll(); await settled(); // o número recém-digitado vale para esta vez, e entra no Desfazer
    void saved(() => withoutHistory(() => change(s, (x) => step(x, dir))));
  };
  return (
    <div className="turn-bar" role="group" aria-label="Vez de agir">
      {now && <Btn className="turn-back" variant="ghost" icon={<ChevronLeft size={18} />} disabled={!canGoBack(t)} aria-label="Voltar para o turno anterior" title="Voltar para o turno anterior" onClick={() => void pass(-1)} />}
      <p className="grow" role="status">
        <span className="turn-round" key={t.round}>Rodada {t.round}</span>
        <strong className="turn-who" key={t.at ?? ''}><span>{now ? baseName(now, now.entityId ? byId.get(now.entityId) : undefined) : allOut ? 'Todos estão fora' : 'Pronto para começar'}</span>{now?.copy && <span>{now.copy}</span>}</strong>
      </p>
      <Btn variant="primary" className="turn-next" disabled={allOut} icon={now ? <ChevronRight size={18} /> : <Play size={16} />} onClick={() => void pass(1)}
        title={now ? 'Passa a vez para o próximo da lista. Depois do último, começa outra rodada' : 'Dá a vez ao primeiro da lista'}>{now ? 'Próximo' : 'Começar'}</Btn>
    </div>
  );
}

/** O teclado de números do iPhone não tem menos, vírgula nem Enter. */
const KEYPAD = isIOS() ? 'text' : 'numeric';

/** O número da iniciativa. Grava enquanto se digita, mas só muda a pessoa de lugar ao sair do campo: a linha não foge do dedo. */
function InitInput({ s, f, name }: { s: Where; f: Fighter; name: string }) {
  const [text, setText] = useState<string | null>(null); // null: mostra o que está gravado
  const dirty = useRef<string | null>(null); const focused = useRef(false);
  const key = `vez:${f.id}`;
  const settle = () => {
    waiting.delete(run.current); const v = dirty.current; dirty.current = null; if (v === null) return;
    flushPending(key); // cancela a gravação que esperava: a daqui já leva o número
    const n = readNumber(v);
    void saved(() => change(s, (t) => place(t, f.id, n))).then((ok) => {
      if (!ok) dirty.current ??= v; // não coube no aparelho: o número fica no campo, e sair dele tenta de novo
      else if (!focused.current) setText(null);
    });
  };
  const leave = useRef(settle); leave.current = settle;
  const run = useRef(() => leave.current());
  useEffect(() => { const f = run.current; return () => { typing.delete(f); f(); }; }, []); // saiu da tela com o número digitado: vai para o lugar mesmo assim
  return (
    <input className="input turn-num" inputMode={KEYPAD} enterKeyHint="next" maxLength={7} autoComplete="off" placeholder="–" aria-label={`Iniciativa de ${name}`} title="Iniciativa: ao sair do campo, a lista se arruma"
      value={text ?? showNumber(f.init)}
      onFocus={(e) => { focused.current = true; typing.add(run.current); if (dirty.current === null) setText(showNumber(f.init)); const el = e.currentTarget; requestAnimationFrame(() => el.select()); }}
      onChange={(e) => {
        const v = e.target.value; setText(v); dirty.current = v; waiting.add(run.current);
        debounced(key, () => void (dirty.current !== null && save(() => change(s, (t) => patchFighter(t, f.id, { init: readNumber(v), loose: true })))));
      }}
      onBlur={() => { focused.current = false; typing.delete(run.current); if (dirty.current === null) setText(null); else if (!pressed) settle(); }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
        e.preventDefault();
        // vai para o próximo sem número: dá para preencher a mesa toda só com números e Enter
        const all = [...(e.currentTarget.closest('ol')?.querySelectorAll<HTMLInputElement>('.turn-num') ?? [])];
        const i = all.indexOf(e.currentTarget); const next = [...all.slice(i + 1), ...all.slice(0, i)].find((x) => !x.value.trim());
        if (next) next.focus(); else e.currentTarget.blur();
      }} />
  );
}

/** Só se refaz se algo desta linha mudou: com a lista cheia, passar a vez refaria cem linhas num celular simples. */
const Row = memo(function Row({ sid, cid, f, e, first, last, now }: { sid: Id; cid: Id; f: Fighter; e?: Entity; first: boolean; last: boolean; now: boolean }) {
  const openEntity = useUI((u) => u.openEntity); const s: Where = { id: sid, campaignId: cid };
  const name = fighterName(f, e);
  const up = (fn: (x: Turns) => Turns) => void saved(() => change(s, fn));
  return (
    <li className={`turn ${now ? 'is-now' : ''} ${f.out ? 'is-out' : ''}`} aria-current={now || undefined} data-id={f.id}>
      <InitInput s={s} f={f} name={name} />
      {e ? <button type="button" className="turn-name" onClick={() => openEntity(e.id, true)} title={`Abre a ficha de ${e.name}`}><Avatar e={e} size={28} /><strong>{name}</strong></button>
        : <span className="turn-name"><strong>{name}</strong></span>}
      {f.out && <span className="chip">Fora</span>}
      <AutoText className="turn-note" value={f.note} saveKey={`vez-nota:${f.id}`} placeholder="Vida, condição…" ariaLabel={`Anotação de ${name}`} onCommit={(v) => up((x) => patchFighter(x, f.id, { note: v }))} />
      <Menu className="end-menu" icon={<MoreVertical size={16} />} label={`Opções de ${name}`} reveal>
        {(close) => {
          const act = (fn: (x: Turns) => Turns) => { close(); up(fn); };
          return <>
            {!now && !f.out && <Btn variant="ghost" icon={<Play size={14} />} title="Passa a vez direto para esta pessoa" onClick={() => act((x) => ({ ...x, at: f.id }))}>Dar a vez</Btn>}
            {!first && <Btn variant="ghost" icon={<ArrowUp size={14} />} title="Age antes, sem mudar o número. Serve para empates e turnos adiados" onClick={() => act((x) => shift(x, f.id, -1))}>Subir na ordem</Btn>}
            {!last && <Btn variant="ghost" icon={<ArrowDown size={14} />} title="Age depois, sem mudar o número" onClick={() => act((x) => shift(x, f.id, 1))}>Descer na ordem</Btn>}
            <Btn variant="ghost" icon={f.out ? <Undo2 size={14} /> : <UserMinus size={14} />} title={f.out ? 'Volta a ter turno' : 'Continua na lista, mas a vez passa direto. Para quem caiu, fugiu ou espera'} onClick={() => act((x) => patchFighter(x, f.id, { out: !f.out }))}>{f.out ? 'Voltar ao combate' : 'Deixar fora'}</Btn>
            <Btn variant="ghost" className="danger-text" icon={<Trash2 size={14} />} title="Tira da lista. A ficha continua na campanha" onClick={() => {
              close();
              const i = [...document.querySelectorAll<HTMLElement>('.turn')].findIndex((x) => x.dataset.id === f.id);
              void removeWithUndo(s.campaignId, `"${name}" saiu da iniciativa.`, () => change(s, (x) => remove(x, f.id))).then(() => keepFocus(() => { const b = document.querySelectorAll<HTMLElement>('.turn > .menu > .btn'); return b[Math.min(i, b.length - 1)] ?? document.querySelector<HTMLElement>('.turns .end-menu > .btn'); }));
            }}>Tirar da lista</Btn>
          </>;
        }}
      </Menu>
    </li>
  );
}, (a, b) => a.sid === b.sid && a.first === b.first && a.last === b.last && a.now === b.now && a.e === b.e && JSON.stringify(a.f) === JSON.stringify(b.f));

/** Campo de quem entra. É uma parte só dela: digitar aqui não refaz a lista. */
function AddFighter({ s, count }: { s: Session; count: number }) {
  const d = useCampaign(); const toast = useUI((u) => u.toast);
  const [name, setName] = useState(''); const [num, setNum] = useState('');
  const nameBox = useRef<HTMLInputElement>(null); const names = useId();
  const people = useMemo(() => d.entities.filter((e) => e.kind === 'character').map((e) => <option key={e.id} value={e.name} />), [d.entities]);
  const addOne = () => {
    const n = name.trim(); if (!n) return;
    if (count >= MAX_FIGHTERS) { toast(`Cabem até ${MAX_FIGHTERS} participantes.`, 'info'); return; }
    const e = d.entities.find((x) => x.kind === 'character' && norm(x.name) === norm(n)); const init = readNumber(num);
    setName(''); setNum(''); nameBox.current?.focus();
    void saved(() => change(s, (x) => add(x, { id: uid(), name: e?.name ?? n, entityId: e?.id ?? null, init }))).then((ok) => { if (!ok) { setName((v) => v || n); setNum((v) => v || num); } });
  };
  return (
    <form className="row gap-sm turn-add" onSubmit={(ev) => { ev.preventDefault(); addOne(); }}>
      <input ref={nameBox} className="input grow" value={name} maxLength={120} list={names} autoComplete="off" placeholder="Quem entra? Ex.: Goblin" aria-label="Nome de quem entra na iniciativa" onChange={(ev) => setName(ev.target.value)} />
      <datalist id={names}>{people}</datalist>
      <input className="input turn-num" value={num} inputMode={KEYPAD} maxLength={7} autoComplete="off" placeholder="Nº" aria-label="Iniciativa de quem entra" onChange={(ev) => setNum(ev.target.value)} />
      <Btn type="submit" size="sm" icon={<Plus size={14} />} disabled={!name.trim()}>Pôr</Btn>
    </form>
  );
}

/** Ordem de iniciativa da sessão. `bar`: mostra aqui de quem é a vez (na tela estreita ela fica com as abas). */
export function TurnOrder({ s, scene, bar, visible }: { s: Session; scene: Entity[]; bar: boolean; visible: boolean }) {
  const d = useCampaign(); const list = useRef<HTMLOListElement>(null);
  const t = s.turns;
  const people = scene.filter((e) => e.kind === 'character');
  const missing = t ? people.filter((e) => !t.list.some((f) => f.entityId === e.id)) : people;
  const join = (x: Turns, es: Entity[]) => es.reduce((acc, e) => (acc.list.some((f) => f.entityId === e.id) ? acc : add(acc, { id: uid(), name: e.name, entityId: e.id, init: null })), x);
  const start = async () => {
    mine.current = true;
    if (!(await saved(() => updateSession(s.id, (c) => (c.turns ? {} : { turns: join(newTurns(), people) }))))) mine.current = false;
  };
  useEffect(() => { if (s.turns?.list.some((f) => f.loose)) void saved(() => withoutHistory(() => change(s, settleLoose))); }, []); // só ao abrir a tela
  const had = useRef(!!t); const mine = useRef(false);
  useEffect(() => { // montou agora, aqui: já dá para digitar o primeiro número
    if (t && !had.current && mine.current && hasKeyboard()) (list.current?.querySelector<HTMLInputElement>('.turn-num') ?? document.querySelector<HTMLInputElement>('.turn-add .input'))?.focus();
    had.current = !!t; if (t) mine.current = false;
  }, [t]);
  const at = t?.at; const was = useRef({ at, visible });
  useEffect(() => { // numa lista comprida, quem age agora aparece sozinho; no celular, também ao voltar para esta aba
    const w = was.current; was.current = { at, visible };
    if (at && visible && (at !== w.at || !w.visible)) requestAnimationFrame(() => list.current?.querySelector('.is-now')?.scrollIntoView({ block: 'nearest' }));
  }, [at, visible]);

  if (!t) {
    return (
      <section className="panel turns-idle">
        <h2><Swords size={16} /> Iniciativa</h2>
        <Btn size="sm" icon={<Plus size={14} />} onClick={() => void start()}>Montar a ordem</Btn>
        <p className="muted small">Para combates e perseguições: mostra de quem é a vez{people.length ? '. Os personagens em cena já entram' : ''}.</p>
      </section>
    );
  }
  const up = (fn: (x: Turns) => Turns) => void saved(() => change(s, fn));
  return (
    <section className="panel turns">
      <div className="row gap-sm">
        <h2 className="grow"><Swords size={16} /> Iniciativa</h2>
        <Menu className="end-menu" icon={<MoreVertical size={16} />} label="Opções da iniciativa">
          {(close) => <>
            <Btn variant="ghost" icon={<ArrowDownUp size={14} />} title="Alguns jogos dão o primeiro turno ao menor número. A lista se arruma de novo" onClick={() => { close(); up(flip); }}>{t.low ? 'Maior número primeiro' : 'Menor número primeiro'}</Btn>
            {t.list.some((f) => f.init !== null) && <Btn variant="ghost" icon={<Eraser size={14} />} title={`Para jogos em que cada rodada tem números novos: apaga todos${t.at ? ' e passa para a rodada seguinte' : ''}`} onClick={() => { close(); void removeWithUndo(s.campaignId, 'Números apagados.', () => change(s, freshNumbers)); }}>{t.at ? 'Apagar números e mudar de rodada' : 'Apagar os números'}</Btn>}
            {missing.length > 0 && <Btn variant="ghost" icon={<Users size={14} />} title="Acrescenta os personagens em cena que ainda não estão na lista" onClick={() => { close(); up((x) => join(x, people)); }}>Pôr quem está em cena</Btn>}
            <Btn variant="ghost" className="danger-text" icon={<Trash2 size={14} />} title="Apaga a ordem e as anotações dela. As fichas não mudam" onClick={() => { close(); void removeWithUndo(s.campaignId, 'Iniciativa encerrada.', () => updateSession(s.id, { turns: null })).then(() => keepFocus(() => document.querySelector<HTMLElement>('.turns-idle .btn'))); }}>Encerrar iniciativa</Btn>
          </>}
        </Menu>
      </div>
      {bar && <TurnBar s={s} />}
      {t.list.length === 0 && <p className="muted small">Escreva quem participa. Personagens da campanha já vêm ligados à ficha.</p>}
      {t.list.length > 0 && !t.at && <p className="muted small">Ponha o número de cada um: {t.low ? 'o menor' : 'o maior'} age primeiro.{isTouch() ? '' : <> <kbd>Enter</kbd> pula para o próximo sem número.</>} Sem números, vale a ordem da lista.</p>}
      <ol className="turn-list" ref={list} onFocus={(ev) => { // subindo com Shift+Tab, a linha não fica atrás da barra
        const row = ev.target.closest('.turn'); const top = document.querySelector('.turn-bar')?.getBoundingClientRect().bottom ?? 0;
        if (row && !pressed && row.getBoundingClientRect().top < top) row.scrollIntoView({ block: 'nearest' });
      }}>
        {t.list.map((f, i) => <Row key={f.id} sid={s.id} cid={s.campaignId} f={f} first={!i} last={i === t.list.length - 1} now={f.id === t.at} e={f.entityId ? d.byId.get(f.entityId) : undefined} />)}
      </ol>
      <AddFighter s={s} count={t.list.length} />
      <details className="turn-help"><summary><CircleHelp size={14} /> Como funciona</summary>
        <ul className="muted small">
          <li><strong>Próximo</strong> passa a vez; depois do último, a rodada muda sozinha.</li>
          <li>O nome repetido ganha número: Goblin, Goblin 2, Goblin 3.</li>
          <li>No menu <MoreVertical size={12} aria-label="de três pontos" /> de cada um: dar a vez, mudar a ordem num empate, deixar fora ou tirar.</li>
          <li>Os valores são seus: o Grimório não rola dados nem aplica regras. A ordem fica guardada na sessão.</li>
        </ul>
      </details>
    </section>
  );
}
