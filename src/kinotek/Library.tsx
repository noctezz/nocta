import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { create } from 'zustand';
import { useProfile, useStore } from '../lib/store';
import type { MetaPreview } from '../lib/types';
import data from '../lib/cinematheque.json';

type FilmRow = [string, string, number];
export interface Country { code: string; name: string; region: string; hero: string; tiers: FilmRow[][] }

export const COUNTRIES = data as Country[];
export const REGIONS = ['Europe', 'Amériques', 'Asie', 'Afrique', 'Océanie'];
export const TIERS = [
  { title: 'Première séance', lead: 'D’excellents films faciles d’accès. Par où commencer.' },
  { title: 'Ciné-club', lead: 'Les grands classiques et les films plus exigeants.' },
  { title: 'Séance de minuit', lead: 'Les films pointus, rares, radicaux.' },
];

export const backdrop = (id: string) => `https://images.metahub.space/background/medium/${id}/img`;
const countOf = (c: Country) => c.tiers.reduce((n, t) => n + t.length, 0);
export const films = (n: number) => `${n.toLocaleString('fr-FR')} film${n > 1 ? 's' : ''}`;
const itemOf = ([id, name, year]: FilmRow): MetaPreview => ({ id, type: 'movie', name, releaseInfo: String(year) });
const regionId = (r: string) => `kt-region-${r.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()}`;

/** Pays ouvert, et position de l'accueil (retrouvée en revenant d'un pays) */
export const useNav = create<{ code: string | null; homeY: number; region: string }>(() => ({ code: null, homeY: 0, region: REGIONS[0] }));
const openCountry = (code: string) => {
  useNav.setState({ code, homeY: window.scrollY });
  window.scrollTo({ top: 0 });
};
/** Retour à l'accueil depuis un pays ; false si on y est déjà */
export function backToHome(): boolean {
  if (!useNav.getState().code) return false;
  useNav.setState({ code: null });
  return true;
}
/** Remonte en haut de l'accueil (logo) */
export function resetHome() {
  useNav.setState({ code: null, homeY: 0 });
  window.scrollTo({ top: 0 });
}
export function goRegion(r: string) {
  const el = document.getElementById(regionId(r));
  if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 118, behavior: 'smooth' });
}

export function Library({ onOpen }: { onOpen: (m: MetaPreview) => void }) {
  const code = useNav((s) => s.code);
  const country = COUNTRIES.find((c) => c.code === code);
  return (
    <AnimatePresence mode="wait" initial={false}>
      {country ? <CountryView key={country.code} c={country} onOpen={onOpen} /> : <Home key="home" />}
    </AnimatePresence>
  );
}

// ---------------------------------------------------------------- Accueil

function Home() {
  const groups = useMemo(() => REGIONS.map((r) => ({
    region: r,
    list: COUNTRIES.filter((c) => c.region === r).sort((a, b) => countOf(b) - countOf(a) || a.name.localeCompare(b.name, 'fr')),
  })).filter((g) => g.list.length), []);
  const total = useMemo(() => COUNTRIES.reduce((n, c) => n + countOf(c), 0), []);

  // Retour d'un pays : on retrouve l'accueil là où on l'avait laissé
  useLayoutEffect(() => { window.scrollTo({ top: useNav.getState().homeY }); }, []);

  // Continent en cours de lecture (souligné dans l'en-tête)
  useEffect(() => {
    const onScroll = () => {
      let cur = REGIONS[0];
      for (const r of REGIONS) {
        const el = document.getElementById(regionId(r));
        if (el && el.getBoundingClientRect().top < 220) cur = r;
      }
      if (useNav.getState().region !== cur) useNav.setState({ region: cur });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <motion.main className="kt-page" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
      <header className="kt-hero">
        <h1>Le cinéma du monde.</h1>
        <p>{COUNTRIES.length} pays · {films(total)}, du plus accessible au plus pointu.</p>
      </header>
      {groups.map((g) => (
        <section key={g.region} id={regionId(g.region)} className="kt-region">
          <h2>{g.region}<span>{g.list.length} pays</span></h2>
          <div className="kt-tiles">
            {g.list.map((c) => <CountryTile key={c.code} c={c} />)}
          </div>
        </section>
      ))}
      <footer className="kt-foot">KINOTEK</footer>
    </motion.main>
  );
}

function CountryTile({ c }: { c: Country }) {
  const [ok, setOk] = useState(true);
  return (
    <button className="kt-tile" onClick={() => openCountry(c.code)}>
      <span className="kt-tile-frame">
        {ok && <img src={backdrop(c.hero)} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setOk(false)} />}
      </span>
      <span className="kt-tile-name">{c.name}</span>
      <span className="kt-tile-count">{films(countOf(c))}</span>
    </button>
  );
}

// ---------------------------------------------------------------- Un pays

function CountryView({ c, onOpen }: { c: Country; onOpen: (m: MetaPreview) => void }) {
  const [ok, setOk] = useState(true);
  const tiers = useMemo(() => c.tiers.map((t) => t.map(itemOf)), [c]);
  const n = countOf(c);
  const split = n >= 12 && tiers.filter((t) => t.length).length > 1;
  const refs = useRef<(HTMLElement | null)[]>([]);
  const [active, setActive] = useState(0);

  useLayoutEffect(() => { window.scrollTo({ top: 0 }); }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useStore.getState();
      if (e.key === 'Escape' && !st.player && !document.querySelector('.kt-sheet, .kt-drawer')) backToHome();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 130, behavior: 'smooth' });
  };

  let k = 0;
  const grid = (items: MetaPreview[]) => (
    <div className="kt-grid">
      {items.map((m) => <Still key={m.id} m={m} i={k++} onOpen={() => onOpen(m)} />)}
    </div>
  );

  return (
    <motion.main className="kt-country" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
      <header className="kt-banner">
        {ok && <img className="kt-banner-img" src={backdrop(c.hero)} alt="" draggable={false} onError={() => setOk(false)} />}
        <span className="kt-banner-shade" />
        <div className="kt-banner-text">
          <button className="kt-back" onClick={backToHome}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 18l-6-6 6-6" /></svg>
            Tous les pays
          </button>
          <small>{c.region}</small>
          <h1>{c.name}</h1>
          <p>{films(n)}{split ? ', du plus accessible au plus pointu' : ''}</p>
        </div>
      </header>

      {split && (
        <nav className="kt-tabs">
          {tiers.map((items, i) => items.length > 0 && (
            <button key={i} className={active === i ? 'is-on' : ''} onClick={() => jump(i)}>
              {TIERS[i].title}<em>{items.length}</em>
            </button>
          ))}
        </nav>
      )}

      <div className="kt-page kt-page-tight">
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
      </div>
    </motion.main>
  );
}

/** Un film : une image tirée du film, le titre et l'année */
function Still({ m, i, onOpen }: { m: MetaPreview; i: number; onOpen: () => void }) {
  const profile = useProfile();
  const seen = !!profile?.watched?.[m.id];
  const prog = profile?.progress?.[m.id];
  const pct = prog && prog.duration ? Math.min(1, prog.position / prog.duration) : 0;
  const [ok, setOk] = useState(true);
  return (
    <button className={`kt-still ${seen ? 'is-seen' : ''} ${i < 16 ? 'kt-in' : ''}`} style={i < 16 ? { animationDelay: `${i * 22}ms` } : undefined} onClick={onOpen}>
      <span className="kt-still-frame">
        {ok
          ? <img src={backdrop(m.id)} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setOk(false)} />
          : <span className="kt-still-alt">{m.name}</span>}
        {seen && <span className="kt-seen">Vu</span>}
        {!seen && pct > 0.02 && <span className="kt-progress"><span style={{ width: `${pct * 100}%` }} /></span>}
      </span>
      <span className="kt-still-title">{m.name}</span>
      <span className="kt-still-year">{m.releaseInfo}</span>
    </button>
  );
}
