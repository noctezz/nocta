import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useProfile, useStore } from '../lib/store';
import { backdropOf, posterOf } from '../lib/ui';
import type { MetaPreview, ProgressEntry } from '../lib/types';
import { genresOf, runtimeOf, SELECTION, seriesProgress, useMeta, type Kind } from './data';
import { playVO, resumeVO } from './play';
import { imdbPoster } from './posters';
import { nextUnwatched, episodeTarget } from '../lib/autoplay';

const FOCUS_KEY = 'vesper-focus';

/** Accueil : une œuvre à la fois, en grand ; la sélection en bas, en noir et blanc */
export function Home({ kind, onOpen }: { kind: Kind; onOpen: (m: MetaPreview) => void }) {
  const list = SELECTION[kind];
  const [index, setIndex] = useState(() => {
    try { return Math.min(list.length - 1, Number(JSON.parse(localStorage.getItem(FOCUS_KEY) || '{}')[kind]) || 0); } catch { return 0; }
  });
  const current = list[index] || list[0];
  const meta = useMeta(kind, current.id);
  const profile = useProfile();
  const strip = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(FOCUS_KEY) || '{}');
      localStorage.setItem(FOCUS_KEY, JSON.stringify({ ...saved, [kind]: index }));
    } catch { /* pas de stockage */ }
  }, [kind, index]);

  // La rangée se place sur l'œuvre retenue (au retour sur l'accueil)
  useEffect(() => {
    const el = strip.current?.children[index] as HTMLElement | undefined;
    el?.scrollIntoView({ inline: 'center', block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  const resume = useMemo(
    () => Object.values(profile?.progress || {}).filter((e) => e.meta.type === kind).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 3),
    [profile?.progress, kind],
  );

  const entry = profile?.progress[current.id];
  const prog = kind === 'series' ? seriesProgress(meta, profile) : null;
  const watch = async () => {
    if (entry) return resumeVO(entry);
    if (kind === 'movie') return playVO({ meta: current, type: 'movie', videoId: current.id });
    const full = meta;
    const v = full ? nextUnwatched(full, profile?.watched) : null;
    if (!full || !v) return onOpen(current);
    const t = episodeTarget(full, v);
    return playVO({ ...t, meta: current, type: 'series' });
  };

  const detailLine = kind === 'movie'
    ? [meta?.director?.slice(0, 2).join(', ')].filter(Boolean)
    : [prog ? `${prog.seasons} saison${prog.seasons > 1 ? 's' : ''}` : '', prog && prog.seen ? (prog.left ? `${prog.left} épisode${prog.left > 1 ? 's' : ''} restant${prog.left > 1 ? 's' : ''}` : 'Vue en entier') : ''].filter(Boolean);

  return (
    <div className="vs-home">
      <AnimatePresence initial={false}>
        <motion.div
          key={current.id}
          className="vs-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1.1, ease: [0.3, 0, 0.2, 1] }}
        >
          <img src={backdropOf(current)} alt="" />
        </motion.div>
      </AnimatePresence>
      <div className="vs-veil" />

      <section className="vs-hero">
        <AnimatePresence mode="wait">
          <motion.div
            key={current.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6, ease: [0.3, 0, 0.2, 1] }}
          >
            {detailLine.length > 0 && <span className="vs-kicker">{detailLine.join('   ·   ')}</span>}
            <h1 className="vs-title">{current.name}</h1>
            <p className="vs-meta">{[current.releaseInfo, runtimeOf(meta), ...genresOf(meta)].filter(Boolean).join('   ·   ')}</p>
            {meta?.description && <p className="vs-synopsis">{meta.description}</p>}
          </motion.div>
        </AnimatePresence>
        <div className="vs-actions">
          <button className="vs-btn vs-btn-solid" onClick={watch} data-nav-default>
            {entry ? (entry.season ? `Reprendre  ·  S${entry.season} É${entry.episode}` : 'Reprendre') : 'Regarder'}
          </button>
          <button className="vs-btn vs-btn-line" onClick={() => onOpen(current)}>La fiche</button>
        </div>
      </section>

      <footer className="vs-gallery">
        {resume.length > 0 && <Resume entries={resume} />}
        <div
          className="vs-strip"
          ref={strip}
          onWheel={(e) => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) strip.current?.scrollBy({ left: e.deltaY });
          }}
        >
          {list.map((m, i) => (
            <Poster
              key={m.id}
              m={m}
              active={i === index}
              onFocus={() => setIndex(i)}
              onHover={() => { clearTimeout(hoverTimer.current); hoverTimer.current = setTimeout(() => setIndex(i), 140); }}
              onLeave={() => clearTimeout(hoverTimer.current)}
              onOpen={() => { setIndex(i); onOpen(m); }}
            />
          ))}
        </div>
      </footer>
    </div>
  );
}

function Poster({ m, active, onFocus, onHover, onLeave, onOpen }: {
  m: MetaPreview; active: boolean; onFocus: () => void; onHover: () => void; onLeave: () => void; onOpen: () => void;
}) {
  // Affiche IMDb d'abord ; metahub en secours, puis le titre seul
  const [step, setStep] = useState(0);
  const src = [imdbPoster(m.id), posterOf(m)].filter(Boolean)[step];
  return (
    <button
      className={`vs-poster ${active ? 'is-active' : ''}`}
      onFocus={onFocus}
      onMouseEnter={onHover}
      onMouseLeave={onLeave}
      onClick={onOpen}
      aria-label={m.name}
    >
      {src ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setStep((n) => n + 1)} /> : <span>{m.name}</span>}
    </button>
  );
}

/** « Reprendre » : une seule ligne, discrète */
function Resume({ entries }: { entries: ProgressEntry[] }) {
  const removeProgress = useStore((s) => s.removeProgress);
  return (
    <div className="vs-resume">
      <span className="vs-resume-label">Reprendre</span>
      {entries.map((e) => {
        const left = e.duration ? Math.max(1, Math.round((e.duration - e.position) / 60)) : 0;
        return (
          <span key={e.meta.id} className="vs-resume-item">
            <button onClick={() => resumeVO(e)}>
              {e.meta.name}
              <em>{[e.season ? `S${e.season} É${e.episode}` : '', left ? `${left} min` : ''].filter(Boolean).join(' · ')}</em>
            </button>
            {/* Retirer de « Reprendre » (la progression des épisodes vus est gardée) */}
            <button className="vs-resume-x" onClick={() => removeProgress(e.meta.id)} aria-label={`Retirer ${e.meta.name} de Reprendre`} title="Retirer de Reprendre">×</button>
          </span>
        );
      })}
    </div>
  );
}
