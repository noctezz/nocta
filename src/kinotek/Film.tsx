import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { getMeta } from '../lib/addons';
import { useProfile, useStore } from '../lib/store';
import type { Meta, MetaPreview } from '../lib/types';
import { backdrop } from './Library';
import { playFilm, resumeFilm } from './play';
import { frenchFirst } from './lang';
import { useScrollLock } from './scrollLock';

const clock = (s: number) => {
  const m = Math.floor(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`;
};

/** La fiche d'un film : une feuille de verre, un bouton Lecture, et c'est tout */
export function FilmSheet({ item, onClose }: { item: MetaPreview; onClose: () => void }) {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [ok, setOk] = useState(true);
  const profile = useProfile();
  const setWatched = useStore((s) => s.setWatched);
  const removeProgress = useStore((s) => s.removeProgress);
  const seen = !!profile?.watched?.[item.id];
  const prog = profile?.progress?.[item.id];
  const canResume = !!prog && prog.position > 60 && (!prog.duration || prog.position < prog.duration * 0.95);

  // La page derrière ne défile pas tant que la fiche est ouverte
  useScrollLock();

  useEffect(() => {
    let alive = true;
    getMeta(useStore.getState().addons, 'movie', item.id).then((m) => alive && setMeta(m)).catch(() => {});
    return () => { alive = false; };
  }, [item.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !useStore.getState().player) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const m = { ...item, ...meta, name: item.name || meta?.name || '' } as Meta;
  const year = (meta?.releaseInfo || item.releaseInfo || '').slice(0, 4);
  const facts = [year, m.runtime, (m.genres || []).slice(0, 3).join(', ')].filter(Boolean);
  const play = () => {
    const preview: MetaPreview = { id: item.id, type: 'movie', name: m.name, releaseInfo: year, poster: m.poster, background: m.background, logo: m.logo };
    if (canResume && prog) void resumeFilm({ ...prog, meta: { ...prog.meta, ...preview } });
    else void playFilm(preview);
  };

  return (
    <motion.div className="kt-sheet-back" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.article
        className="kt-sheet"
        initial={{ opacity: 0, y: 28, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 18, scale: 0.98 }}
        transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}
      >
        <div className="kt-sheet-media">
          {ok && <img src={backdrop(item.id)} alt="" draggable={false} onError={() => setOk(false)} />}
          <span className="kt-sheet-fade" />
          <button className="kt-close" onClick={onClose} aria-label="Fermer">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <div className="kt-sheet-body">
          <h2>{m.name}</h2>
          {facts.length > 0 && <p className="kt-facts">{facts.join('  ·  ')}</p>}
          <div className="kt-actions">
            <button className="kt-pill" onClick={play}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden><path d="M7 4.5v15l13-7.5z" /></svg>
              {canResume && prog ? `Reprendre · ${clock(prog.position)}` : 'Lecture'}
            </button>
            {canResume && <button className="kt-ghost" onClick={() => { removeProgress(item.id); void playFilm({ id: item.id, type: 'movie', name: m.name, releaseInfo: year }); }}>Depuis le début</button>}
            <button className={`kt-ghost ${seen ? 'is-on' : ''}`} onClick={() => setWatched([item.id], !seen)}>
              {seen ? 'Vu' : 'Marquer comme vu'}
            </button>
          </div>
          {meta?.director?.length ? <p className="kt-credit">Réalisé par <strong>{meta.director.slice(0, 2).join(', ')}</strong></p> : null}
          {m.description && <p className="kt-desc">{m.description}</p>}
          {meta?.cast?.length ? <p className="kt-cast">Avec {meta.cast.slice(0, 4).join(', ')}</p> : null}
          <p className="kt-note">{frenchFirst(item.id) ? 'Version originale' : 'VO · sous-titres français'}</p>
        </div>
      </motion.article>
    </motion.div>
  );
}
