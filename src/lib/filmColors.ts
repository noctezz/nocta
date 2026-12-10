// L'appli aux couleurs du film : la fiche et le lecteur prennent la teinte dominante de l'image du
// film. Partout ailleurs, NOCTA garde son rouge. PC seulement.
import { useEffect, useState, type CSSProperties } from 'react';

const KEY = 'nocta-film-colors';
let memo: Record<string, FilmPalette | null> = (() => {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; }
})();
const remember = (url: string, p: FilmPalette | null) => {
  memo[url] = p;
  const keys = Object.keys(memo);
  if (keys.length > 400) memo = Object.fromEntries(keys.slice(-300).map((k) => [k, memo[k]]));
  try { localStorage.setItem(KEY, JSON.stringify(memo)); } catch { /* pas de stockage */ }
};

/** Couleurs du film d'après son image (null tant qu'elles ne sont pas connues, ou en noir et blanc) */
export function useFilmColors(url: string | undefined): FilmPalette | null {
  const [p, setP] = useState<FilmPalette | null>(() => (url && memo[url]) || null);
  useEffect(() => {
    if (!url || !window.nocta?.media.palette || window.nocta.platform === 'android') { setP(null); return; }
    if (url in memo) { setP(memo[url]); return; }
    let alive = true;
    window.nocta.media.palette(url).then((r) => { remember(url, r); if (alive) setP(r); }).catch(() => {});
    return () => { alive = false; };
  }, [url]);
  return p;
}

/** Variables CSS à poser sur un conteneur : tout ce qui y utilise l'accent prend la couleur du film */
export const filmVars = (p: FilmPalette | null): CSSProperties | undefined => (p
  ? ({ '--accent': p.accent, '--accent-2': p.accent2, '--film-glow': p.glow } as CSSProperties)
  : undefined);
