import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useStore } from '../lib/store';
import { fetchManifest, installAddon } from '../lib/addons';
import { errMsg } from '../lib/playback';
import { useBusy } from '../lib/ui';
import { MpvBridge } from '../components/MpvBridge';
import { Player } from '../components/Player';
import { useUpdateState } from '../components/UpdateBanner';
import type { MetaPreview } from '../lib/types';
import { Library, REGIONS, backToHome, goRegion, openCountry, resetHome, useNav } from './Library';
import { FilmSheet } from './Film';
import { Settings } from './Settings';
import { playFilm } from './play';
import { ResumeButton } from './Resume';

/** KinoteK : la Cinémathèque, directement, sans profils */
export function KinotekApp() {
  const profiles = useStore((s) => s.profiles);
  const activeProfileId = useStore((s) => s.activeProfileId);
  const player = useStore((s) => s.player);
  const picker = useStore((s) => s.picker);
  const storeDetail = useStore((s) => s.detail);
  const [film, setFilm] = useState<MetaPreview | null>(null);
  const [settings, setSettings] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  // En-tête en verre dès qu'on fait défiler
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Un seul profil, choisi tout seul (la progression et les films vus y sont gardés)
  useEffect(() => {
    const st = useStore.getState();
    if (st.activeProfileId && st.profiles.some((p) => p.id === st.activeProfileId)) return;
    const id = st.profiles[0]?.id || st.upsertProfile({ name: 'KinoteK', avatar: { kind: 'emoji', emoji: '🎞️', bg: '#111' } });
    st.selectProfile(id);
  }, [profiles.length, activeProfileId]);

  // Manifests des addons rafraîchis au démarrage
  useEffect(() => {
    const { addons, setAddons } = useStore.getState();
    Promise.all(addons.map((a) => fetchManifest(a.url).then((manifest) => ({ ...a, manifest })).catch(() => a)))
      .then((fresh) => {
        const current = useStore.getState().addons;
        setAddons(current.map((a) => fresh.find((f) => f.url === a.url) || a));
      });
  }, []);

  // Bouton « Install » d'une page de configuration d'addon
  useEffect(() => window.nocta?.addons?.onInstall((url) => {
    const { toast } = useStore.getState();
    installAddon(url)
      .then(({ manifest, updated }) => toast(`${manifest.name} ${updated ? 'mis à jour' : 'installé'}`, 'success'))
      .catch((e) => toast(`Installation impossible : ${errMsg(e)}`, 'error'));
  }), []);

  // « Essayer une autre source » depuis le lecteur : une autre source en VO, sans liste à choisir
  useEffect(() => {
    if (!picker) return;
    useStore.getState().closePicker();
    void playFilm(picker.meta, undefined, true);
  }, [picker]);

  // Une fonction partagée a demandé « la fiche » : celle de KinoteK s'ouvre
  useEffect(() => {
    if (!storeDetail) return;
    setFilm(storeDetail.preview || { id: storeDetail.id, type: 'movie', name: '' });
    useStore.getState().closeDetail();
  }, [storeDetail]);

  useEffect(() => { if (player) useBusy.getState().set(null, null); }, [player]);

  // Boutons « Précédent » et « Suivant » de la souris (et touches du clavier), comme dans un
  // navigateur : Précédent ferme ce qui est ouvert ou revient à l'accueil ; Suivant refait ce que
  // Précédent a défait (rouvre le pays ou la fiche). Une nouvelle navigation efface « Suivant ».
  const code = useNav((s) => s.code);
  const ahead = useRef<({ kind: 'film'; film: MetaPreview } | { kind: 'country'; code: string } | { kind: 'settings' })[]>([]);
  const byHistory = useRef(false);
  useEffect(() => {
    if (byHistory.current) { byHistory.current = false; return; }
    if (film || code || settings) ahead.current = [];
  }, [film, code, settings]);

  useEffect(() => {
    const back = () => {
      if (useStore.getState().player) return;
      byHistory.current = true;
      if (settings) { setSettings(false); ahead.current.push({ kind: 'settings' }); }
      else if (film) { ahead.current.push({ kind: 'film', film }); setFilm(null); }
      else if (code) { ahead.current.push({ kind: 'country', code }); backToHome(); }
      else byHistory.current = false;
    };
    const forward = () => {
      if (useStore.getState().player) return;
      const step = ahead.current.pop();
      if (!step) return;
      byHistory.current = true;
      if (step.kind === 'settings') setSettings(true);
      else if (step.kind === 'film') setFilm(step.film);
      else openCountry(step.code);
    };
    const onMouse = (e: MouseEvent) => {
      if (e.button === 3) { e.preventDefault(); back(); }
      if (e.button === 4) { e.preventDefault(); forward(); }
    };
    const block = (e: MouseEvent) => { if (e.button === 3 || e.button === 4) e.preventDefault(); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'BrowserBack') { e.preventDefault(); back(); }
      if (e.key === 'BrowserForward') { e.preventDefault(); forward(); }
    };
    window.addEventListener('mouseup', onMouse);
    window.addEventListener('mousedown', block);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('mouseup', onMouse); window.removeEventListener('mousedown', block); window.removeEventListener('keydown', onKey); };
  }, [settings, film, code]);

  return (
    <div className="kt-app">
      <header className={`kt-top ${scrolled ? 'is-solid' : ''}`}>
        <button className="kt-logo" onClick={() => { setFilm(null); resetHome(); }} aria-label="Accueil">KinoteK</button>
        <Regions />
        <div className="kt-top-right">
        <ResumeButton />
        <button className="kt-gear" onClick={() => setSettings(true)} aria-label="Réglages">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          </svg>
        </button>
        </div>
      </header>

      <Library onOpen={setFilm} />

      <AnimatePresence>{film && <FilmSheet key={film.id} item={film} onClose={() => setFilm(null)} />}</AnimatePresence>
      <AnimatePresence>{settings && <Settings key="settings" onClose={() => setSettings(false)} />}</AnimatePresence>
      <AnimatePresence>
        {player && (player.engine === 'mpv' ? <MpvBridge key="mpv" /> : <Player key={player.src + (player.videoId || '')} />)}
      </AnimatePresence>
      <Busy />
      {!player && <UpdateNote />}
      <Toasts />
    </div>
  );
}

/** Les continents, discrets, en haut de l'accueil */
function Regions() {
  const code = useNav((s) => s.code);
  const region = useNav((s) => s.region);
  if (code) return <span className="kt-regions" />;
  return (
    <nav className="kt-regions">
      {REGIONS.map((r) => (
        <button key={r} className={region === r ? 'is-on' : ''} onClick={() => goRegion(r)}>{r}</button>
      ))}
    </nav>
  );
}

// ---------------------------------------------------------------- Chargement, messages, mise à jour

function Busy() {
  const { busy, cancel, set } = useBusy();
  const bg = busy?.meta?.id?.startsWith('tt') ? `https://images.metahub.space/background/medium/${busy.meta.id}/img` : undefined;
  return (
    <AnimatePresence>
      {busy && (
        <motion.div key="busy" className="kt-busy" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
          {bg && <img className="kt-busy-bg" src={bg} alt="" draggable={false} />}
          <motion.div className="kt-busy-card kt-glass" initial={{ scale: 0.96, y: 10 }} animate={{ scale: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}>
            <span className="kt-spinner" />
            <strong>{busy.title}</strong>
            <small>{busy.status || 'Chargement…'}</small>
            <button className="kt-text-btn" onClick={() => { if (cancel) cancel.cancelled = true; set(null, null); }}>Annuler</button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="kt-toasts">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} className="kt-toast kt-glass" onClick={() => dismiss(t.id)} initial={{ opacity: 0, y: 12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} layout>
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function UpdateNote() {
  const [st] = useUpdateState();
  const [later, setLater] = useState<string | null>(null);
  if (!st) return null;
  const busy = st.state === 'downloading' || st.state === 'installing';
  if (!busy && !(st.state === 'available' && later !== st.version)) return null;
  return (
    <div className="kt-update kt-glass">
      {busy ? (
        <span>{st.state === 'installing' ? 'Installation · KinoteK va redémarrer' : `Mise à jour${st.progress ? ` · ${st.progress} %` : '…'}`}</span>
      ) : (
        <>
          <span>Version {st.version} disponible</span>
          <button className="kt-pill kt-pill-sm" onClick={() => window.nocta?.update.install()}>Installer</button>
          <button className="kt-text-btn" onClick={() => setLater(st.version || null)}>Plus tard</button>
        </>
      )}
    </div>
  );
}
