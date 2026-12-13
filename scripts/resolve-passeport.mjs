// Passeport : retrouve l'identifiant IMDb de chaque film des listes (scripts/passeport/*.txt)
// via Cinemeta, puis la recherche IMDb en secours, et vérifie le pays de production.
// Les films déjà résolus (scripts/passeport/ids.tsv) sont seulement revérifiés.
// Sortie : des lignes « RES\t<clé>\t<id>\t<titre Cinemeta>\t<année>\t<pays> » lues pour générer
// src/lib/passeport.json (scripts/build-passeport.mjs).
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const dir = new URL('./passeport/', import.meta.url);
const known = new Map();
if (existsSync(new URL('ids.tsv', dir))) {
  for (const l of readFileSync(new URL('ids.tsv', dir), 'utf8').split('\n')) {
    const [key, id] = l.split('\t');
    if (key && id) known.set(key, id);
  }
}
const films = [];
for (const f of readdirSync(dir).filter((f) => f.endsWith('.txt')).sort()) {
  let country = null;
  for (const raw of readFileSync(new URL(f, dir), 'utf8').split('\n')) {
    const l = raw.trim();
    if (!l || l.startsWith('#')) continue;
    if (l.startsWith('@')) { country = l.slice(1).split('|').map((s) => s.trim()); continue; }
    if (l.startsWith('=')) continue;
    const m = l.match(/^(.+?)\s*\((\d{4})\)\s*(?:\[(tt\d+)\])?$/);
    if (!m) { console.log(`FORMAT\t${f}\t${l}`); continue; }
    films.push({ key: `${m[1]} (${m[2]})`, title: m[1], year: +m[2], forced: m[3], country });
  }
}

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').replace(/^(the|a|an|la|le|les|l|el|il|lo|der|die|das) /, '').trim();
const yearOf = (m) => parseInt(String(m.releaseInfo || m.year || ''), 10);

async function get(url) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' } });
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
    } catch { /* on réessaie */ }
    await new Promise((r) => setTimeout(r, 800 * (i + 1)));
  }
  return null;
}

function best(cands, title, year) {
  const n = norm(title.split(' / ')[0]);
  const alts = title.split(' / ').map(norm);
  let pick = null; let score = -1;
  for (const c of cands) {
    if (!c.year || Math.abs(c.year - year) > 1) continue;
    const cn = norm(c.name);
    let s = 0;
    if (alts.includes(cn)) s = 10;
    else if (cn.includes(n) || n.includes(cn)) s = 6;
    else {
      const a = new Set(n.split(' ')); const b = cn.split(' ');
      s = (b.filter((w) => a.has(w)).length / Math.max(a.size, b.length)) * 5;
    }
    if (c.year === year) s += 1;
    if (c.movie) s += 0.5;
    if (s > score) { score = s; pick = c; }
  }
  return score >= 2.5 ? pick : null;
}

async function resolve(f) {
  if (f.forced) return f.forced;
  if (known.has(f.key)) return known.get(f.key);
  for (const t of f.title.split(' / ')) {
    const cm = await get(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(t)}.json`);
    const a = best((cm?.metas || []).map((m) => ({ id: m.id, name: m.name, year: yearOf(m), movie: true })), f.title, f.year);
    if (a) return a.id;
  }
  for (const t of f.title.split(' / ')) {
    const q = norm(t).replace(/ /g, '_') || t;
    const im = await get(`https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(q)}.json?includeVideos=0`);
    const b = best((im?.d || []).filter((d) => /^tt/.test(d.id) && /movie|tvMovie|video|short/i.test(d.qid || 'movie'))
      .map((d) => ({ id: d.id, name: d.l, year: d.y, movie: d.qid === 'movie' })), f.title, f.year);
    if (b) return b.id;
  }
  return null;
}

let ok = 0; const bad = [];
const queue = [...films];
async function worker() {
  while (queue.length) {
    const f = queue.shift();
    const id = await resolve(f);
    if (!id) { bad.push(`KO\t${f.country?.[0]}\t${f.key}`); continue; }
    const meta = (await get(`https://v3-cinemeta.strem.io/meta/movie/${id}.json`))?.meta;
    const y = meta ? yearOf(meta) : '';
    const pays = meta?.country || '';
    console.log(`RES\t${f.key}\t${id}\t${meta?.name || ''}\t${y}\t${pays}`);
    ok++;
    if (meta && y && Math.abs(y - f.year) > 1) bad.push(`ANNEE\t${f.country?.[0]}\t${f.key}\t${id}\t${meta.name} ${y}`);
    const want = (f.country?.[3] || '').split(';').map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (meta && want.length && pays && !want.some((w) => pays.toLowerCase().includes(w))) bad.push(`PAYS\t${f.country?.[0]}\t${f.key}\t${id}\t${meta.name}\t${pays}`);
    if (!meta) bad.push(`SANSMETA\t${f.country?.[0]}\t${f.key}\t${id}`);
  }
}
await Promise.all(Array.from({ length: 10 }, worker));
console.log(`\n${films.length} films, ${ok} résolus, ${bad.length} écart(s)`);
for (const b of bad) console.log(b);
