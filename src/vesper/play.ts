// Vesper : la lecture, sans choix à faire. Les sources sont classées (qualité, pas de 4K inutile),
// puis vérifiées une par une : la première dont une piste audio est dans la langue d'origine du
// titre (la VO) est lancée, avec les sous-titres français. Aucune VF.
import { getStreams } from '../lib/addons';
import { rankStreams } from '../lib/autoplay';
import { canCheck, checkLang, discard, type LangInfo } from '../lib/langCheck';
import { errMsg, resolveStream, streamToDesc } from '../lib/playback';
import { filterSources } from '../lib/sourcePolicy';
import { useStore } from '../lib/store';
import { useBusy } from '../lib/ui';
import type { MetaPreview, ProgressEntry, Stream } from '../lib/types';
import { pickOf, voCodes } from './titles';

export interface Target {
  meta: MetaPreview;
  type: 'movie' | 'series';
  videoId: string;
  season?: number;
  episode?: number;
  episodeTitle?: string;
}

/** La source contient-elle la VO ? true, false, ou null si on ne peut pas le savoir */
export function isVO(info: LangInfo | null, codes: string[]): boolean | null {
  if (!info) return null;
  if (!codes.length) return true; // film muet : n'importe quelle piste
  const langs = info.audioLangs?.filter((l) => !/^(und|unk|mis|zxx)$/.test(l));
  if (langs?.length) return langs.some((l) => codes.includes(l));
  if (codes.some((c) => /^(fr|fre|fra)$/.test(c))) return info.status === 'fr' ? true : info.status === 'nofr' ? false : null;
  return info.vo === true ? true : info.status === 'fr' && info.vo === false ? false : null;
}

const VERIFY_MAX = 6;
const VERIFY_MS = 30000;

/**
 * Prépare le titre pour la VO : la langue d'origine sert aussi au choix de la source de
 * l'épisode suivant (titres français : la piste française ; sinon : piste non française)
 */
function prefer(metaId: string, codes: string[]) {
  const french = codes.length > 0 && codes.every((c) => /^(fr|fre|fra)$/.test(c));
  useStore.getState().setLangPref(metaId, french ? 'vf' : 'vo');
}

/** Lance un film ou un épisode en VO */
export async function playVO(t: Target, startAt?: number) {
  const st = useStore.getState();
  const codes = voCodes(pickOf(t.meta.id));
  prefer(t.meta.id, codes);
  const signal = { cancelled: false };
  const busy = useBusy.getState();
  const base = { meta: t.meta, title: t.meta.name, subtitle: t.episodeTitle };
  busy.set({ ...base, status: 'Recherche des sources…' }, signal);
  try {
    const groups = await getStreams(st.addons, t.type, t.videoId);
    if (signal.cancelled) return;
    if (!groups.length) throw new Error('Aucun addon de sources : ajoute-en un dans Réglages → Addons.');
    const all = groups.flatMap((g) => g.streams).filter((s) => s.url && !s.externalUrl && !s.ytId);
    if (!all.length) throw new Error('Aucune source disponible pour le moment. Réessaie un peu plus tard.');
    const ranked = rankStreams(filterSources(all.map((stream) => ({ stream })), t.meta.id).kept, t.meta.id).map((r) => r.stream);

    // Vérification de la VO, une source après l'autre
    let chosen: Stream | null = null;
    const unsure: Stream[] = [];
    const candidates = ranked.filter(canCheck).slice(0, VERIFY_MAX);
    const deadline = Date.now() + VERIFY_MS;
    for (let i = 0; i < candidates.length && !chosen; i++) {
      const left = deadline - Date.now();
      if (left <= 0) break;
      busy.set({ ...base, status: candidates.length > 1 ? `Vérification de la VO · source ${i + 1} sur ${candidates.length}` : 'Vérification de la VO…' });
      const info = await Promise.race([checkLang(candidates[i]), new Promise<null>((r) => setTimeout(() => r(null), left))]);
      if (signal.cancelled) return;
      const vo = isVO(info, codes);
      if (vo === true) chosen = candidates[i];
      else if (vo === false) discard(candidates[i]);
      else unsure.push(candidates[i]);
    }
    if (!chosen) {
      chosen = unsure[0] || ranked[0];
      if (candidates.length) st.toast('VO non confirmée dans les sources : lancement de la meilleure disponible');
    }
    unsure.filter((s) => s !== chosen).forEach(discard);

    const desc = streamToDesc(chosen);
    const src = await resolveStream(desc, { season: t.season, episode: t.episode }, undefined, signal);
    if (signal.cancelled) return;
    busy.set({ ...base, status: 'Lancement…' });
    st.play({
      src, title: t.meta.name, subtitle: t.episodeTitle, meta: t.meta, type: t.type, videoId: t.videoId,
      season: t.season, episode: t.episode, stream: desc, startAt, alang: codes.length ? codes.join(',') : undefined,
    });
  } catch (e) {
    if (!signal.cancelled) st.toast(errMsg(e), 'error');
    busy.set(null, null);
  }
}

/** Reprend une lecture là où elle s'était arrêtée (même source si elle répond encore) */
export async function resumeVO(entry: ProgressEntry) {
  const st = useStore.getState();
  const type = entry.meta.type === 'series' ? 'series' : 'movie';
  const target: Target = { meta: entry.meta, type, videoId: entry.videoId, season: entry.season, episode: entry.episode, episodeTitle: entry.episodeTitle };
  if (!entry.stream) return playVO(target);
  const codes = voCodes(pickOf(entry.meta.id));
  prefer(entry.meta.id, codes);
  const signal = { cancelled: false };
  const busy = useBusy.getState();
  busy.set({ meta: entry.meta, title: entry.meta.name, subtitle: entry.episodeTitle, status: 'Reprise…' }, signal);
  try {
    const src = await resolveStream(entry.stream, { season: entry.season, episode: entry.episode }, undefined, signal);
    if (signal.cancelled) return;
    st.play({
      src, title: entry.meta.name, subtitle: entry.episodeTitle, meta: entry.meta, type, videoId: entry.videoId,
      season: entry.season, episode: entry.episode, stream: entry.stream, startAt: entry.position,
      alang: codes.length ? codes.join(',') : undefined,
    });
  } catch {
    // Lien expiré : on cherche de nouveau une source en VO, à la même position
    busy.set(null, null);
    if (!signal.cancelled) return playVO(target, entry.position);
  }
}
