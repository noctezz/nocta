// Vérifie la sélection de Vesper auprès de Cinemeta : chaque identifiant IMDb doit pointer vers la
// bonne œuvre (même année, à quelques années près pour les films étrangers) et aucune ne doit être
// classée « Horror ».
// Lancé à chaque build (GitHub Actions) ; n'empêche pas le build, mais affiche les écarts.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/vesper/titles.ts', import.meta.url), 'utf8');
const section = (name) => src.split(`export const ${name}`)[1].split('];')[0];
const parse = (name) => [...section(name).matchAll(/\['(tt\d+)', '((?:[^'\\]|\\.)*)', (\d{4}), '([^']*)'\]/g)]
  .map((m) => ({ id: m[1], title: m[2].replace(/\\u2019/g, '’'), year: +m[3] }));

const problems = [];
let checked = 0;
for (const [name, type] of [['FILMS', 'movie'], ['SERIES', 'series']]) {
  const list = parse(name);
  console.log(`${name} : ${list.length} titres`);
  for (const t of list) {
    let meta = null;
    for (let i = 0; i < 3 && !meta; i++) {
      try {
        const r = await fetch(`https://v3-cinemeta.strem.io/meta/${type}/${t.id}.json`);
        meta = (await r.json()).meta || null;
      } catch { await new Promise((r) => setTimeout(r, 1000)); }
    }
    checked++;
    if (!meta) { problems.push(`INTROUVABLE ${t.id} ${t.title} (${t.year})`); continue; }
    const y = parseInt(String(meta.releaseInfo || meta.year || ''), 10);
    const genres = (meta.genres || meta.genre || []).join(', ');
    const line = `${t.id} « ${t.title} » ${t.year} -> Cinemeta « ${meta.name} » ${y || '?'} [${genres}]`;
    // Liste complète (pour relire les noms) : affiche fournie par Cinemeta
    console.log(`  ${line}  affiche=${meta.poster || '-'}`);
    // Cinemeta donne souvent l'année de sortie américaine des films étrangers (jusqu'à 3 ans plus tard)
    if (!y || y < t.year - 1 || y > t.year + 3) problems.push(`ANNÉE     ${line}`);
    if (/horror/i.test(genres)) problems.push(`HORREUR   ${line}`);
  }
}
console.log(`\n${checked} titres vérifiés, ${problems.length} écart(s)`);
for (const p of problems) console.log(p);
