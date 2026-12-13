// Passeport : génère src/lib/passeport.json à partir des listes (scripts/passeport/*.txt)
// et des identifiants vérifiés (scripts/passeport/ids.tsv). Copie aussi les drapeaux utilisés
// depuis le paquet flag-icons (MIT) : node scripts/build-passeport.mjs <dossier flags/4x3>
import { readFileSync, readdirSync, writeFileSync, copyFileSync, mkdirSync, existsSync } from 'node:fs';

const dir = new URL('./passeport/', import.meta.url);
const ids = new Map(readFileSync(new URL('ids.tsv', dir), 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t')));
const MAX = 100;
const countries = new Map();
for (const f of readdirSync(dir).filter((f) => f.endsWith('.txt')).sort()) {
  let c = null; let tier = 1;
  for (const raw of readFileSync(new URL(f, dir), 'utf8').split('\n')) {
    const l = raw.trim();
    if (!l || l.startsWith('#')) continue;
    if (l.startsWith('@')) {
      const [code, name, region, , hero] = l.slice(1).split('|').map((s) => s.trim());
      c = countries.get(code) || { code, name, region, hero: '', tiers: [[], [], []] };
      if (hero) c.hero = hero;
      countries.set(code, c); tier = 1; continue;
    }
    if (l.startsWith('=')) { tier = +l.slice(1); continue; }
    const m = l.match(/^(.+?)\s*\((\d{4})\)\s*(?:\[(tt\d+)\])?$/);
    if (!m) continue;
    const key = `${m[1]} (${m[2]})`;
    const id = m[3] || ids.get(key);
    if (!id) { console.log(`sans identifiant : ${c.code} ${key}`); continue; }
    c.tiers[tier - 1].push([id, m[1].split(' / ')[0], +m[2]]);
  }
}

const seen = new Set();
const out = [];
for (const c of countries.values()) {
  for (const t of c.tiers) for (let i = t.length - 1; i >= 0; i--) {
    if (seen.has(t[i][0])) t.splice(i, 1); else seen.add(t[i][0]);
  }
  // Au-delà de 100 films, on retire la fin du palier le plus fourni
  while (c.tiers.reduce((n, t) => n + t.length, 0) > MAX) c.tiers.reduce((a, b) => (b.length > a.length ? b : a)).pop();
  const all = c.tiers.flat();
  const heroId = ids.get(c.hero) || all.find((f) => `${f[1]} (${f[2]})` === c.hero)?.[0] || all[0]?.[0];
  if (!all.length) continue;
  out.push({ code: c.code, name: c.name, region: c.region, hero: heroId, tiers: c.tiers });
}
writeFileSync(new URL('../src/lib/passeport.json', import.meta.url), JSON.stringify(out));
console.log(`${out.length} pays, ${out.reduce((n, c) => n + c.tiers.flat().length, 0)} films`);

const flags = process.argv[2];
if (flags) {
  const dest = new URL('../src/assets/flags/', import.meta.url);
  mkdirSync(dest, { recursive: true });
  for (const c of out) {
    const src = `${flags}/${c.code}.svg`;
    if (existsSync(src)) copyFileSync(src, new URL(`${c.code}.svg`, dest)); else console.log(`drapeau manquant : ${c.code}`);
  }
}
