import { useState } from 'react';
import { AlertTriangle, BookOpen, CalendarDays, Link2, Sparkles } from 'lucide-react';
import type { AiChange, AiEdit, AiPart } from '../db/ai-edit';
import { plural } from '../lib/format';
import { Notes } from './ImportReport';
import { Btn, KindIcon } from './ui';

const FIRST = 40; // uma resposta enorme não pode travar a janela
const LONG = 3000;
/** Antes e depois. Texto comprido começa perto da primeira diferença, com o resto a um clique. */
function Part({ p }: { p: AiPart }) {
  const [full, setFull] = useState(false);
  const long = p.before.length > LONG || p.after.length > LONG;
  let from = 0;
  if (long && !full && p.before) { while (from < p.before.length && p.before[from] === p.after[from]) from++; from = Math.max(0, from - 200); }
  const show = (s: string) => (!long || full ? s : `${from ? '…' : ''}${s.slice(from, from + LONG)}${s.length > from + LONG ? '…' : ''}`);
  return (
    <div>
      <dt>{p.label}</dt>
      {p.before && <dd className="ai-before"><span className="sr-only">Antes: </span>{show(p.before)}</dd>}
      <dd><span className="sr-only">Depois: </span>{p.after ? show(p.after) : <em>vazio</em>}</dd>
      {long && !full && <dd><Btn size="sm" onClick={() => setFull(true)}>Mostrar o texto inteiro</Btn></dd>}
    </div>
  );
}

function One({ c }: { c: AiChange }) {
  const short = c.parts.filter((p) => p.shorter).length;
  return (
    <li>
      <details className="ai-change">
        <summary>
          {c.kind === 'session' ? <CalendarDays size={16} aria-hidden /> : c.kind === 'campaign' ? <BookOpen size={16} aria-hidden /> : <KindIcon kind={c.kind} />}
          <span className="grow"><strong>{c.name}</strong><span className="muted small">{c.parts.map((p) => p.label).join(', ') || 'Só o nome'}</span></span>
          {c.isNew && <span className="chip"><Sparkles size={12} /> Nova</span>}
          {short > 0 && <span className="chip ai-short" title="O texto novo é bem menor que o antigo. Confira se não veio resumido"><AlertTriangle size={12} /> Encurtou</span>}
        </summary>
        <dl className="small">
          {c.parts.map((p, i) => <Part key={i} p={p} />)}
        </dl>
      </details>
    </li>
  );
}

export const aiSummary = (ai: AiEdit) => {
  const fresh = ai.changes.filter((c) => c.isNew).length; const old = ai.changes.length - fresh;
  return [old && plural(old, 'ficha ou sessão mudada', 'fichas ou sessões mudadas'), fresh && plural(fresh, 'nova', 'novas'), ai.links.length > 0 && plural(ai.links.length, 'ligação nova ou mudada', 'ligações novas ou mudadas'), ai.types.length > 0 && plural(ai.types.length, 'tipo de ligação novo', 'tipos de ligação novos')].filter(Boolean).join(', ');
};

/** O que a IA mexeu, para ler antes de aceitar. */
export function AiChanges({ ai }: { ai: AiEdit }) {
  const [all, setAll] = useState(false);
  const list = all ? ai.changes : ai.changes.slice(0, FIRST);
  return <>
    <p className="imp-verdict" role="status">{aiSummary(ai)}. O resto da campanha fica como está. {ai.changes.length > 0 && 'Abra cada uma para comparar o antes e o depois.'}</p>
    {ai.both.length > 0 && <p className="small ai-warn"><AlertTriangle size={14} aria-hidden /> Você também mexeu nisto depois de exportar, e vale o texto da IA: {ai.both.slice(0, 8).join('; ')}{ai.both.length > 8 ? ` e mais ${ai.both.length - 8}` : ''}. O seu fica no backup.</p>}
    {ai.gone.length > 0 && <p className="small ai-warn">A IA mexeu no que você já excluiu, e isso não volta: {ai.gone.slice(0, 8).join(', ')}.</p>}
    {ai.near.length > 0 && <p className="small ai-warn">Pode ter repetido em vez de reescrever, confira se não ficou em dobro: {ai.near.slice(0, 8).join('; ')}.</p>}
    {ai.blind && <p className="small muted">Não tenho mais a cópia de quando você exportou, então não consigo avisar se você também mexeu nestes textos depois.</p>}
    {ai.lost.length > 0 && <div className="small"><p className="ai-warn">Isto não deu para aproveitar:</p><Notes list={ai.lost} /></div>}
    <ul className="ai-changes">
      {list.map((c) => <One key={c.id} c={c} />)}
      {ai.links.length + ai.types.length > 0 && (
        <li>
          <details className="ai-change">
            <summary><Link2 size={16} aria-hidden /><span className="grow"><strong>Ligações</strong><span className="muted small">Quem se liga a quem</span></span></summary>
            <dl className="small">
              {ai.types.length > 0 && <div><dt>Tipos novos</dt><dd>{ai.types.join(', ')}</dd></div>}
              {ai.links.map((l, i) => <div key={i}>{l.before && <dd className="ai-before"><span className="sr-only">Antes: </span>{l.before}</dd>}<dd>{l.after}</dd></div>)}
            </dl>
          </details>
        </li>
      )}
    </ul>
    {!all && ai.changes.length > FIRST && <Btn size="sm" onClick={() => setAll(true)}>Mostrar as outras {ai.changes.length - FIRST}</Btn>}
  </>;
}
