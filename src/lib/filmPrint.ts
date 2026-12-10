// Empreinte du film : la couleur moyenne de chaque image vue, mise bout à bout dans l'ordre du film.
// Les images viennent du lecteur (planches) : seules les parties réellement regardées ont une couleur.

export type PrintData = { duration: number; colors: [number, number, number, number][] };
type Rgb = [number, number, number];

/** Un peu plus de couleur : une moyenne d'image tire vite vers le gris-brun */
function vivid([r, g, b]: Rgb): Rgb {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const boost = 1.3;
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(l + (c - l) * boost)));
  return [f(r), f(g), f(b)];
}

/** Bandes régulières le long du film : couleur moyenne de chaque bande, ou null si elle n'a pas été vue */
export function stripes(data: PrintData, count = 240): (Rgb | null)[] {
  const end = Math.max(data.duration || 0, (data.colors[data.colors.length - 1]?.[0] || 0) + 12);
  const sums = Array.from({ length: count }, () => [0, 0, 0, 0]);
  for (const [t, r, g, b] of data.colors) {
    const k = Math.min(count - 1, Math.floor((t / end) * count));
    sums[k][0] += r; sums[k][1] += g; sums[k][2] += b; sums[k][3]++;
  }
  // Une bande sans image mais entourée de bandes vues (12 s entre deux images) reprend sa voisine
  const out: (Rgb | null)[] = sums.map((s) => (s[3] ? vivid([s[0] / s[3], s[1] / s[3], s[2] / s[3]]) : null));
  for (let k = 1; k < count - 1; k++) if (!out[k] && out[k - 1] && out[k + 1]) out[k] = out[k - 1];
  return out;
}

/** Part du film vue, en pourcentage */
export const seenShare = (s: (Rgb | null)[]) => Math.round((s.filter(Boolean).length / (s.length || 1)) * 100);

/** Dégradé CSS à bandes nettes ; `unseen` pour les parties pas encore vues */
export function printGradient(s: (Rgb | null)[], unseen: string): string {
  const stops: string[] = [];
  let i = 0;
  while (i < s.length) {
    let j = i;
    const c = s[i];
    const key = c ? c.join(',') : '';
    while (j + 1 < s.length && (s[j + 1] ? s[j + 1]!.join(',') : '') === key) j++;
    const color = c ? `rgb(${c[0]}, ${c[1]}, ${c[2]})` : unseen;
    stops.push(`${color} ${((i / s.length) * 100).toFixed(3)}% ${(((j + 1) / s.length) * 100).toFixed(3)}%`);
    i = j + 1;
  }
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}
