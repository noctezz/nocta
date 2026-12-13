// KinoteK : la lecture, sans choix à faire. Un clic lance le film en VO avec des sous-titres
// français : la même règle que NOCTA (une source doit avoir la VO et des sous-titres français,
// intégrés au fichier ou trouvés sur OpenSubtitles puis synchronisés). Les sources sont vérifiées
// une par une, et la première qui convient est lancée. Rien à choisir, rien à afficher.
import { getStreams } from '../lib/addons';
import { pickVerified, rankStreams } from '../lib/autoplay';
import { errMsg, resolveStream, streamToDesc } from '../lib/playback';
import { filterSources } from '../lib/sourcePolicy';
import { useStore } from '../lib/store';
import { useBusy } from '../lib/ui';
import type { MetaPreview, ProgressEntry, Stream } from '../lib/types';

/** Sources déjà essayées sans succès pour un film (pour « Essayer une autre source ») */
const tried = new Map<string, Set<string>>();

/** Lance un film en VO avec sous-titres français */
export async function playFilm(meta: MetaPreview, startAt?: number, skipTried = false) {
  const st = useStore.getState();
  st.setLangPref(meta.id, 'vo');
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

    // VO + sous-titres français, vérifiés une source après l'autre
    const chosen: Stream = (await pickVerified(ranked, 'vo', (status) => busy.set({ ...base, status }), signal, { quiet: true, type: 'movie', videoId: meta.id })) || ranked[0];
    if (signal.cancelled) return;
    if (chosen.url) { done.add(chosen.url); tried.set(meta.id, done); }

    const desc = streamToDesc(chosen);
    const src = await resolveStream(desc, {}, undefined, signal);
    if (signal.cancelled) return;
    busy.set({ ...base, status: 'Lancement…' });
    st.play({ src, title: meta.name, meta, type: 'movie', videoId: meta.id, stream: desc, startAt });
  } catch (e) {
    if (!signal.cancelled) st.toast(errMsg(e), 'error');
    busy.set(null, null);
  }
}

/** Reprend un film là où il s'était arrêté (même source si elle répond encore) */
export async function resumeFilm(entry: ProgressEntry) {
  const st = useStore.getState();
  if (!entry.stream) return playFilm(entry.meta, entry.position);
  st.setLangPref(entry.meta.id, 'vo');
  const signal = { cancelled: false };
  const busy = useBusy.getState();
  busy.set({ meta: entry.meta, title: entry.meta.name, status: 'Reprise…' }, signal);
  try {
    const src = await resolveStream(entry.stream, {}, undefined, signal);
    if (signal.cancelled) return;
    st.play({ src, title: entry.meta.name, meta: entry.meta, type: 'movie', videoId: entry.meta.id, stream: entry.stream, startAt: entry.position });
  } catch {
    // Lien expiré : une nouvelle source en VO, à la même position
    busy.set(null, null);
    if (!signal.cancelled) return playFilm(entry.meta, entry.position);
  }
}
