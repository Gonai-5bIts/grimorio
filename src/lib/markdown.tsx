import { Fragment, type ReactNode } from 'react';
import type { Entity } from '../db/types';
import { LINK_BODY } from './links';

// Markdown mínimo e seguro (gera elementos React, nunca HTML cru):
// # títulos, - listas, **negrito**, *itálico*, > citação, [[Nome]] = link para elemento.
type Resolve = (name: string) => Entity | undefined;

function inline(text: string, resolve: Resolve, open: (e: Entity) => void, k: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = new RegExp(`(${LINK_BODY}|\\*\\*([^*]+)\\*\\*|\\*([^*]+)\\*)`, 'g');
  let last = 0; let m: RegExpExecArray | null; let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = `${k}-${i++}`;
    if (m[2]) {
      const e = resolve(m[2].trim());
      out.push(e
        ? <button key={key} type="button" className="wikilink" onClick={() => open(e)}>{m[2]}</button>
        : <span key={key} className="wikilink missing" title="Nenhum elemento com esse nome">{m[2]}</span>);
    } else if (m[3]) out.push(<strong key={key}>{m[3]}</strong>);
    else if (m[4]) out.push(<em key={key}>{m[4]}</em>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text, resolve, open }: { text: string; resolve: Resolve; open: (e: Entity) => void }) {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let list: ReactNode[] = [];
  const flush = (k: number) => { if (list.length) { blocks.push(<ul key={`ul${k}`}>{list}</ul>); list = []; } };
  lines.forEach((ln, i) => {
    const h = /^(#{1,3})\s+(.*)$/.exec(ln);
    const li = /^\s*[-*]\s+(.*)$/.exec(ln);
    if (li) { list.push(<li key={i}>{inline(li[1], resolve, open, `l${i}`)}</li>); return; }
    flush(i);
    if (h) { const T = `h${h[1].length + 2}` as 'h3'; blocks.push(<T key={i}>{inline(h[2], resolve, open, `h${i}`)}</T>); return; }
    if (ln.startsWith('> ')) { blocks.push(<blockquote key={i}>{inline(ln.slice(2), resolve, open, `q${i}`)}</blockquote>); return; }
    if (!ln.trim()) { blocks.push(<Fragment key={i}><div className="md-gap" /></Fragment>); return; }
    blocks.push(<p key={i}>{inline(ln, resolve, open, `p${i}`)}</p>);
  });
  flush(lines.length);
  return <div className="md">{blocks}</div>;
}
