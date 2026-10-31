import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useProfile, useStore } from '../lib/store';
import { backdropOf } from '../lib/ui';
import { episodeTarget, nextUnwatched } from '../lib/autoplay';
import { WATCHED_RATIO } from '../lib/playback';
import type { Meta, MetaPreview, Video } from '../lib/types';
import { airedEpisodes, genresOf, roman, runtimeOf, seriesProgress, useMeta, type Kind } from './data';
import { playVO, resumeVO } from './play';

/** La fiche d'une œuvre, en plein écran */
export function Detail({ item, onClose }: { item: MetaPreview; onClose: () => void }) {
  const kind = item.type as Kind;
  const meta = useMeta(kind, item.id);
  const profile = useProfile();
  const [ready, setReady] = useState(false);
  const series = kind === 'series';
  const entry = profile?.progress[item.id];
  const prog = series ? seriesProgress(meta, profile) : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useStore.getState();
      if (e.key === 'Escape' && !st.player) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const seasons = useMemo(() => {
    const map = new Map<number, Video[]>();
    for (const v of meta ? airedEpisodes(meta) : []) {
      const s = v.season ?? 1;
      if (!map.has(s)) map.set(s, []);
      map.get(s)!.push(v);
    }
    return [...map.entries()].sort(([a], [b]) => a - b);
  }, [meta]);
  const next = meta && series ? nextUnwatched(meta, profile?.watched) : null;
  const [season, setSeason] = useState<number | null>(null);
  const shown = season ?? entry?.season ?? next?.season ?? seasons[0]?.[0] ?? 1;
  const episodes = seasons.find(([s]) => s === shown)?.[1] || [];

  const watch = () => {
    if (entry) return resumeVO(entry);
    if (!series) return playVO({ meta: item, type: 'movie', videoId: item.id });
    if (meta && next) return playVO({ ...episodeTarget(meta, next), meta: item, type: 'series' });
  };
  const label = entry
    ? entry.season ? `Reprendre  ·  S${entry.season} É${entry.episode}` : 'Reprendre'
    : series && next ? `Regarder  ·  S${next.season} É${next.episode ?? next.number}` : 'Regarder';

  const credits: [string, string][] = [
    [series ? 'Création' : 'Réalisation', (meta?.director || meta?.writer || []).slice(0, 2).join(', ')],
    ['Avec', (meta?.cast || []).slice(0, 4).join(', ')],
    ['Année', item.releaseInfo || ''],
    [series ? 'Épisodes' : 'Durée', series ? (prog ? `${prog.total} · ${prog.seasons} saison${prog.seasons > 1 ? 's' : ''}` : '') : runtimeOf(meta)],
    ['Genre', genresOf(meta).join(', ')],
  ];

  return (
    <motion.div className="vs-detail" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.45 }} data-nav-scope>
      <div className="vs-detail-art">
        <img src={backdropOf(item)} alt="" className={ready ? 'is-ready' : ''} onLoad={() => setReady(true)} />
      </div>
      <div className="vs-detail-veil" />
      <div className="vs-detail-fade" />
      <button className="vs-back" onClick={onClose} data-nav-back>Retour</button>

      <div className="vs-detail-body">
        <span className="vs-kicker">{series ? 'Série' : 'Film'}</span>
        <h1 className="vs-title vs-title-xl">{item.name}</h1>

        <div className="vs-actions">
          <button className="vs-btn vs-btn-solid" onClick={watch} disabled={series && !meta} data-nav-default>{label}</button>
          {prog && prog.seen > 0 && (
            <span className="vs-count">{prog.left ? `${prog.left} épisode${prog.left > 1 ? 's' : ''} restant${prog.left > 1 ? 's' : ''}` : 'Série vue en entier'}</span>
          )}
          {!series && entry && entry.duration > 0 && (
            <span className="vs-count">{Math.max(1, Math.round((entry.duration - entry.position) / 60))} min restantes</span>
          )}
        </div>

        {meta?.description && <p className="vs-synopsis vs-synopsis-full">{meta.description}</p>}

        <dl className="vs-credits">
          {credits.filter(([, v]) => v).map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>

        {series && (
          <section className="vs-episodes">
            {seasons.length > 1 && (
              <nav className="vs-seasons">
                {seasons.map(([s, eps]) => {
                  const all = eps.every((v) => profile?.watched?.[v.id]);
                  return (
                    <button key={s} className={`${s === shown ? 'is-on' : ''} ${all ? 'is-done' : ''}`} onClick={() => setSeason(s)}>
                      {roman(s)}
                    </button>
                  );
                })}
              </nav>
            )}
            {!meta && <p className="vs-quiet">Chargement des épisodes…</p>}
            <ol>
              {meta && episodes.map((v) => <Episode key={v.id} meta={meta} item={item} v={v} />)}
            </ol>
          </section>
        )}
      </div>
    </motion.div>
  );
}

function Episode({ meta, item, v }: { meta: Meta; item: MetaPreview; v: Video }) {
  const profile = useProfile();
  const setWatched = useStore((s) => s.setWatched);
  const entry = profile?.progress[item.id];
  const part = entry?.videoId === v.id && entry.duration > 0 ? entry.position / entry.duration : 0;
  const watched = !!profile?.watched?.[v.id] || part >= WATCHED_RATIO;
  const n = v.episode ?? v.number;
  const play = () => (entry?.videoId === v.id ? resumeVO(entry) : playVO({ ...episodeTarget(meta, v), meta: item, type: 'series' }));

  return (
    <li className={`vs-ep ${watched ? 'is-watched' : ''} ${part > 0 && !watched ? 'is-current' : ''}`}>
      <button className="vs-ep-main" onClick={play}>
        <span className="vs-ep-n">{String(n).padStart(2, '0')}</span>
        <span className="vs-ep-text">
          <strong>{v.title || v.name || `Épisode ${n}`}</strong>
          {(v.overview || v.description) && <small>{v.overview || v.description}</small>}
          {part > 0 && !watched && <span className="vs-ep-bar"><span style={{ width: `${part * 100}%` }} /></span>}
        </span>
      </button>
      <button
        className="vs-ep-mark"
        onClick={() => setWatched([v.id], !watched)}
        aria-label={watched ? 'Marquer comme non vu' : 'Marquer comme vu'}
        title={watched ? 'Vu · marquer comme non vu' : 'Marquer comme vu'}
      >
        {watched ? 'Vu' : '—'}
      </button>
    </li>
  );
}
