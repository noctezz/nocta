// KinoteK : la lecture, sans choix à faire. Un clic lance le film dans sa langue originale :
// - film français (ou en français) : la piste française, sans sous-titres ;
// - sinon : la piste originale, avec des sous-titres français (intégrés au fichier, ou trouvés
//   sur OpenSubtitles puis synchronisés par le lecteur, qui passe au suivant s'ils sont décalés).
// Les sources sont classées (la 4K d'abord, sinon la 1080p), puis vérifiées une par une : la
// première qui a la bonne langue (et des sous-titres français si besoin) est lancée.
import { getStreams } from '../lib/addons';
import { rankStreams } from '../lib/autoplay';
import { canCheck, checkLang, discard, ensureOnlineFrSubs, lacksFrSubs, type LangInfo } from '../lib/langCheck';
import { errMsg, resolveStream, streamToDesc } from '../lib/playback';
import { filterSources } from '../lib/sourcePolicy';
import { useStore } from '../lib/store';
import { useBusy } from '../lib/ui';
import type { MetaPreview, ProgressEntry, Stream } from '../lib/types';
import { audioOf, frenchFirst, isFrench, originalLangs } from './lang';

const VERIFY_MAX = 6;
const VERIFY_MS = 35000;

/** Sources déjà essayées pour un film (pour « Essayer une autre source ») */
const tried = new Map<string, Set<string>>();

type Verdict = { ok: boolean | null; french: boolean };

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
  return { ok: !lacksFrSubs(info, videoId), french: false };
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

    // Sous-titres français en ligne pour ce film ? (sinon, il les faut dans le fichier)
    await ensureOnlineFrSubs('movie', meta.id);
    if (signal.cancelled) return;

    let chosen: Stream | null = null;
    let french = frenchFirst(meta.id);
    const unsure: Stream[] = [];
    const rejected = new Set<Stream>();
    const candidates = ranked.filter(canCheck).slice(0, VERIFY_MAX);
    const deadline = Date.now() + VERIFY_MS;
    for (let i = 0; i < candidates.length && !chosen; i++) {
      const left = deadline - Date.now();
      if (left <= 0) break;
      busy.set({ ...base, status: candidates.length > 1 ? `Vérification de la VO · source ${i + 1} sur ${candidates.length}` : 'Vérification de la VO…' });
      const info = await Promise.race([checkLang(candidates[i]), new Promise<null>((r) => setTimeout(() => r(null), left))]);
      if (signal.cancelled) return;
      const v = verdict(info, codes, meta.id);
      if (v.ok === true) { chosen = candidates[i]; french = v.french; }
      else if (v.ok === false) { rejected.add(candidates[i]); discard(candidates[i]); }
      else unsure.push(candidates[i]);
    }
    if (!chosen) chosen = unsure[0] || ranked.find((s) => !rejected.has(s)) || ranked[0];
    unsure.filter((s) => s !== chosen).forEach(discard);
    if (chosen.url) { done.add(chosen.url); tried.set(meta.id, done); }
    setLanguage(meta.id, french);

    const desc = streamToDesc(chosen);
    const src = await resolveStream(desc, {}, undefined, signal);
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
