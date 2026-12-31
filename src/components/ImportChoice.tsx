import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CopyPlus, FileDown, FolderInput, X } from 'lucide-react';
import type { ImportChoice, ImportItem, Twin } from '../db/io';
import type { Relation } from '../db/lineage';
import type { Id } from '../db/types';
import { plural } from '../lib/format';
import { useBackLayer } from '../lib/layers';
import { useUI } from '../lib/store';
import { AiChanges } from './AiChanges';
import { trapTab } from './Overlays';
import { Btn, relTime } from './ui';

const VERDICT: Record<Relation, string> = {
  same: 'As duas estão iguais. Não precisa trazer.',
  layout: 'Os textos são iguais: só muda a posição dos cartões no mapa mental.',
  newer: 'O arquivo continua de onde a sua parou. Pode trocar.',
  older: 'A sua veio depois deste arquivo. Trocar volta para uma versão mais antiga.',
  both: 'Cada uma tem mudanças que a outra não tem, e o Grimório não junta as duas. Trocar tira as que só existem aqui.',
};
const FIRST: Record<Relation, ImportChoice['how']> = { same: 'skip', layout: 'skip', newer: 'swap', older: 'skip', both: 'new' };

/** O que o arquivo deixaria de fora sem o texto mostrar. */
const losses = ({ loss, relation }: Twin): string[] => (relation === 'same' || relation === 'layout' ? [] : [
  ...(loss.outside ? ['O arquivo foi mudado fora do Grimório, por uma IA, por exemplo.'] : []),
  ...(loss.images ? [`Ele tem ${plural(loss.images, 'imagem', 'imagens')} a menos que a daqui.`] : []),
  ...(loss.entities ? [`Ele tem ${plural(loss.entities, 'elemento', 'elementos')} a menos que a daqui.`] : []),
  ...(loss.moved ? ['A posição dos cartões no mapa mental também passa a ser a do arquivo.'] : []),
]);
/** Uma IA costuma devolver o arquivo sem as imagens: aí, trocar não é a sugestão. */
const advise = (t: Twin): ImportChoice['how'] => (t.loss.outside && (t.loss.images || t.loss.entities) && FIRST[t.relation] === 'swap' ? 'new' : FIRST[t.relation]);

/** Sugestão para cada campanha do arquivo. Uma daqui só pode ser trocada uma vez. */
export function suggest(items: ImportItem[]): ImportChoice[] {
  const taken = new Set<Id>();
  return items.map(({ twins }) => {
    const t = twins[0]; if (!t) return { how: 'new' };
    const how = advise(t);
    if (how !== 'swap') return { how } as ImportChoice;
    if (taken.has(t.id)) return { how: 'new' };
    taken.add(t.id); return { how, id: t.id };
  });
}

const when = (t: number) => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function Item({ item, choice, set, taken }: { item: ImportItem; choice: ImportChoice; set: (c: ImportChoice) => void; taken: Set<Id> }) {
  const { data, twins } = item;
  const [target, setTarget] = useState<Id>(choice.how === 'swap' ? choice.id : twins[0].id);
  const t = twins.find((x) => x.id === target) ?? twins[0];
  const busy = taken.has(t.id) && !(choice.how === 'swap' && choice.id === t.id);
  const pick = (x: Twin) => { // a comparação é outra: a sugestão também
    setTarget(x.id); const how = advise(x);
    set(how !== 'swap' ? { how } : taken.has(x.id) && !(choice.how === 'swap' && choice.id === x.id) ? { how: 'new' } : { how, id: x.id });
  };
  const group = useId();
  const opt = (how: ImportChoice['how'], icon: React.ReactNode, label: string, about: string, off = false) => (
    <label className={`imp-opt ${choice.how === how ? 'on' : ''}`}>
      <input type="radio" name={group} checked={choice.how === how} disabled={off} onChange={() => set(how === 'swap' ? { how, id: t.id } : { how } as ImportChoice)} />
      {icon}<span><strong>{label}</strong><span className="muted small">{about}</span></span>
    </label>
  );
  if (item.ai) {
    return (
      <section className="imp-item">
        <h3>{t.name}</h3>
        <AiChanges ai={item.ai} />
        <div className="imp-opts" role="radiogroup" aria-label={`O que fazer com as mudanças em ${t.name}`}>
          {opt('swap', <FolderInput size={17} />, 'Aplicar nesta campanha', busy ? 'Outra parte deste arquivo já vai mudar esta campanha.' : 'Antes, guarda um backup dela. Dá para voltar atrás.', busy)}
          {opt('new', <CopyPlus size={17} />, 'Fazer uma cópia com as mudanças', 'A sua fica como está, e a cópia aparece ao lado.')}
          {opt('skip', <X size={17} />, 'Não aplicar', 'Deixa tudo como está.')}
        </div>
      </section>
    );
  }
  return (
    <section className="imp-item">
      <h3>{data.campaign.name}</h3>
      {twins.length > 1 && (
        <label className="field"><span className="small">Você tem {twins.length} cópias dela. Comparar com:</span>
          <select className="input" value={t.id} onChange={(e) => pick(twins.find((x) => x.id === e.target.value)!)}>
            {twins.map((x) => <option key={x.id} value={x.id}>{x.name}, editada {relTime(x.updatedAt)}</option>)}
          </select></label>
      )}
      <dl className="imp-dates small">
        <dt>Editada aqui</dt><dd>{t.name !== data.campaign.name && <>"{t.name}", </>}{when(t.updatedAt)}, {plural(t.entities, 'elemento', 'elementos')} e {plural(t.sessions, 'sessão', 'sessões')}</dd>
        <dt>No arquivo</dt><dd>{when(data.campaign.updatedAt)}, {plural(data.entities.length, 'elemento', 'elementos')} e {plural(data.sessions.length, 'sessão', 'sessões')}</dd>
      </dl>
      <p className={`imp-verdict is-${t.relation}`} role="status">{[advise(t) === 'swap' || t.relation !== 'newer' ? VERDICT[t.relation] : 'O arquivo partiu da que está aqui, mas falta coisa nele.', ...losses(t)].join(' ')}</p>
      <div className="imp-opts" role="radiogroup" aria-label={`O que fazer com ${data.campaign.name}`}>
        {opt('swap', <FolderInput size={17} />, 'Usar a do arquivo', busy ? 'Outra campanha deste arquivo já vai trocar esta.' : 'Troca a daqui. Antes, guarda um backup dela em Configurações da campanha.', busy)}
        {opt('new', <CopyPlus size={17} />, 'Ficar com as duas', 'A do arquivo entra como outra campanha, ao lado da sua.')}
        {opt('skip', <X size={17} />, 'Não trazer', 'Deixa tudo como está.')}
      </div>
    </section>
  );
}

/** Aparece ao importar uma campanha que já existe aqui. */
export function ImportChoiceDialog() {
  const req = useUI((s) => s.importAsk);
  if (!req) return null;
  return <Ask key={req.seq} items={req.items} done={req.resolve} />;
}

function Ask({ items, done }: { items: ImportItem[]; done: (c: ImportChoice[] | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [choices, setChoices] = useState(() => suggest(items));
  const shut = useRef(done); shut.current = done;
  useBackLayer(true, () => done(null));
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut.current(null); } else if (e.key === 'Tab' && box.current) trapTab(e, box.current);
    };
    window.addEventListener('keydown', onKey, true);
    return () => { window.removeEventListener('keydown', onKey, true); if (prev && document.contains(prev)) prev.focus(); };
  }, []);
  const taken = useMemo(() => new Set(choices.flatMap((c) => (c.how === 'swap' ? [c.id] : []))), [choices]);
  const known = items.map((x, i) => ({ x, i })).filter(({ x }) => x.twins.length);
  const fresh = items.length - known.length;
  const nothing = choices.every((c) => c.how === 'skip');
  return (
    <div className="modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) done(null); }}>
      <div ref={box} className="modal imp" role="dialog" aria-modal="true" aria-labelledby="imp-t" tabIndex={-1}>
        <h2 id="imp-t"><FileDown size={18} /> <span>{known.every(({ x }) => x.ai) ? 'O que a IA mudou' : known.length === 1 ? 'Você já tem esta campanha' : `Você já tem ${known.length} destas campanhas`}</span></h2>
        {fresh > 0 && <p className="small">{fresh === 1 ? 'Outra campanha do arquivo é nova e entra' : `Outras ${fresh} campanhas do arquivo são novas e entram`} normalmente.</p>}
        <div className="report-body">
          {known.map(({ x, i }) => <Item key={i} item={x} choice={choices[i]} taken={taken} set={(c) => setChoices((l) => l.map((y, k) => (k === i ? c : y)))} />)}
        </div>
        <div className="modal-actions">
          <Btn variant="ghost" onClick={() => done(null)}>Cancelar</Btn>
          <Btn variant="primary" onClick={() => done(nothing ? null : choices)}>{nothing ? 'Deixar como está' : 'Continuar'}</Btn>
        </div>
      </div>
    </div>
  );
}
