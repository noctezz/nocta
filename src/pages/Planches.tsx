import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Download, LayoutGrid, Loader2, Trash2, X } from 'lucide-react';
import { formatTime } from '../lib/playback';

const api = () => window.nocta?.planches;

const dateOf = (at: number) => new Date(at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const sceneOf = (p: PlancheEntry) => (p.kind === 'capture'
  ? [p.subtitle, p.upTo != null ? `Capture à ${formatTime(p.upTo)}` : 'Capture'].filter(Boolean).join(' · ')
  : p.full ? 'Le film entier' : p.upTo ? `Jusqu’à ${formatTime(p.upTo)}` : '');
type Filter = 'all' | 'planche' | 'capture';

/** « Mes planches » : toutes les planches créées pendant les films */
export function Planches() {
  const [list, setList] = useState<PlancheEntry[] | null>(null);
  const [open, setOpen] = useState<PlancheEntry | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const kindOf = (p: PlancheEntry) => (p.kind === 'capture' ? 'capture' : 'planche');
  const shown = (list || []).filter((p) => filter === 'all' || kindOf(p) === filter);
  const count = (k: Filter) => (list || []).filter((p) => k === 'all' || kindOf(p) === k).length;

  const load = () => api()?.list().then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);

  return (
    <div className="page page-padded pl-page">
      <header className="pl-head">
        <h1 className="page-title">Mes planches</h1>
        <p>Les plus belles images de tes films. Pendant la lecture, <kbd>P</kbd> crée la planche de ce que tu as vu, et <kbd>C</kbd> capture l’image en cours.</p>
        {!!list?.length && (
          <div className="sg-chips pl-filters">
            {([['all', 'Tout'], ['planche', 'Planches'], ['capture', 'Captures']] as [Filter, string][]).map(([k, label]) => (
              <button key={k} className={filter === k ? 'is-on' : ''} onClick={() => setFilter(k)}>{label} <em>{count(k)}</em></button>
            ))}
          </div>
        )}
      </header>

      {list === null ? (
        <div className="pl-loading"><Loader2 size={26} className="spin" /></div>
      ) : list.length === 0 ? (
        <div className="empty big">
          <LayoutGrid size={48} />
          <h3>Aucune planche pour l’instant</h3>
          <p>Pendant un film, appuie sur <strong>P</strong> pour une planche, ou sur <strong>C</strong> pour capturer l’image en cours. À la fin du film, NOCTA te propose aussi la planche du film entier.</p>
        </div>
      ) : (
        <div className="pl-grid">
          {shown.map((p, i) => (
            <motion.button
              key={p.id}
              className="pl-card"
              onClick={() => setOpen(p)}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i * 0.04, 0.4) }}
            >
              <img src={p.thumb} alt={p.title} loading="lazy" />
              <span className="pl-card-text">
                <strong>{p.title}{p.year ? <em> · {p.year}</em> : null}</strong>
                <small>{[sceneOf(p), dateOf(p.at)].filter(Boolean).join(' · ')}</small>
              </span>
            </motion.button>
          ))}
        </div>
      )}

      <AnimatePresence>
        {open && <Viewer key={open.id} p={open} onClose={() => setOpen(null)} onRemoved={() => { setOpen(null); load(); }} />}
      </AnimatePresence>
    </div>
  );
}

function Viewer({ p, onClose, onRemoved }: { p: PlancheEntry; onClose: () => void; onRemoved: () => void }) {
  const [src, setSrc] = useState(p.thumb);
  const [saved, setSaved] = useState(false);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    let alive = true;
    api()?.full(p.id).then((u) => alive && setSrc(u)).catch(() => {});
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => { alive = false; window.removeEventListener('keydown', onKey, true); };
  }, [p.id, onClose]);

  return (
    <motion.div className="pl-view pl-view-app" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.img src={src} alt={p.title} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5, ease: [0.2, 0, 0, 1] }} />
      <div className="pl-view-bar">
        <div className="pl-view-text">
          <strong>{p.title}{p.year ? ` · ${p.year}` : ''}</strong>
          <span>{[p.director, sceneOf(p), dateOf(p.at)].filter(Boolean).join(' · ')}</span>
        </div>
        {confirm ? (
          <button className="btn btn-red" onClick={() => api()?.remove(p.id).then(onRemoved)}><Trash2 size={18} /> Supprimer pour de bon</button>
        ) : (
          <button className="btn btn-glass pl-del" onClick={() => setConfirm(true)} aria-label="Supprimer"><Trash2 size={18} /></button>
        )}
        <button className="btn btn-glass" disabled={saved} onClick={() => api()?.export(p.id).then(() => setSaved(true)).catch(() => {})}>
          {saved ? <><Check size={18} /> Enregistrée dans Images</> : <><Download size={18} /> Enregistrer dans Images</>}
        </button>
        <button className="btn btn-white" onClick={onClose}><X size={18} /> Fermer</button>
      </div>
    </motion.div>
  );
}
