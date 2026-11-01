// Affiches de Vesper : celles d'IMDb (via son service de suggestions), plus fiables que metahub,
// qui renvoie parfois l'affiche d'une autre œuvre. Écrit proof/images.json et télécharge
// affiches et fonds dans proof/ pour une planche de contrôle.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const src = readFileSync(new URL('../src/vesper/titles.ts', import.meta.url), 'utf8');
const ids = (name) => [...src.split(`export const ${name}`)[1].split('];')[0].matchAll(/\['(tt\d+)'/g)].map((m) => m[1]);
const out = {};
mkdirSync('proof/p', { recursive: true });
mkdirSync('proof/b', { recursive: true });
const get = async (url) => {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' } }); if (r.ok) return r; } catch { /* réessai */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
};
for (const name of ['FILMS', 'SERIES']) {
  for (const [n, id] of ids(name).entries()) {
    const r = await get(`https://v3.sg.media-imdb.com/suggestion/t/${id}.json`);
    const hit = r ? ((await r.json()).d || []).find((d) => d.id === id) : null;
    const url = hit?.i?.imageUrl || null;
    out[id] = url;
    console.log(`${name} ${n} ${id} ${hit?.l || '?'} ${url || 'AUCUNE'}`);
    const tag = `${name[0]}${String(n).padStart(3, '0')}`;
    if (url) {
      const img = await get(url.replace(/\._V1_.*\.jpg$/, '._V1_SX200.jpg'));
      if (img) writeFileSync(`proof/p/${tag}.jpg`, Buffer.from(await img.arrayBuffer()));
    }
    const bg = await get(`https://images.metahub.space/background/medium/${id}/img`);
    if (bg) writeFileSync(`proof/b/${tag}.jpg`, Buffer.from(await bg.arrayBuffer()));
  }
}
writeFileSync('proof/images.json', JSON.stringify(out, null, 1));
console.log(`\n${Object.values(out).filter(Boolean).length}/${Object.keys(out).length} affiches IMDb`);
