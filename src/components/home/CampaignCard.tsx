import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Download, ImageIcon, Settings, Trash2 } from 'lucide-react';
import { downloadCampaign, slug } from '../../db/io';
import { deleteCampaign } from '../../db/repo';
import { plural } from '../../lib/format';
import { useCover, type Glance } from '../../lib/home';
import { openCampaign, plainClick } from '../../lib/open-campaign';
import { href } from '../../lib/router';
import { saved } from '../../lib/save';
import { useUI } from '../../lib/store';
import { motionLevel } from '../../lib/theme';
import { HoldBtn, ProgressBtn } from '../motion';
import { Btn, relTime } from '../ui';
import { SkyCover } from './Constellation';
import { CoverDialog, framing } from './CoverDialog';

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
  const toast = useUI((s) => s.toast);
  const ref = useRef<HTMLLIElement>(null);
  const [seen, setSeen] = useState(false); const [choosing, setChoosing] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([x]) => { if (x.isIntersecting) { setSeen(true); io.disconnect(); } }, { rootMargin: '200px' });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, []);
  const cover = useCover(g.cover, seen);
  const box = useRef<HTMLDivElement>(null);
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
            <p className="clamp2">{c.description || <span className="muted">Sem premissa.</span>}</p>
            <span className="muted small">{plural(g.count, 'elemento', 'elementos')}, editada {relTime(c.updatedAt)}</span>
          </span>
        </a>
        <div className="ccard-tools">
          <Btn size="sm" variant="ghost" icon={<ImageIcon size={15} />} aria-label={`Mudar a capa de ${c.name}`} title="Mudar a capa: sua imagem, um mapa ou a constelação" onClick={() => setChoosing(true)} />
          <a className="btn btn-ghost btn-sm btn-icon" href={href(c.id, 'config')} aria-label={`Configurações de ${c.name}`} onClick={(e) => { if (plainClick(e)) { e.preventDefault(); openCampaign(e.currentTarget, c.id, 'config'); } }} title="Configurações desta campanha: nome, sistema, tipos de ligação e backups"><Settings size={15} /></a>
          <ProgressBtn size="sm" variant="ghost" icon={<Download size={15} />} title="Exportar: baixa um arquivo com a campanha inteira, para guardar ou mandar a alguém" aria-label={`Exportar ${c.name}`}
            run={() => downloadCampaign(c.id, `${slug(c.name)}.json`)} />
          <HoldBtn size="sm" variant="ghost" icon={<Trash2 size={15} />} title="Excluir campanha" aria-label={`Excluir ${c.name} (segure)`}
            hint="Segure para excluir a campanha inteira deste navegador. Um arquivo JSON com tudo é baixado antes, por segurança."
            onConfirm={async () => {
              await downloadCampaign(c.id, `${slug(c.name)}-antes-de-excluir.json`);
              if (!(await saved(() => deleteCampaign(c.id)))) return;
              toast('Campanha excluída. A cópia em JSON foi baixada.', 'info');
              document.getElementById('campanhas')?.focus({ preventScroll: true }); // o cartão sumiu: o teclado não pode ficar perdido
            }} />
        </div>
      </div>
      {choosing && createPortal(<CoverDialog campaignId={c.id} close={() => setChoosing(false)} />, document.body)}
    </li>
  );
}
