import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { create } from 'zustand';
import { Card } from '../components/Card';
import { useStore } from '../lib/store';
import type { MetaPreview } from '../lib/types';
import data from '../lib/passeport.json';

type Film = [string, string, number];
interface Country { code: string; name: string; region: string; hero: string; tiers: Film[][] }

const COUNTRIES = data as Country[];
const REGIONS = ['Europe', 'Amériques', 'Asie', 'Afrique', 'Océanie'];

const flagUrls = import.meta.glob('../assets/flags/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const flagOf = (code: string) => flagUrls[`../assets/flags/${code}.svg`];
const backdrop = (id: string) => `https://images.metahub.space/background/medium/${id}/img`;

const TIERS = [
  { title: 'Embarquement', lead: 'Les films qui ouvrent la porte du pays.' },
  { title: 'En route', lead: 'Les grands classiques et les films plus marqués.' },
  { title: 'Hors des sentiers battus', lead: 'Pour les cinéphiles aguerris.' },
];

/** Pays ouvert (gardé quand on ouvre une fiche) */
const usePasseport = create<{ open: string | null }>(() => ({ open: null }));
const openCountry = (code: string | null) => {
  usePasseport.setState({ open: code });
  window.scrollTo({ top: 0 });
};

const itemOf = ([id, name, year]: Film): MetaPreview => ({ id, type: 'movie', name, releaseInfo: String(year) });
const countOf = (c: Country) => c.tiers.reduce((n, t) => n + t.length, 0);

function Flag({ code, className }: { code: string; className?: string }) {
  const url = flagOf(code);
  return url ? <img className={`pp-flag ${className || ''}`} src={url} alt="" draggable={false} /> : null;
}

/** Passeport : le cinéma de chaque pays, du plus accessible au plus pointu */
export function Passeport() {
  const open = usePasseport((s) => s.open);
  const current = COUNTRIES.find((c) => c.code === open);
  return (
    <AnimatePresence mode="wait">
      {current ? <CountryPage key={current.code} c={current} /> : <CountryIndex key="index" />}
    </AnimatePresence>
  );
}

// ---------------------------------------------------------------- Tous les pays

function CountryIndex() {
  const groups = useMemo(() => REGIONS.map((r) => ({
    region: r,
    list: COUNTRIES.filter((c) => c.region === r).sort((a, b) => countOf(b) - countOf(a) || a.name.localeCompare(b.name, 'fr')),
  })).filter((g) => g.list.length), []);
  const total = useMemo(() => COUNTRIES.reduce((n, c) => n + countOf(c), 0), []);

  return (
    <motion.div className="page pp-index" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
      <header className="pf-index-head">
        <span className="pf-kicker">Passeport</span>
        <h1>Le cinéma du monde,<br />pays par pays.</h1>
        <p>{COUNTRIES.length} pays et {total.toLocaleString('fr-FR')} films, du plus accessible au plus pointu.</p>
      </header>

      {groups.map((g) => (
        <section key={g.region} className="pp-region">
          <h2 className="pp-region-title">{g.region} <em>{g.list.length} pays</em></h2>
          <div className="pp-tiles">
            {g.list.map((c, i) => <CountryTile key={c.code} c={c} i={i} />)}
          </div>
        </section>
      ))}
    </motion.div>
  );
}

function CountryTile({ c, i }: { c: Country; i: number }) {
  const [imgOk, setImgOk] = useState(true);
  const n = countOf(c);
  return (
    <motion.button
      className="pp-tile"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(i * 0.03, 0.4), duration: 0.45, ease: [0.2, 0.7, 0.2, 1] }}
      onClick={() => openCountry(c.code)}
    >
      {imgOk && <img className="pp-tile-img" src={backdrop(c.hero)} alt="" loading="lazy" draggable={false} onError={() => setImgOk(false)} />}
      <div className="pp-tile-shade" />
      <div className="pp-tile-body">
        <Flag code={c.code} />
        <div>
          <strong>{c.name}</strong>
          <span>{n} film{n > 1 ? 's' : ''}</span>
        </div>
      </div>
      <span className="pf-tile-go"><ChevronRight size={20} /></span>
    </motion.button>
  );
}

// ---------------------------------------------------------------- Un pays

function CountryPage({ c }: { c: Country }) {
  const [imgOk, setImgOk] = useState(true);
  const n = countOf(c);
  const tiers = useMemo(() => c.tiers.map((t) => t.map(itemOf)), [c]);
  // Les petits pays n'ont pas assez de films pour trois paliers : une seule liste
  const split = n >= 12 && tiers.filter((t) => t.length).length > 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useStore.getState();
      if (e.key === 'Escape' && !st.detail && !st.picker && !st.player) openCountry(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  let k = 0;
  const grid = (items: MetaPreview[]) => (
    <div className="grid pp-grid">
      {items.map((m) => {
        const d = Math.min(k++ * 0.02, 0.4);
        return (
          <motion.div key={m.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: d }}>
            <Card item={m} />
          </motion.div>
        );
      })}
    </div>
  );

  return (
    <motion.div className="page pp-page" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
      <header className="pp-hero">
        {imgOk && <img className="pp-hero-img" src={backdrop(c.hero)} alt="" draggable={false} onError={() => setImgOk(false)} />}
        <div className="pp-hero-shade" />
        <button className="pp-back" onClick={() => openCountry(null)}><ArrowLeft size={18} /> Tous les pays</button>
        <div className="pp-hero-text">
          <span className="pf-kicker">Passeport · {c.region}</span>
          <h1><Flag code={c.code} className="pp-flag-lg" /> {c.name}</h1>
          <p>{n} film{n > 1 ? 's' : ''}{split ? ', du plus accessible au plus pointu' : ''}.</p>
        </div>
      </header>

      <div className="pp-body">
        {split
          ? tiers.map((items, i) => items.length > 0 && (
            <section key={i} className="pp-tier">
              <div className="pp-tier-head">
                <span className="pp-tier-line" />
                <h2>{TIERS[i].title}</h2>
                <span className="pp-tier-line" />
              </div>
              <p className="pp-tier-lead">{TIERS[i].lead}</p>
              {grid(items)}
            </section>
          ))
          : grid(tiers.flat())}
      </div>
    </motion.div>
  );
}
