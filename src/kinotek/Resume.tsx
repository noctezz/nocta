import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useProfile, useStore } from '../lib/store';
import type { ProgressEntry } from '../lib/types';
import { backdrop } from './Library';
import { resumeFilm } from './play';

const left = (e: ProgressEntry) => {
  const m = Math.max(1, Math.round((e.duration - e.position) / 60));
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} restantes` : `${m} min restantes`;
};

/**
 * Reprendre, discrètement : une petite icône ronde dans l'en-tête (seulement s'il y a un film en
 * cours), entourée de la progression du dernier film. Au clic, les films commencés.
 */
export function ResumeButton() {
  const profile = useProfile();
  const removeProgress = useStore((s) => s.removeProgress);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const list = useMemo(() => Object.values(profile?.progress || {})
    .filter((e) => e.meta?.type === 'movie' && e.duration > 0 && e.position > 60 && e.position < e.duration * 0.95)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 5), [profile?.progress]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', key); };
  }, [open]);

  useEffect(() => { if (!list.length) setOpen(false); }, [list.length]);
  if (!list.length) return null;

  const pct = Math.min(1, list[0].position / list[0].duration);
  const R = 15.5;
  const C = 2 * Math.PI * R;

  return (
    <div className="kt-resume" ref={ref}>
      <button className={`kt-resume-btn ${open ? 'is-on' : ''}`} onClick={() => setOpen((v) => !v)} aria-label="Reprendre un film" title="Reprendre">
        <svg viewBox="0 0 36 36" width="36" height="36" aria-hidden>
          <circle cx="18" cy="18" r={R} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="2" />
          <circle cx="18" cy="18" r={R} fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round"
            strokeDasharray={C} strokeDashoffset={C * (1 - pct)} transform="rotate(-90 18 18)" />
          <path d="M15 12.6v10.8l8.6-5.4z" fill="currentColor" />
        </svg>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="kt-resume-pop"
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <p className="kt-resume-head">Reprendre</p>
            <ul>
              {list.map((e) => (
                <li key={e.meta.id}>
                  <button className="kt-resume-item" onClick={() => { setOpen(false); void resumeFilm(e); }}>
                    <span className="kt-resume-thumb">
                      <img src={backdrop(e.meta.id)} alt="" draggable={false} />
                      <span className="kt-resume-bar"><span style={{ width: `${Math.min(100, (e.position / e.duration) * 100)}%` }} /></span>
                    </span>
                    <span className="kt-resume-text">
                      <strong>{e.meta.name}</strong>
                      <small>{left(e)}</small>
                    </span>
                  </button>
                  <button className="kt-resume-x" onClick={() => removeProgress(e.meta.id)} aria-label={`Retirer ${e.meta.name}`} title="Retirer">
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
                  </button>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
