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
  const ua = url.includes('wikidata.org') ? 'NoctaPasseportCheck/1.0 (verification de listes de films)' : 'Mozilla/5.0';
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': ua } });
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
    } catch { /* on réessaie */ }
    await new Promise((r) => setTimeout(r, 800 * (i + 1)));
  }
  return null;
}

function sim(a, b) {
  a = norm(a); b = norm(b);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const short = a.length < b.length ? a : b; const long = a.length < b.length ? b : a;
  if (long.includes(short) && short.length / long.length >= 0.5) return 0.85;
  const A = new Set(a.split(' ')); const B = b.split(' ');
  return B.filter((w) => A.has(w)).length / Math.max(A.size, B.length);
}
const simOf = (title, name) => Math.max(...title.split(' / ').map((t) => sim(t, name)));
const wantOf = (f) => (f.country?.[3] || '').split(';').map((s) => s.trim().toLowerCase()).filter(Boolean);
const countryOk = (f, pays) => { const w = wantOf(f); return !w.length || w.some((x) => String(pays || '').toLowerCase().includes(x)); };

// Candidats : recherche IMDb (année d'origine fiable) puis Cinemeta
async function candidates(f) {
  const out = new Map();
  for (const t of f.title.split(' / ')) {
    const q = t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').trim().replace(/\s+/g, ' ');
    if (!q) continue;
    const im = await get(`https://v3.sg.media-imdb.com/suggestion/${q[0]}/${encodeURIComponent(q)}.json`);
    for (const d of im?.d || []) {
      if (!/^tt/.test(d.id) || (d.qid && !/movie|tvMovie|video|short|tvSpecial/i.test(d.qid))) continue;
      if (!out.has(d.id)) out.set(d.id, { id: d.id, name: d.l, year: d.y, movie: d.qid === 'movie' });
    }
    const cm = await get(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(t)}.json`);
    for (const m of cm?.metas || []) if (!out.has(m.id)) out.set(m.id, { id: m.id, name: m.name, year: yearOf(m), movie: true, loose: true });
  }
  // Wikidata : couvre les films rares que les deux recherches ne trouvent pas
  for (const t of f.title.split(' / ')) {
    const sr = await get(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(t)}&language=en&uselang=en&type=item&limit=10&format=json`);
    const qs = (sr?.search || []).map((x) => x.id);
    if (!qs.length) continue;
    const ents = (await get(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qs.join('|')}&props=claims|labels|aliases&languages=en|fr&format=json`))?.entities || {};
    for (const e of Object.values(ents)) {
      const imdb = e.claims?.P345?.[0]?.mainsnak?.datavalue?.value;
      if (!/^tt\d+$/.test(imdb || '')) continue;
      const years = (e.claims?.P577 || []).map((c) => parseInt(String(c.mainsnak?.datavalue?.value?.time || '').slice(1, 5), 10)).filter(Boolean);
      const names = [e.labels?.en?.value, e.labels?.fr?.value, ...(e.aliases?.en || []).map((a) => a.value)].filter(Boolean);
      const name = names.sort((a, b) => simOf(t, b) - simOf(t, a))[0] || t;
      const prev = out.get(imdb);
      const year = years.length ? Math.min(...years) : prev?.year || 0;
      // Même film déjà proposé sous un autre titre (titre anglais) : on garde le nom le plus proche
      if (!prev || simOf(f.title, name) > simOf(f.title, prev.name)) out.set(imdb, { id: imdb, name, year, movie: true });
    }
  }
  return [...out.values()];
}

async function resolve(f) {
  const raw = await candidates(f);
  const cands = raw.map((c) => ({ ...c, s: simOf(f.title, c.name) }))
    .filter((c) => c.year && Math.abs(c.year - f.year) <= (c.loose ? 4 : 1) && c.s >= 0.5)
    .sort((a, b) => b.s - a.s).slice(0, 5);
  if (!cands.length) console.log(`CANDS\t${f.key}\t${raw.slice(0, 8).map((c) => `${c.id}:${c.name}:${c.year}`).join(' | ')}`);
  let pick = null; let score = -1;
  for (const c of cands) {
    const meta = (await get(`https://v3-cinemeta.strem.io/meta/movie/${c.id}.json`))?.meta;
    let s = c.s * 10 + (c.year === f.year ? 1 : 0) + (c.movie ? 0.5 : 0);
    if (meta && countryOk(f, meta.country)) s += 4;
    if (!meta) s -= 3;
    if (s > score) { score = s; pick = c.id; }
  }
  return pick;
}

let ok = 0; const bad = [];
const seen = new Map();
for (const f of films) { if (seen.has(f.key)) bad.push(`DOUBLON\t${f.country?.[0]}\t${f.key}\t(déjà ${seen.get(f.key)})`); else seen.set(f.key, f.country?.[0]); }
// Diagnostic des sources de recherche
for (const u of ['https://www.wikidata.org/w/api.php?action=wbsearchentities&search=Touki%20Bouki&language=en&type=item&limit=3&format=json',
  'https://v3.sg.media-imdb.com/suggestion/t/touki%20bouki.json']) {
  try { const r = await fetch(u, { headers: { 'user-agent': u.includes('wikidata') ? 'NoctaPasseportCheck/1.0 (verification de listes de films)' : 'Mozilla/5.0' } }); console.log(`DIAG ${r.status} ${(await r.text()).slice(0, 300)}`); }
  catch (e) { console.log(`DIAG erreur ${u} ${e}`); }
}
// Par défaut, seuls les films pas encore résolus sont cherchés (FULL=1 pour tout revérifier)
const queue = process.env.FULL ? [...films] : films.filter((f) => !f.forced && !known.has(f.key));
console.log(`${queue.length} film(s) à chercher`);
async function worker() {
  while (queue.length) {
    const f = queue.shift();
    const id = f.forced || known.get(f.key) || await resolve(f);
    if (!id) { bad.push(`KO\t${f.country?.[0]}\t${f.key}`); continue; }
    const meta = (await get(`https://v3-cinemeta.strem.io/meta/movie/${id}.json`))?.meta;
    const y = meta ? yearOf(meta) : '';
    const pays = meta?.country || '';
    console.log(`RES\t${f.key}\t${id}\t${meta?.name || ''}\t${y}\t${pays}`);
    ok++;
    if (meta && y && Math.abs(y - f.year) > 1) bad.push(`ANNEE\t${f.country?.[0]}\t${f.key}\t${id}\t${meta.name} ${y}`);
    if (meta && pays && !countryOk(f, pays)) bad.push(`PAYS\t${f.country?.[0]}\t${f.key}\t${id}\t${meta.name}\t${pays}`);
    if (meta && simOf(f.title, meta.name) < 0.5) bad.push(`NOM\t${f.country?.[0]}\t${f.key}\t${id}\t${meta.name}`);
    if (!meta) bad.push(`SANSMETA\t${f.country?.[0]}\t${f.key}\t${id}`);
  }
}
await Promise.all(Array.from({ length: 10 }, worker));
console.log(`\n${films.length} films, ${ok} résolus, ${bad.length} écart(s)`);
for (const b of bad) console.log(b);
