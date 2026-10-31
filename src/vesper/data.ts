// Vesper : titres de la sélection, fiches détaillées (mises en cache) et mises en forme
import { useEffect, useState } from 'react';
import { GENRE_FR, getMeta } from '../lib/addons';
import { useStore } from '../lib/store';
import type { Meta, MetaPreview, Profile, Video } from '../lib/types';
import { FILMS, SERIES, type Pick } from './titles';
import { sortedEpisodes } from '../lib/playback';

export type Kind = 'movie' | 'series';

/** Un titre de la sélection, prêt à afficher (images tirées de son identifiant IMDb) */
export const itemOf = (p: Pick, type: Kind): MetaPreview => ({ id: p[0], type, name: p[1], releaseInfo: String(p[2]) });

export const SELECTION: Record<Kind, MetaPreview[]> = {
  movie: FILMS.map((p) => itemOf(p, 'movie')),
  series: SERIES.map((p) => itemOf(p, 'series')),
};

// ---------- Fiches complètes ----------
const KEY = 'vesper-meta';
const TTL = 7 * 24 * 3600 * 1000;
let saved: Record<string, { m: Meta; at: number }> = (() => {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
})();
const inflight = new Map<string, Promise<Meta | null>>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;

function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    // Les épisodes prennent de la place : seuls les films et le haut des fiches sont gardés
    const slim = Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, { at: v.at, m: { ...v.m, videos: v.m.type === 'series' ? v.m.videos : undefined } }]));
    try { localStorage.setItem(KEY, JSON.stringify(slim)); } catch { saved = {}; }
  }, 800);
}

/** Fiche complète d'un titre (résumé, durée, réalisation, épisodes) */
export function loadMeta(type: Kind, id: string): Promise<Meta | null> {
  const hit = saved[id];
  if (hit && Date.now() - hit.at < TTL) return Promise.resolve(hit.m);
  if (inflight.has(id)) return inflight.get(id)!;
  const job = getMeta(useStore.getState().addons, type, id)
    .then((m) => {
      if (m) { saved[id] = { m, at: Date.now() }; persist(); }
      return m;
    })
    .catch(() => (hit ? hit.m : null))
    .finally(() => inflight.delete(id));
  inflight.set(id, job);
  return job;
}

export function useMeta(type: Kind, id: string | undefined) {
  const [meta, setMeta] = useState<Meta | null>(() => (id && saved[id] ? saved[id].m : null));
  useEffect(() => {
    if (!id) return;
    let alive = true;
    setMeta(saved[id]?.m || null);
    loadMeta(type, id).then((m) => { if (alive && m) setMeta(m); });
    return () => { alive = false; };
  }, [type, id]);
  return meta;
}

// ---------- Mises en forme ----------
export const genresOf = (m: MetaPreview | null) => (m?.genres || []).slice(0, 3).map((g) => GENRE_FR[g] || g);

/** « 2 h 08 » */
export function runtimeOf(m: MetaPreview | null) {
  const n = parseInt(m?.runtime || '', 10);
  if (!n) return '';
  return n >= 60 ? `${Math.floor(n / 60)} h ${String(n % 60).padStart(2, '0')}` : `${n} min`;
}

/** Saisons → chiffres romains (I, II, III…) */
export function roman(n: number) {
  const r: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  for (const [v, s] of r) while (n >= v) { out += s; n -= v; }
  return out;
}

/** Épisodes d'une série (hors bonus), déjà diffusés */
export function airedEpisodes(meta: Meta): Video[] {
  const now = Date.now();
  return sortedEpisodes(meta).filter((v) => (v.season ?? 1) > 0 && (!v.released || new Date(v.released).getTime() <= now));
}

/** Suivi d'une série : épisodes vus et restants */
export function seriesProgress(meta: Meta | null, profile: Profile | null) {
  if (!meta) return null;
  const eps = airedEpisodes(meta);
  const seen = eps.filter((v) => profile?.watched?.[v.id]).length;
  return { total: eps.length, seen, left: eps.length - seen, seasons: new Set(eps.map((v) => v.season)).size };
}

/** Initiale d'un profil */
export const initialOf = (name: string) => (name.trim()[0] || '·').toUpperCase();
