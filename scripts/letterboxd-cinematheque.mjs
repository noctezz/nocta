// Cinémathèque : note Letterboxd de chaque film (garde-fou de qualité, 3,5/5 minimum).
// Lit src/lib/cinematheque.json, retrouve la page Letterboxd par l'identifiant IMDb
// (letterboxd.com/imdb/ttXXXX/) et lit la note moyenne, le nombre de notes et le réalisateur.
// Sortie : « LB\t<id>\t<note>\t<nb notes>\t<réalisateur>\t<titre> », puis la liste des films sous le seuil.
import { readFileSync } from 'node:fs';

const MIN = 3.5;
const data = JSON.parse(readFileSync(new URL('../src/lib/cinematheque.json', import.meta.url), 'utf8'));
let films = [];
for (const c of data) c.tiers.forEach((t, i) => t.forEach(([id, title, year]) => films.push({ id, title, year, code: c.code, tier: i + 1 })));
if (process.env.ONLY) films = films.filter((f) => process.env.ONLY.split(',').includes(f.code));
if (process.env.LIMIT) films = films.slice(0, +process.env.LIMIT);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function page(id) {
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(`https://letterboxd.com/imdb/${id}/`, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'accept-language': 'en' }, redirect: 'follow' });
      if (r.status === 404) return { status: 404 };
      if (r.ok) return { status: 200, html: await r.text(), url: r.url };
      if (i === 4) return { status: r.status };
    } catch { /* on réessaie */ }
    await sleep(1500 * (i + 1));
  }
  return { status: 0 };
}

const low = []; const miss = [];
const queue = [...films];
async function worker() {
  while (queue.length) {
    const f = queue.shift();
    const p = await page(f.id);
    if (p.status !== 200) { miss.push(`ABSENT\t${f.code}\t${f.tier}\t${f.id}\t${f.title} (${f.year})\t${p.status}`); continue; }
    const rating = parseFloat((p.html.match(/"ratingValue":\s*([\d.]+)/) || p.html.match(/name="twitter:data2" content="([\d.]+) out of 5"/) || [])[1]);
    const count = parseInt((p.html.match(/"ratingCount":\s*(\d+)/) || [])[1] || '0', 10);
    const director = ((p.html.match(/name="twitter:data1" content="([^"]*)"/) || [])[1] || '').replace(/&#039;/g, "'").replace(/&amp;/g, '&');
    console.log(`LB\t${f.id}\t${rating || ''}\t${count}\t${director}\t${f.code}\t${f.tier}\t${f.title} (${f.year})`);
    if (rating && rating < MIN) low.push(`BAS\t${f.code}\t${f.tier}\t${f.id}\t${rating}\t${count}\t${f.title} (${f.year})\t${director}`);
    if (!rating) miss.push(`SANSNOTE\t${f.code}\t${f.tier}\t${f.id}\t${f.title} (${f.year})\t${count}`);
    await sleep(250);
  }
}
await Promise.all(Array.from({ length: +(process.env.WORKERS || 4) }, worker));
console.log(`\n${films.length} films, ${low.length} sous ${MIN}, ${miss.length} sans note`);
for (const l of [...low, ...miss]) console.log(l);
