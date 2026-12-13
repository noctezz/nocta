import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { create } from 'zustand';
import { Card } from '../components/Card';
import { useStore } from '../lib/store';
import type { MetaPreview } from '../lib/types';
import data from '../lib/cinematheque.json';

type Film = [string, string, number];
interface Country { code: string; name: string; region: string; hero: string; tiers: Film[][] }

const COUNTRIES = data as Country[];
const REGIONS = ['Europe', 'Amériques', 'Asie', 'Afrique', 'Océanie'];

const flagUrls = import.meta.glob('../assets/flags/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const flagOf = (code: string) => flagUrls[`../assets/flags/${code}.svg`];
const backdrop = (id: string) => `https://images.metahub.space/background/medium/${id}/img`;

const TIERS = [
  { title: 'Première séance', lead: 'D’excellents films faciles d’accès, par où commencer.' },
  { title: 'Ciné-club', lead: 'Les grands classiques et les films plus exigeants.' },
  { title: 'Séance de minuit', lead: 'Les films pointus, rares, radicaux. Pour cinéphiles aguerris.' },
];

/** Pays ouvert (gardé quand on ouvre une fiche) */
const useCinematheque = create<{ open: string | null }>(() => ({ open: null }));
const openCountry = (code: string | null) => {
  useCinematheque.setState({ open: code });
  window.scrollTo({ top: 0 });
};

const itemOf = ([id, name, year]: Film): MetaPreview => ({ id, type: 'movie', name, releaseInfo: String(year) });
const countOf = (c: Country) => c.tiers.reduce((n, t) => n + t.length, 0);
const plural = (n: number) => `${n.toLocaleString('fr-FR')} film${n > 1 ? 's' : ''}`;

function Flag({ code, className }: { code: string; className?: string }) {
  const url = flagOf(code);
  return url ? <img className={`pp-flag ${className || ''}`} src={url} alt="" draggable={false} /> : null;
}

/** Cinémathèque : le cinéma de chaque pays, du plus accessible au plus pointu */
export function Cinematheque() {
  const open = useCinematheque((s) => s.open);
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
        <span className="pf-kicker">Cinémathèque</span>
        <h1>Le cinéma du monde,<br />pays par pays.</h1>
        <p>{COUNTRIES.length} pays et {plural(total)}, du plus accessible au plus pointu.</p>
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
          <span>{plural(countOf(c))}</span>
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
  // Les petits pays n'ont pas assez de films pour trois intertitres : une seule liste
  const split = n >= 12 && tiers.filter((t) => t.length).length > 1;
  const refs = useRef<(HTMLElement | null)[]>([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useStore.getState();
      if (e.key === 'Escape' && !st.detail && !st.picker && !st.player) openCountry(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Intertitre en cours de lecture, pour l'allumer dans la barre
  useEffect(() => {
    if (!split) return;
    const onScroll = () => {
      let cur = 0;
      refs.current.forEach((el, i) => { if (el && el.getBoundingClientRect().top < 200) cur = i; });
      setActive(cur);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [split]);

  const jump = (i: number) => {
    const el = refs.current[i];
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 140, behavior: 'smooth' });
  };

  let k = 0;
  const grid = (items: MetaPreview[]) => (
    <div className="grid pp-grid">
      {items.map((m) => {
        const i = k++;
        // Seules les premières affiches s'animent : les pays de plusieurs centaines de films restent fluides
        return i < 24
          ? <motion.div key={m.id} className="pp-cell" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.02 }}><Card item={m} /></motion.div>
          : <div key={m.id} className="pp-cell"><Card item={m} /></div>;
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
          <span className="pf-kicker">Cinémathèque · {c.region}</span>
          <h1><Flag code={c.code} className="pp-flag-lg" /> {c.name}</h1>
          <p>{plural(n)}{split ? ', du plus accessible au plus pointu' : ''}.</p>
        </div>
      </header>

      {split && (
        <nav className="pp-jump">
          {tiers.map((items, i) => items.length > 0 && (
            <button key={i} className={active === i ? 'is-on' : ''} onClick={() => jump(i)}>
              {TIERS[i].title} <em>{items.length}</em>
            </button>
          ))}
        </nav>
      )}

      <div className="pp-body">
        {split
          ? tiers.map((items, i) => items.length > 0 && (
            <section key={i} className="pp-tier" ref={(el) => { refs.current[i] = el; }}>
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
