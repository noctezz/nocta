// Planches de film : pendant la lecture d'un film, NOCTA garde en silence une image toutes les
// 12 secondes, prise directement dans mpv (donc uniquement ce qui est réellement regardé : un passage
// sauté n'est jamais capturé). Chaque image est notée (netteté, contraste, couleurs ; les images
// noires, blanches ou le générique sont écartées) et on ne garde que la meilleure par minute.
// Une planche = 9 images choisies le long de ce qui a été vu, dans l'ordre du film.
const { app, nativeImage, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const EVERY = 12000; // une image toutes les 12 s de lecture
const BUCKET = 60; // la meilleure image par minute de film
const KEEP_VIDEOS = 15; // films dont on garde les images (les plus récents)
const W = 1280, H = 720;

const root = () => path.join(app.getPath('userData'), 'stills');
const planchesDir = () => path.join(app.getPath('userData'), 'planches');
const safe = (id) => crypto.createHash('sha1').update(String(id)).digest('hex').slice(0, 16);

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
}

// ---------- Note d'une image ----------
/** Mesures sur une petite version (160 × 90) : luminosité, contraste, couleurs, netteté, signature */
function analyse(img) {
  const w = 160, h = 90;
  const bmp = img.resize({ width: w, height: h, quality: 'good' }).toBitmap(); // BGRA
  const n = w * h;
  const luma = new Float32Array(n);
  let sum = 0, dark = 0, bright = 0, rg = 0, rg2 = 0, yb = 0, yb2 = 0;
  for (let i = 0; i < n; i++) {
    const b = bmp[i * 4], g = bmp[i * 4 + 1], r = bmp[i * 4 + 2];
    const y = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    luma[i] = y; sum += y;
    if (y < 0.08) dark++;
    if (y > 0.94) bright++;
    const a = r - g, c = 0.5 * (r + g) - b;
    rg += a; rg2 += a * a; yb += c; yb2 += c * c;
  }
  const mean = sum / n;
  let rs = 0, gs = 0, bs = 0;
  for (let i = 0; i < n; i++) { bs += bmp[i * 4]; gs += bmp[i * 4 + 1]; rs += bmp[i * 4 + 2]; }
  const rgb = [Math.round(rs / n), Math.round(gs / n), Math.round(bs / n)];
  let v = 0;
  for (let i = 0; i < n; i++) v += (luma[i] - mean) ** 2;
  const contrast = Math.sqrt(v / n);
  // Couleurs (mesure de Hasler et Süsstrunk), ramenée vers 0–1
  const sdRg = Math.sqrt(Math.max(0, rg2 / n - (rg / n) ** 2)), sdYb = Math.sqrt(Math.max(0, yb2 / n - (yb / n) ** 2));
  const color = Math.min(1, (Math.sqrt(sdRg ** 2 + sdYb ** 2) + 0.3 * Math.sqrt((rg / n) ** 2 + (yb / n) ** 2)) / 110);
  // Netteté : variance du laplacien
  let lap = 0, lapSum = 0, cnt = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = 4 * luma[i] - luma[i - 1] - luma[i + 1] - luma[i - w] - luma[i + w];
      lap += l * l; lapSum += l; cnt++;
    }
  }
  const sharp = lap / cnt - (lapSum / cnt) ** 2;
  // Signature : 8 × 4 couleurs moyennes, pour repérer deux plans presque identiques
  const sig = [];
  const small = img.resize({ width: 8, height: 4, quality: 'good' }).toBitmap();
  for (let i = 0; i < 32; i++) sig.push(small[i * 4 + 2], small[i * 4 + 1], small[i * 4]);

  const darkRatio = dark / n, brightRatio = bright / n;
  // Écartées : images noires (fondus, générique), blanches, sans contraste ou floues
  // (les plans sombres façon clair-obscur restent : seuls le noir quasi total et le générique partent)
  const rejected = mean < 0.05 || darkRatio > 0.85 || mean > 0.93 || brightRatio > 0.85 || contrast < 0.045 || sharp < 0.0006;
  // Légère pénalité pour les images presque entièrement noires ou blanches (moins lisibles en petit)
  const extreme = Math.max(0, darkRatio - 0.6) + Math.max(0, brightRatio - 0.4);
  const score = rejected ? -1
    : 0.4 * Math.min(1, Math.log10(1 + sharp * 400) / 1.2) + 0.35 * color + 0.25 * Math.min(1, contrast / 0.28) - 0.3 * extreme;
  return { score: Math.round(score * 1000) / 1000, sig, rgb };
}

const sigDistance = (a, b) => {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
  return d / a.length; // 0 (identiques) → 255
};

// ---------- Enregistrement pendant la lecture ----------
class Recorder {
  constructor(session) {
    this.session = session;
    this.timer = null;
    this.busy = false;
    this.lastT = null;
  }

  start(req) {
    this.stop();
    this.req = req;
    if (!req || req.type !== 'movie' || !req.videoId) return;
    this.dir = path.join(root(), safe(req.videoId));
    this.indexFile = path.join(this.dir, 'index.json');
    this.index = readJson(this.indexFile, { videoId: req.videoId, items: [] });
    this.index.title = req.meta?.name || req.title;
    this.index.at = Date.now();
    this.lastT = null;
    this.timer = setInterval(() => this.tick().catch(() => {}), EVERY);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  async tick() {
    const p = this.session.props;
    const t = this.session.last.time;
    if (this.busy || !this.session.started || p.pause || p['paused-for-cache'] || p.seeking || typeof t !== 'number') return;
    // La lecture doit avoir avancé depuis la dernière fois (pas d'image figée)
    if (this.lastT != null && Math.abs(t - this.lastT) < 1) return;
    this.lastT = t;
    this.busy = true;
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const tmp = path.join(this.dir, `shot-${Date.now()}.jpg`);
      // « video » : l'image seule, sans les sous-titres
      const r = await this.session.send(['screenshot-to-file', tmp, 'video']);
      if (!r || r.error !== 'success' || !fs.existsSync(tmp)) return;
      const img = nativeImage.createFromPath(tmp);
      fs.rmSync(tmp, { force: true });
      if (img.isEmpty()) return;
      const { score, sig, rgb } = analyse(img);
      // Empreinte du film : la couleur moyenne de chaque image vue (sombres comprises)
      const colors = this.index.colors || (this.index.colors = []);
      const tt = Math.round(t);
      const at = colors.findIndex((c) => Math.abs(c[0] - tt) < 6);
      if (at >= 0) colors[at] = [tt, ...rgb]; else colors.push([tt, ...rgb]);
      colors.sort((a, b) => a[0] - b[0]);
      if (this.session.last.duration) this.index.duration = Math.round(this.session.last.duration);
      if (score < 0) { writeJson(this.indexFile, this.index); return; }
      const bucket = Math.floor(t / BUCKET);
      const items = this.index.items;
      const prev = items.find((x) => x.bucket === bucket);
      if (prev && prev.score >= score) return;
      const file = `${Math.round(t)}.jpg`;
      fs.writeFileSync(path.join(this.dir, file), img.resize({ width: W, height: Math.round((W * img.getSize().height) / img.getSize().width) || H, quality: 'best' }).toJPEG(88));
      if (prev) {
        fs.rmSync(path.join(this.dir, prev.file), { force: true });
        items.splice(items.indexOf(prev), 1);
      }
      items.push({ t: Math.round(t), bucket, file, score, sig });
      items.sort((a, b) => a.t - b.t);
      writeJson(this.indexFile, this.index);
    } finally {
      this.busy = false;
    }
  }
}

/** Ne garde les images que des films les plus récents */
function cleanup() {
  try {
    const dirs = fs.readdirSync(root()).map((d) => {
      const index = readJson(path.join(root(), d, 'index.json'), null);
      return { d, at: index?.at || 0 };
    }).sort((a, b) => b.at - a.at);
    for (const { d } of dirs.slice(KEEP_VIDEOS)) fs.rmSync(path.join(root(), d), { recursive: true, force: true });
  } catch { /* pas encore de dossier */ }
}

// ---------- Choix des 9 images ----------
/**
 * 9 images le long de ce qui a été vu : la partie vue est découpée en 9 tranches, et dans chacune
 * on prend la meilleure image qui ne ressemble pas trop à la précédente. Ordre du film respecté.
 */
function pick(items, count = 9) {
  const ok = items.filter((x) => x.score >= 0).sort((a, b) => a.t - b.t);
  if (ok.length < count) return null;
  const picks = [];
  for (let k = 0; k < count; k++) {
    const slice = ok.slice(Math.floor((k * ok.length) / count), Math.floor(((k + 1) * ok.length) / count));
    const ranked = slice.slice().sort((a, b) => b.score - a.score);
    const fresh = ranked.find((x) => !picks.some((p) => sigDistance(p.sig, x.sig) < 14)) || ranked[0];
    if (fresh) picks.push(fresh);
  }
  return picks.length === count ? picks : null;
}

/** Les 9 images de la planche (data URL JPEG), ou la raison pour laquelle ce n'est pas possible */
function tiles(videoId) {
  const dir = path.join(root(), safe(videoId));
  const index = readJson(path.join(dir, 'index.json'), null);
  const picks = index && pick(index.items);
  if (!picks) return { ok: false, reason: 'few', have: index ? index.items.filter((x) => x.score >= 0).length : 0 };
  return {
    ok: true,
    tiles: picks.map((p) => ({ t: p.t, url: 'data:image/jpeg;base64,' + fs.readFileSync(path.join(dir, p.file)).toString('base64') })),
  };
}

// ---------- Galerie « Mes planches » ----------
const galleryFile = () => path.join(planchesDir(), 'index.json');

function save({ dataUrl, title, year, director, videoId, upTo, full }) {
  const id = `${Date.now()}`;
  const buf = Buffer.from(String(dataUrl).split(',')[1] || '', 'base64');
  const img = nativeImage.createFromBuffer(buf);
  if (img.isEmpty()) throw new Error('Image vide');
  fs.mkdirSync(planchesDir(), { recursive: true });
  fs.writeFileSync(path.join(planchesDir(), `${id}.jpg`), buf);
  fs.writeFileSync(path.join(planchesDir(), `${id}-thumb.jpg`), img.resize({ width: 960, quality: 'best' }).toJPEG(85));
  const list = readJson(galleryFile(), []);
  list.unshift({ id, title, year, director, videoId, upTo, full: !!full, at: Date.now() });
  writeJson(galleryFile(), list);
  return { id, file: path.join(planchesDir(), `${id}.jpg`) };
}

/**
 * Capture d'image : l'image en cours, en pleine qualité (sans les sous-titres), rangée dans la même
 * galerie que les planches.
 */
async function capture(session, { title, subtitle, year }) {
  const id = `${Date.now()}`;
  fs.mkdirSync(planchesDir(), { recursive: true });
  const file = path.join(planchesDir(), `${id}.jpg`);
  await session.send(['set_property', 'screenshot-jpeg-quality', 95]);
  const r = await session.send(['screenshot-to-file', file, 'video']);
  if (!r || r.error !== 'success' || !fs.existsSync(file)) throw new Error('Capture impossible');
  const img = nativeImage.createFromPath(file);
  if (img.isEmpty()) throw new Error('Capture vide');
  const thumb = img.resize({ width: 960, quality: 'best' }).toJPEG(85);
  fs.writeFileSync(path.join(planchesDir(), `${id}-thumb.jpg`), thumb);
  const t = Math.round(session.last.time || 0);
  const list = readJson(galleryFile(), []);
  list.unshift({ id, kind: 'capture', title, subtitle, year, videoId: session.req && session.req.videoId, upTo: t, at: Date.now() });
  writeJson(galleryFile(), list);
  return { id, thumb: 'data:image/jpeg;base64,' + thumb.toString('base64') };
}

/** Empreinte du film : couleurs de ce qui a été vu, avec leur moment, et la durée du film */
function print(videoId) {
  const index = readJson(path.join(root(), safe(videoId), 'index.json'), null);
  if (!index || !index.colors || index.colors.length < 10) return null;
  return { duration: index.duration || 0, colors: index.colors };
}

function list() {
  return readJson(galleryFile(), []).map((p) => {
    try {
      return { ...p, thumb: 'data:image/jpeg;base64,' + fs.readFileSync(path.join(planchesDir(), `${p.id}-thumb.jpg`)).toString('base64') };
    } catch { return null; }
  }).filter(Boolean);
}

function full(id) {
  return 'data:image/jpeg;base64,' + fs.readFileSync(path.join(planchesDir(), `${String(id).replace(/\D/g, '')}.jpg`)).toString('base64');
}

function remove(id) {
  const clean = String(id).replace(/\D/g, '');
  fs.rmSync(path.join(planchesDir(), `${clean}.jpg`), { force: true });
  fs.rmSync(path.join(planchesDir(), `${clean}-thumb.jpg`), { force: true });
  writeJson(galleryFile(), readJson(galleryFile(), []).filter((p) => p.id !== clean));
}

/** « Enregistrer dans Images » : copie dans Images/NOCTA et l'affiche dans l'explorateur */
function exportOne(id) {
  const clean = String(id).replace(/\D/g, '');
  const meta = readJson(galleryFile(), []).find((p) => p.id === clean);
  const kind = meta?.kind === 'capture' ? 'capture' : 'planche';
  const name = `${(meta?.title || 'NOCTA').replace(/[\\/:*?"<>|]/g, '').slice(0, 80)}${meta?.year ? ` (${meta.year})` : ''} - ${kind} ${clean.slice(-5)}.jpg`;
  const out = path.join(app.getPath('pictures'), 'NOCTA', name);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.copyFileSync(path.join(planchesDir(), `${clean}.jpg`), out);
  shell.showItemInFolder(out);
  return out;
}

module.exports = { Recorder, cleanup, tiles, save, capture, print, list, full, remove, exportOne, pick, analyse };
