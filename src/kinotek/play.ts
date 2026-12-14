// KinoteK : la lecture, sans choix à faire. Un clic lance le film dans sa langue originale :
// - film français (ou en français) : la piste française, sans sous-titres ;
// - sinon : la piste originale, avec des sous-titres français (intégrés au fichier, ou trouvés
//   sur OpenSubtitles puis synchronisés par le lecteur, qui passe au suivant s'ils sont décalés).
// Les sources sont classées (la 4K d'abord, sinon la 1080p), puis vérifiées une par une : la
// première qui a la bonne langue est retenue. Pour un film qui n'est pas en français, il faut en
// plus un sous-titre français CONFIRMÉ synchronisé avec ce fichier (vérifié avant le lancement) ;
// sinon, on passe à la source suivante. Le lecteur retrouve ensuite le même résultat, en mémoire.
import { getStreams, getSubtitles } from '../lib/addons';
import { rankStreams } from '../lib/autoplay';
import { canCheck, checkLang, discard, ensureOnlineFrSubs, lacksFrSubs, type LangInfo } from '../lib/langCheck';
import { errMsg, resolveStream, streamToDesc } from '../lib/playback';
import { filterSources } from '../lib/sourcePolicy';
import { useStore } from '../lib/store';
import { useBusy } from '../lib/ui';
import type { MetaPreview, ProgressEntry, Stream } from '../lib/types';

type SubtitleTrack = Awaited<ReturnType<typeof getSubtitles>>[number];
import { audioOf, frenchFirst, isFrench, originalLangs } from './lang';

const VERIFY_MAX = 6;
const VERIFY_MS = 35000;
/** Sources dont on vérifie la synchronisation des sous-titres (chacune prend quelques secondes) */
const SYNC_SOURCES = 3;
/** Sous-titres essayés par source : les mêmes que le lecteur (les 5 premiers) */
const SYNC_SUBS = 5;

/** Sources déjà essayées pour un film (pour « Essayer une autre source ») */
const tried = new Map<string, Set<string>>();

type Verdict = { ok: boolean | null; french: boolean; needSync?: boolean };

/** La source a-t-elle la langue originale (et des sous-titres français si le film n'est pas en français) ? */
function verdict(info: LangInfo | null, codes: string[], videoId: string): Verdict {
  if (!info) return { ok: null, french: false };
  const frOriginal = codes.some(isFrench);
  const langs = audioOf(info.audioLangs);
  const matched = langs.filter((l) => codes.includes(l));
  let vo: boolean | null;
  if (langs.length) vo = matched.length > 0;
  else if (frOriginal && info.status === 'fr') vo = true;
  else vo = null;
  if (vo !== true) return { ok: vo, french: false };
  // En français d'origine : pas besoin de sous-titres
  const french = frOriginal && (matched.length ? matched.every(isFrench) : true);
  if (french) return { ok: true, french: true };
  // Sous-titres français dans le fichier : faits pour lui, rien à recaler
  if (info.frSubs) return { ok: true, french: false };
  return { ok: !lacksFrSubs(info, videoId), french: false, needSync: true };
}

/**
 * Un sous-titre français se cale-t-il sur ce fichier ? Les mêmes sous-titres et le même ordre que le
 * lecteur : le résultat (gardé en mémoire par l'appli) sera réutilisé tel quel à la lecture.
 */
async function subsSynced(src: string, subs: SubtitleTrack[], signal: { cancelled: boolean }): Promise<boolean> {
  const sync = window.nocta?.player?.subsync;
  if (!sync) return true;
  for (const s of subs.slice(0, SYNC_SUBS)) {
    const r = await sync({ src, url: s.url, duration: 0 }).catch(() => null);
    if (signal.cancelled) return false;
    if (r?.status === 'synced' || r?.status === 'ok') return true;
  }
  return false;
}

/** Prépare le lecteur pour la langue choisie (piste audio et sous-titres) */
function setLanguage(metaId: string, french: boolean) {
  useStore.getState().setLangPref(metaId, french ? 'vf' : 'vo');
}

/** Pistes audio à choisir en priorité dans le lecteur */
function alangOf(codes: string[], french: boolean) {
  const list = french ? codes.filter(isFrench) : codes.filter((c) => !isFrench(c));
  return (list.length ? list : codes).join(',');
}

/** Lance un film dans sa langue originale */
export async function playFilm(meta: MetaPreview, startAt?: number, skipTried = false) {
  const st = useStore.getState();
  const codes = originalLangs(meta.id);
  setLanguage(meta.id, frenchFirst(meta.id));
  const signal = { cancelled: false };
  const busy = useBusy.getState();
  const base = { meta, title: meta.name };
  busy.set({ ...base, status: 'Recherche des sources…' }, signal);
  try {
    const groups = await getStreams(st.addons, 'movie', meta.id);
    if (signal.cancelled) return;
    if (!groups.length) throw new Error('Aucun addon de sources : ajoute-en un dans les réglages (roue en haut à droite).');
    const done = tried.get(meta.id) || new Set<string>();
    let all = groups.flatMap((g) => g.streams).filter((s) => s.url && !s.externalUrl && !s.ytId);
    if (skipTried && all.some((s) => !done.has(s.url!))) all = all.filter((s) => !done.has(s.url!));
    if (!all.length) throw new Error('Aucune source disponible pour ce film pour le moment.');
    const rows = filterSources(all.map((stream) => ({ stream })), meta.id, { videoId: meta.id }).kept;
    const ranked = rankStreams(rows, meta.id).map((r) => r.stream);

    // Sous-titres français en ligne pour ce film (les mêmes que le lecteur proposera)
    await ensureOnlineFrSubs('movie', meta.id);
    const frSubs = (await getSubtitles(st.addons, 'movie', meta.id).catch(() => [])).filter((x) => /^(fr|fre|fra)/i.test(x.lang));
    if (signal.cancelled) return;

    let chosen: Stream | null = null;
    let chosenSrc: string | null = null;
    let french = frenchFirst(meta.id);
    let fallback: { s: Stream; french: boolean } | null = null;
    const unsure: Stream[] = [];
    const rejected = new Set<Stream>();
    const candidates = ranked.filter(canCheck).slice(0, VERIFY_MAX);
    const deadline = Date.now() + VERIFY_MS;
    let synced = 0;
    for (let i = 0; i < candidates.length && !chosen; i++) {
      const left = deadline - Date.now();
      if (left <= 0 && !fallback) break;
      const n = candidates.length > 1 ? ` · source ${i + 1} sur ${candidates.length}` : '';
      busy.set({ ...base, status: `Vérification de la VO${n}` });
      const info = await Promise.race([checkLang(candidates[i]), new Promise<null>((r) => setTimeout(() => r(null), Math.max(left, 8000)))]);
      if (signal.cancelled) return;
      const v = verdict(info, codes, meta.id);
      if (v.ok === false) { rejected.add(candidates[i]); discard(candidates[i]); continue; }
      if (v.ok !== true) { unsure.push(candidates[i]); continue; }
      if (!v.needSync || !frSubs.length) { chosen = candidates[i]; french = v.french; break; }
      // VO sans sous-titres dans le fichier : un sous-titre en ligne doit se caler dessus
      if (synced >= SYNC_SOURCES) { if (!fallback) fallback = { s: candidates[i], french: v.french }; continue; }
      synced++;
      busy.set({ ...base, status: `Synchronisation des sous-titres${n}` });
      try {
        const src = await resolveStream(streamToDesc(candidates[i]), {}, undefined, signal);
        if (signal.cancelled) return;
        if (await subsSynced(src, frSubs, signal)) { chosen = candidates[i]; chosenSrc = src; french = v.french; break; }
        if (signal.cancelled) return;
      } catch { /* source injoignable : la suivante */ }
      if (!fallback) fallback = { s: candidates[i], french: v.french };
    }
    if (!chosen && fallback) {
      chosen = fallback.s; french = fallback.french;
      st.toast('Aucun sous-titre français ne se cale parfaitement : lancement avec le plus proche');
    }
    if (!chosen) chosen = unsure[0] || ranked.find((s) => !rejected.has(s)) || ranked[0];
    unsure.filter((s) => s !== chosen).forEach(discard);
    if (chosen.url) { done.add(chosen.url); tried.set(meta.id, done); }
    setLanguage(meta.id, french);

    const desc = streamToDesc(chosen);
    const src = chosenSrc || await resolveStream(desc, {}, undefined, signal);
    if (signal.cancelled) return;
    busy.set({ ...base, status: 'Lancement…' });
    st.play({ src, title: meta.name, meta, type: 'movie', videoId: meta.id, stream: desc, startAt, alang: alangOf(codes, french) });
  } catch (e) {
    if (!signal.cancelled) st.toast(errMsg(e), 'error');
    busy.set(null, null);
  }
}

/** Reprend un film là où il s'était arrêté (même source si elle répond encore) */
export async function resumeFilm(entry: ProgressEntry) {
  const st = useStore.getState();
  if (!entry.stream) return playFilm(entry.meta, entry.position);
  const codes = originalLangs(entry.meta.id);
  const pref = st.profiles.find((p) => p.id === st.activeProfileId)?.langPrefs?.[entry.meta.id];
  const french = pref ? pref === 'vf' : frenchFirst(entry.meta.id);
  setLanguage(entry.meta.id, french);
  const signal = { cancelled: false };
  const busy = useBusy.getState();
  busy.set({ meta: entry.meta, title: entry.meta.name, status: 'Reprise…' }, signal);
  try {
    const src = await resolveStream(entry.stream, {}, undefined, signal);
    if (signal.cancelled) return;
    st.play({ src, title: entry.meta.name, meta: entry.meta, type: 'movie', videoId: entry.meta.id, stream: entry.stream, startAt: entry.position, alang: alangOf(codes, french) });
  } catch {
    // Lien expiré : une nouvelle source dans la langue originale, à la même position
    busy.set(null, null);
    if (!signal.cancelled) return playFilm(entry.meta, entry.position);
  }
}
