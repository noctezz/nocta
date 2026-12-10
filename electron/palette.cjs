// Couleurs d'un film : à partir de son image de fond (ou de son affiche), la teinte dominante la plus
// vive, rendue lisible (assez saturée, ni trop sombre ni trop claire) pour habiller la fiche et le
// lecteur. null si l'image est presque en noir et blanc : NOCTA garde alors son rouge.
const { nativeImage } = require('electron');

const cache = new Map();

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

const hsl = (h, s, l) => `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;

async function palette(url) {
  if (!url || !/^https?:/i.test(url)) return null;
  if (cache.has(url)) return cache.get(url);
  const job = (async () => {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'NOCTA' } });
    if (!res.ok) return null;
    const img = nativeImage.createFromBuffer(Buffer.from(await res.arrayBuffer()));
    if (img.isEmpty()) return null;
    const bmp = img.resize({ width: 64, height: 36, quality: 'good' }).toBitmap(); // BGRA
    // Histogramme des teintes (36 cases de 10°), pondéré par la saturation et la luminosité
    const bins = new Float64Array(36);
    let total = 0;
    for (let i = 0; i < bmp.length; i += 4) {
      const [h, s, l] = rgbToHsl(bmp[i + 2], bmp[i + 1], bmp[i]);
      if (l < 0.12 || l > 0.92 || s < 0.22) continue;
      const w = s * s * (1 - Math.abs(l - 0.5) * 1.4);
      bins[Math.floor(h / 10) % 36] += w;
      total += w;
    }
    // Presque en noir et blanc : pas de couleur
    if (total < bmp.length / 4 * 0.035) return null;
    let best = 0;
    for (let k = 0; k < 36; k++) {
      const v = bins[k] + 0.5 * (bins[(k + 35) % 36] + bins[(k + 1) % 36]);
      const b = bins[best] + 0.5 * (bins[(best + 35) % 36] + bins[(best + 1) % 36]);
      if (v > b) best = k;
    }
    const hue = best * 10 + 5;
    // Lisible sur fond sombre : les jaunes et verts un peu plus foncés, les bleus un peu plus clairs
    const l = hue >= 45 && hue <= 170 ? 0.5 : hue > 190 && hue < 280 ? 0.62 : 0.56;
    return { accent: hsl(hue, 0.78, l), accent2: hsl(hue, 0.9, Math.min(0.75, l + 0.12)), glow: hsl(hue, 0.7, 0.32), hue };
  })().catch(() => null);
  cache.set(url, job);
  return job;
}

module.exports = { palette };
