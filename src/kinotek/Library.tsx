import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { create } from 'zustand';
import { useProfile, useStore } from '../lib/store';
import type { MetaPreview } from '../lib/types';
import data from '../lib/cinematheque.json';

type FilmRow = [string, string, number];
export interface Country { code: string; name: string; region: string; hero: string; tiers: FilmRow[][] }

export const COUNTRIES = data as Country[];
const REGIONS = ['Europe', 'Amériques', 'Asie', 'Afrique', 'Océanie'];
export const TIERS = [
  { title: 'Première séance', lead: 'D’excellents films faciles d’accès. Par où commencer.' },
  { title: 'Ciné-club', lead: 'Les grands classiques et les films plus exigeants.' },
  { title: 'Séance de minuit', lead: 'Les films pointus, rares, radicaux.' },
];

export const backdrop = (id: string) => `https://images.metahub.space/background/medium/${id}/img`;
export const poster = (id: string) => `https://images.metahub.space/poster/medium/${id}/img`;
const countOf = (c: Country) => c.tiers.reduce((n, t) => n + t.length, 0);
export const films = (n: number) => `${n.toLocaleString('fr-FR')} film${n > 1 ? 's' : ''}`;
const itemOf = ([id, name, year]: FilmRow): MetaPreview => ({ id, type: 'movie', name, releaseInfo: String(year) });

/** Image floue et colorée derrière le verre : celle du pays ou du film survolé */
const useAmbient = create<{ id: string | null }>(() => ({ id: null }));
export const setAmbient = (id: string | null) => useAmbient.setState({ id });

export function Ambient() {
  const id = useAmbient((s) => s.id);
  return (
    <div className="kt-ambient" aria-hidden>
      <AnimatePresence>
        {id && <motion.img key={id} src={backdrop(id)} alt="" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.2 }} draggable={false} />}
      </AnimatePresence>
      <div className="kt-ambient-veil" />
    </div>
  );
}

/** Pays ouvert (gardé quand on ouvre la fiche d'un film) */
const useOpen = create<{ code: string | null }>(() => ({ code: null }));

export function Library({ onOpen }: { onOpen: (m: MetaPreview) => void }) {
  const code = useOpen((s) => s.code);
  const country = COUNTRIES.find((c) => c.code === code);
  // Le logo ramène à l'accueil (la bibliothèque est recréée)
  useEffect(() => () => useOpen.setState({ code: null }), []);
  return (
    <AnimatePresence mode="wait">
      {country
        ? <CountryView key={country.code} c={country} onOpen={onOpen} onBack={() => { useOpen.setState({ code: null }); window.scrollTo({ top: 0 }); }} />
        : <Home key="home" onPick={(c) => { useOpen.setState({ code: c }); window.scrollTo({ top: 0 }); }} />}
    </AnimatePresence>
  );
}

// ---------------------------------------------------------------- Accueil

function Home({ onPick }: { onPick: (code: string) => void }) {
  const groups = useMemo(() => REGIONS.map((r) => ({
    region: r,
    list: COUNTRIES.filter((c) => c.region === r).sort((a, b) => countOf(b) - countOf(a) || a.name.localeCompare(b.name, 'fr')),
  })).filter((g) => g.list.length), []);
  const total = useMemo(() => COUNTRIES.reduce((n, c) => n + countOf(c), 0), []);
  useEffect(() => { setAmbient(COUNTRIES[0]?.hero || null); }, []);

  return (
    <motion.main className="kt-page" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}>
      <header className="kt-hero">
        <h1>Le cinéma du monde.</h1>
        <p>{COUNTRIES.length} pays · {films(total)}</p>
      </header>
      {groups.map((g) => (
        <section key={g.region} className="kt-region">
          <h2>{g.region}</h2>
          <div className="kt-tiles">
            {g.list.map((c, i) => <CountryTile key={c.code} c={c} i={i} onPick={() => onPick(c.code)} />)}
          </div>
        </section>
      ))}
      <footer className="kt-foot">KinoteK</footer>
    </motion.main>
  );
}

function CountryTile({ c, i, onPick }: { c: Country; i: number; onPick: () => void }) {
  const [ok, setOk] = useState(true);
  return (
    <motion.button
      className="kt-tile kt-glass"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(i * 0.025, 0.35), duration: 0.55, ease: [0.2, 0.8, 0.2, 1] }}
      onMouseEnter={() => setAmbient(c.hero)}
      onFocus={() => setAmbient(c.hero)}
      onClick={onPick}
    >
      {ok && <img className="kt-tile-img" src={backdrop(c.hero)} alt="" loading="lazy" draggable={false} onError={() => setOk(false)} />}
      <span className="kt-tile-shade" />
      <span className="kt-shine" />
      <span className="kt-tile-label">
        <strong>{c.name}</strong>
        <small>{films(countOf(c))}</small>
      </span>
    </motion.button>
  );
}

// ---------------------------------------------------------------- Un pays

function CountryView({ c, onOpen, onBack }: { c: Country; onOpen: (m: MetaPreview) => void; onBack: () => void }) {
  const [ok, setOk] = useState(true);
  const tiers = useMemo(() => c.tiers.map((t) => t.map(itemOf)), [c]);
  const n = countOf(c);
  const split = n >= 12 && tiers.filter((t) => t.length).length > 1;
  const refs = useRef<(HTMLElement | null)[]>([]);
  const [active, setActive] = useState(0);
  useEffect(() => { setAmbient(c.hero); }, [c]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useStore.getState();
      if (e.key === 'Escape' && !st.detail && !st.player && !document.querySelector('.kt-sheet, .kt-drawer')) onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBack]);

  useEffect(() => {
    if (!split) return;
    const onScroll = () => {
      let cur = 0;
      refs.current.forEach((el, i) => { if (el && el.getBoundingClientRect().top < 220) cur = i; });
      setActive(cur);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [split]);

  const jump = (i: number) => {
    const el = refs.current[i];
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 150, behavior: 'smooth' });
  };

  let k = 0;
  const grid = (items: MetaPreview[]) => (
    <div className="kt-grid">
      {items.map((m) => <Poster key={m.id} m={m} i={k++} onOpen={() => onOpen(m)} />)}
    </div>
  );

  return (
    <motion.main className="kt-page kt-country" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}>
      <header className="kt-banner kt-glass">
        {ok && <img className="kt-banner-img" src={backdrop(c.hero)} alt="" draggable={false} onError={() => setOk(false)} />}
        <span className="kt-banner-shade" />
        <button className="kt-back kt-glass" onClick={onBack} aria-label="Tous les pays">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 18l-6-6 6-6" /></svg>
          Pays
        </button>
        <div className="kt-banner-text">
          <small>{c.region}</small>
          <h1>{c.name}</h1>
          <p>{films(n)}{split ? ' · du plus accessible au plus pointu' : ''}</p>
        </div>
      </header>

      {split && (
        <nav className="kt-segments kt-glass">
          {tiers.map((items, i) => items.length > 0 && (
            <button key={i} className={active === i ? 'is-on' : ''} onClick={() => jump(i)}>
              {active === i && <motion.span layoutId="kt-seg" className="kt-seg-pill" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
              <span className="kt-seg-label">{TIERS[i].title}<em>{items.length}</em></span>
            </button>
          ))}
        </nav>
      )}

      {split
        ? tiers.map((items, i) => items.length > 0 && (
          <section key={i} className="kt-tier" ref={(el) => { refs.current[i] = el; }}>
            <header>
              <h2>{TIERS[i].title}</h2>
              <p>{TIERS[i].lead}</p>
            </header>
            {grid(items)}
          </section>
        ))
        : <section className="kt-tier">{grid(tiers.flat())}</section>}
    </motion.main>
  );
}

function Poster({ m, i, onOpen }: { m: MetaPreview; i: number; onOpen: () => void }) {
  const profile = useProfile();
  const seen = !!profile?.watched?.[m.id];
  const prog = profile?.progress?.[m.id];
  const pct = prog && prog.duration ? Math.min(1, prog.position / prog.duration) : 0;
  const [ok, setOk] = useState(true);
  // Seules les premières affiches s'animent : les pays de plusieurs centaines de films restent fluides
  return (
    <button className={`kt-poster ${seen ? 'is-seen' : ''} ${i < 18 ? 'kt-in' : ''}`} style={i < 18 ? { animationDelay: `${i * 25}ms` } : undefined} onClick={onOpen} onMouseEnter={() => setAmbient(m.id)}>
      <span className="kt-poster-frame kt-glass">
        {ok
          ? <img src={poster(m.id)} alt={m.name} loading="lazy" decoding="async" draggable={false} onError={() => setOk(false)} />
          : <span className="kt-poster-alt">{m.name}</span>}
        <span className="kt-shine" />
        {seen && <span className="kt-seen" title="Vu">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </span>}
        {!seen && pct > 0.02 && <span className="kt-progress"><span style={{ width: `${pct * 100}%` }} /></span>}
      </span>
      <span className="kt-poster-title">{m.name}</span>
      <span className="kt-poster-year">{m.releaseInfo}</span>
    </button>
  );
}
