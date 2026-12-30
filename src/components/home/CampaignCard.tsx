import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Download, Ellipsis, ImageIcon, Settings } from 'lucide-react';
import { downloadCampaign, slug } from '../../db/io';
import { plural } from '../../lib/format';
import { useCover, type Glance } from '../../lib/home';
import { openCampaign, plainClick } from '../../lib/open-campaign';
import { href } from '../../lib/router';
import { motionLevel } from '../../lib/theme';
import { useNarrow } from '../../lib/narrow';
import { canSend } from '../../lib/send';
import { ProgressBtn } from '../motion';
import { Menu } from '../Menu';
import { SendBtn } from '../SendBtn';
import { Btn, relTime } from '../ui';
import { SkyCover } from './Constellation';
import { CoverDialog, framing } from './CoverDialog';
import { AskDelete, DeleteCampaign } from './DeleteCampaign';

/** Inclina de leve para o lado do mouse, com a capa andando um pouco mais que a moldura. */
const tilt = (e: PointerEvent<HTMLElement>) => {
  if (e.pointerType !== 'mouse' || motionLevel() !== 'full') return;
  const el = e.currentTarget; const r = el.getBoundingClientRect();
  el.style.setProperty('--tx', String(((e.clientX - r.left) / r.width - 0.5).toFixed(3)));
  el.style.setProperty('--ty', String(((e.clientY - r.top) / r.height - 0.5).toFixed(3)));
};
const flat = (e: PointerEvent<HTMLElement>) => { e.currentTarget.style.removeProperty('--tx'); e.currentTarget.style.removeProperty('--ty'); };

export function CampaignCard({ g, i }: { g: Glance; i: number }) {
  const c = g.campaign;
  const ref = useRef<HTMLLIElement>(null);
  const [seen, setSeen] = useState(false); const [choosing, setChoosing] = useState(false); const [asking, setAsking] = useState(false);
  const narrow = useNarrow(640);
  useEffect(() => {
    const io = new IntersectionObserver(([x]) => { if (x.isIntersecting) { setSeen(true); io.disconnect(); } }, { rootMargin: '200px' });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, []);
  const cover = useCover(g.cover, seen);
  const box = useRef<HTMLDivElement>(null);
  const exportBtn = (text?: string) => (
    <ProgressBtn size="sm" variant="ghost" icon={<Download size={15} />} title="Exportar: baixa um arquivo com a campanha inteira, para guardar ou mandar a alguém" aria-label={`Exportar ${c.name}`} doneLabel="Exportada"
      run={() => downloadCampaign(c.id, `${slug(c.name)}.json`)}>{text}</ProgressBtn>
  );
  return (
    <li ref={ref} className="ccard" style={{ '--i': Math.min(i, 8) } as React.CSSProperties}>
      <div ref={box} className="ccard-body" onPointerMove={tilt} onPointerLeave={flat}>
        <a href={href(c.id, 'visao')} className="ccard-link" onClick={(e) => { if (plainClick(e)) { e.preventDefault(); openCampaign(box.current, c.id, 'visao'); } }}>
          <span className="ccard-cover" aria-hidden>
            {seen && <SkyCover sky={g.sky} />}
            {cover && <img src={cover} alt="" className="ccard-map" style={framing(g.cover)} />}
          </span>
          <span className="ccard-text">
            <h3>{c.name}</h3>
            {c.system && <span className="muted small truncate" title={c.system}>{c.system}</span>}
            <p className="clamp2">{c.description.slice(0, 600) || <span className="muted">Sem premissa.</span>}</p>
            <span className="muted small">{plural(g.count, 'elemento', 'elementos')}, editada {relTime(c.updatedAt)}</span>
          </span>
        </a>
        <div className="ccard-tools">
          {narrow ? <>
            {canSend() ? <SendBtn c={c} size="sm" variant="ghost" aria-label={`Enviar ${c.name}`}>Enviar</SendBtn> : exportBtn('Exportar')}
            <Menu icon={<Ellipsis size={18} />} label={`Mais opções de ${c.name}`} className="end-menu">
              {(close) => <>
                <Btn variant="ghost" icon={<ImageIcon size={16} />} aria-label={`Mudar a capa de ${c.name}`} onClick={() => { close(); setChoosing(true); }}>Mudar a capa</Btn>
                <Btn variant="ghost" icon={<Settings size={16} />} aria-label={`Configurações de ${c.name}`} onClick={(e) => openCampaign(e.currentTarget, c.id, 'config')}>Configurações</Btn>
                <DeleteCampaign c={c} named ask={() => { close(); setAsking(true); }} />
              </>}
            </Menu>
          </> : <>
          <Btn size="sm" variant="ghost" icon={<ImageIcon size={15} />} aria-label={`Mudar a capa de ${c.name}`} title="Mudar a capa: sua imagem ou GIF, um mapa ou a constelação" onClick={() => setChoosing(true)} />
          <a className="btn btn-ghost btn-sm btn-icon" href={href(c.id, 'config')} aria-label={`Configurações de ${c.name}`} onClick={(e) => { if (plainClick(e)) { e.preventDefault(); openCampaign(e.currentTarget, c.id, 'config'); } }} title="Configurações desta campanha: nome, sistema, tipos de ligação e backups"><Settings size={15} /></a>
          {canSend() ? <SendBtn c={c} size="sm" variant="ghost" aria-label={`Enviar ${c.name}`} /> : exportBtn()}
          <DeleteCampaign c={c} ask={() => setAsking(true)} />
          </>}
        </div>
      </div>
      {asking && createPortal(<AskDelete c={c} close={() => setAsking(false)} />, document.body)}
      {choosing && createPortal(<CoverDialog campaignId={c.id} close={() => setChoosing(false)} />, document.body)}
    </li>
  );
}
