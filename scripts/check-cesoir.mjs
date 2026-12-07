// Vérifie la sélection « Ce soir » de NOCTA auprès de Cinemeta : chaque identifiant IMDb doit
// pointer vers le bon film (même année, à quelques années près), la durée doit tenir dans la limite
// de sa catégorie et aucun film ne doit être classé « Horror ». N'empêche pas le build.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/lib/cesoir.ts', import.meta.url), 'utf8');
const limits = { POPCORN: +src.match(/popcorn: (\d+)/)[1], CHEFS: +src.match(/chefs: (\d+)/)[1] };
const parse = (name) => [...src.split(`export const ${name}`)[1].split('];')[0]
  .matchAll(/\['(tt\d+)', '((?:[^'\\]|\\.)*)', (\d{4}), (\d+)\]/g)]
  .map((m) => ({ id: m[1], title: m[2], year: +m[3], min: +m[4] }));

const problems = [];
const seen = new Set();
for (const name of ['POPCORN', 'CHEFS']) {
  const list = parse(name);
  console.log(`\n${name} : ${list.length} films (limite ${limits[name]} min)`);
  for (const t of list) {
    if (seen.has(t.id)) problems.push(`DOUBLON   ${t.id} ${t.title}`);
    seen.add(t.id);
    let meta = null;
    for (let i = 0; i < 3 && !meta; i++) {
      try { meta = (await (await fetch(`https://v3-cinemeta.strem.io/meta/movie/${t.id}.json`)).json()).meta || null; }
      catch { await new Promise((r) => setTimeout(r, 1000)); }
    }
    if (!meta) { problems.push(`INTROUVABLE ${t.id} ${t.title} (${t.year})`); console.log(`  ${t.id} ?? ${t.title}`); continue; }
    const y = parseInt(String(meta.releaseInfo || meta.year || ''), 10);
    const rt = parseInt(String(meta.runtime || ''), 10) || 0;
    const genres = (meta.genres || meta.genre || []).join(', ');
    const line = `${t.id} « ${t.title} » ${t.year} ${t.min}min -> « ${meta.name} » ${y || '?'} ${rt || '?'}min [${genres}]`;
    console.log(`  ${line}`);
    if (meta.type && meta.type !== 'movie') problems.push(`TYPE      ${line}`);
    if (!y || y < t.year - 1 || y > t.year + 3) problems.push(`ANNÉE     ${line}`);
    if (/horror/i.test(genres)) problems.push(`HORREUR   ${line}`);
    if (rt && rt > limits[name]) problems.push(`TROP LONG ${line}`);
    if (rt && Math.abs(rt - t.min) > 3) problems.push(`DURÉE     ${t.id} ${t.min} -> ${rt}`);
    if (!rt) problems.push(`SANS DURÉE ${line}`);
  }
}
console.log(`\n${seen.size} films vérifiés, ${problems.length} écart(s)`);
for (const p of problems) console.log(p);
