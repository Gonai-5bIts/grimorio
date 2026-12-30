import { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Undo2 } from 'lucide-react';
import type { Entity, Id, SecretItem, Session } from '../db/types';
import { useCampaign, useResolve } from '../lib/campaign';
import { Markdown } from '../lib/markdown';
import { secretsOf } from '../lib/links';
import { useUI } from '../lib/store';
import { save } from '../lib/save';
import { updateEntity } from '../db/repo';
import { Btn } from './ui';

export const CLUES_GOAL = 3;

/** Segredo coberto: a tela pode estar à vista dos jogadores. Um toque descobre; o texto nem fica na página antes disso. */
export function Veil({ text, label, openAll = false }: { text: string; label: string; openAll?: boolean }) {
  const [open, setOpen] = useState(openAll);
  const resolve = useResolve();
  const openEntity = useUI((s) => s.openEntity);
  useEffect(() => { setOpen(openAll); }, [openAll]);
  if (!open) {
    return (
      <button type="button" className="veil" aria-expanded={false} onClick={() => setOpen(true)}>
        <EyeOff size={14} aria-hidden /><span className="grow">{label}</span><span className="veil-tip">ler</span>
      </button>
    );
  }
  return (
    <div className="veil-open">
      <div className="grow"><Markdown text={text} resolve={resolve} open={(e) => openEntity(e.id)} /></div>
      <button type="button" className="veil-close" aria-expanded aria-label={`Cobrir: ${label}`} title="Cobrir" onClick={() => setOpen(false)}><EyeOff size={14} /></button>
    </div>
  );
}

interface Row { owner: Entity; x: SecretItem }

export const setSecret = (owner: Entity, id: Id, patch: Partial<SecretItem>) =>
  save(() => updateEntity(owner.id, (c) => ({ secrets: secretsOf(c).map((x) => (x.id === id ? { ...x, ...patch } : x)) })));

export function allSecrets(entities: Entity[]): Row[] {
  return entities.flatMap((owner) => secretsOf(owner).filter((x) => x.text.trim()).map((x) => ({ owner, x })));
}

/** Os segredos do que está em cena: `here` ainda ocultos, `revealed` já revelados nesta sessão. */
export function sessionSecrets(entities: Entity[], s: Session) {
  const inScene = new Set(s.linkedIds);
  const rows = allSecrets(entities);
  return {
    here: rows.filter(({ owner, x }) => !x.revealed && (inScene.has(owner.id) || x.clueIds.some((c) => inScene.has(c)))),
    revealed: rows.filter(({ x }) => x.revealed && x.revealedIn === s.id),
  };
}

/** Segredos à mão durante a sessão: os dos elementos em cena (donos ou pistas) e os já revelados nela. */
export function SessionSecrets({ s, veiled, openAll }: { s: Session; veiled?: boolean; openAll?: boolean }) {
  const d = useCampaign();
  const openEntity = useUI((x) => x.openEntity); const toast = useUI((x) => x.toast);
  const { here, revealed } = sessionSecrets(d.entities, s);
  const reveal = async (r: Row) => {
    await setSecret(r.owner, r.x.id, { revealed: true, revealedIn: s.id });
    toast('Segredo revelado nesta sessão.', 'ok', { label: 'Desfazer', run: () => void setSecret(r.owner, r.x.id, { revealed: false, revealedIn: null }) });
  };
  return (
    <section className="block session-secrets">
      <h4><KeyRound size={14} /> Segredos em jogo</h4>
      {!here.length && !revealed.length && <p className="muted small">Nenhum segredo ligado ao que está em cena. Segredos ficam na ficha de cada elemento.</p>}
      {here.length > 0 && (
        <ul className="secret-rows">
          {here.map((r, i) => (
            <li key={r.x.id}>
              {veiled ? <div className="grow"><Veil text={r.x.text} label={here.filter((o) => o.owner.id === r.owner.id).length > 1 ? `${r.owner.name}, segredo ${here.slice(0, i + 1).filter((o) => o.owner.id === r.owner.id).length}` : r.owner.name} openAll={openAll} /></div>
                : <span className="grow">{r.x.text} <button type="button" className="link-inline muted small" onClick={() => openEntity(r.owner.id)}>· {r.owner.name}</button></span>}
              <Btn size="sm" icon={<Eye size={14} />} onClick={() => reveal(r)}>Revelar</Btn>
            </li>
          ))}
        </ul>
      )}
      {revealed.length > 0 && (
        <>
          <p className="muted small">Revelados nesta sessão</p>
          <ul className="secret-rows done">
            {revealed.map((r) => (
              <li key={r.x.id}>
                <span className="grow">{r.x.text} <button type="button" className="link-inline muted small" onClick={() => openEntity(r.owner.id)}>· {r.owner.name}</button></span>
                <Btn size="sm" variant="ghost" icon={<Undo2 size={14} />} aria-label="Desfazer revelação" title="Desfazer revelação"
                  onClick={() => setSecret(r.owner, r.x.id, { revealed: false, revealedIn: null })} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Painel da visão geral: quanto da trama já foi descoberto e o que tem pistas de menos. */
export function SecretsPanel() {
  const d = useCampaign();
  const { openEntity } = useUI();
  const rows = allSecrets(d.entities);
  const open = rows.filter((r) => !r.x.revealed);
  const weak = open.filter((r) => r.x.clueIds.filter((c) => d.byId.has(c)).length < CLUES_GOAL);
  return (
    <section className="panel">
      <h2><KeyRound size={16} /> Segredos</h2>
      {rows.length === 0 ? <p className="muted small">Na ficha de um elemento, em Segredos do mestre, adicione o que os jogadores podem descobrir.</p> : (
        <>
          <p className="small"><strong>{rows.length - open.length}</strong> de {rows.length} revelados{weak.length ? <> · <span className="warn-text">{weak.length} com menos de {CLUES_GOAL} pistas</span></> : null}</p>
          {weak.length > 0 && (
            <ul className="link-list">
              {weak.slice(0, 5).map((r) => (
                <li key={r.x.id}><button type="button" className="link-row" onClick={() => openEntity(r.owner.id)}>
                  <span className="grow clamp2">{r.x.text}</span>
                  <span className="muted small">{r.x.clueIds.filter((c) => d.byId.has(c)).length}/{CLUES_GOAL}</span>
                </button></li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
