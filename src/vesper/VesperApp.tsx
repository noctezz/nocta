import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useProfile, useStore } from '../lib/store';
import { fetchManifest, installAddon } from '../lib/addons';
import { errMsg } from '../lib/playback';
import { useBusy } from '../lib/ui';
import { installSpatialNav } from '../lib/spatialNav';
import { LoadingScreen } from '../components/LoadingScreen';
import { MpvBridge } from '../components/MpvBridge';
import { Player } from '../components/Player';
import { useUpdateState } from '../components/UpdateBanner';
import type { MetaPreview } from '../lib/types';
import { Home } from './Home';
import { Detail } from './Detail';
import { Settings } from './Settings';
import { initialOf, type Kind } from './data';
import { VesperIntro } from './Intro';

const KIND_KEY = 'vesper-kind';

export function VesperApp() {
  const activeProfileId = useStore((s) => s.activeProfileId);
  const player = useStore((s) => s.player);
  const storeDetail = useStore((s) => s.detail);
  const [kind, setKindState] = useState<Kind>(() => {
    try { return localStorage.getItem(KIND_KEY) === 'series' ? 'series' : 'movie'; } catch { return 'movie'; }
  });
  const [detail, setDetail] = useState<MetaPreview | null>(null);
  const [settings, setSettings] = useState(false);
  // Ouverture animée au lancement, sur PC seulement (la TV va droit à l'essentiel)
  const [intro, setIntro] = useState(() => window.nocta?.platform !== 'android');

  const setKind = (k: Kind) => {
    setKindState(k);
    try { localStorage.setItem(KIND_KEY, k); } catch { /* pas de stockage */ }
  };

  // Télécommande et clavier : flèches, OK, Retour
  useEffect(() => installSpatialNav(), []);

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

  // Une fonction de lecture partagée a demandé « la fiche » : celle de Vesper s'ouvre
  useEffect(() => {
    if (!storeDetail) return;
    setDetail(storeDetail.preview || { id: storeDetail.id, type: storeDetail.type as Kind, name: '' });
    useStore.getState().closeDetail();
  }, [storeDetail]);

  useEffect(() => { if (player) useBusy.getState().set(null, null); }, [player]);
  useEffect(() => {
    document.body.style.overflow = 'hidden';
  }, []);

  return (
    <div className="vesper-app">
      <AnimatePresence mode="wait">
        {!activeProfileId ? (
          <Gate key="gate" />
        ) : (
          <motion.div key="app" className="vs-shell" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.8 }}>
            <TopBar kind={kind} onKind={(k) => { setKind(k); setDetail(null); }} onHome={() => setDetail(null)} onSettings={() => setSettings(true)} />
            <AnimatePresence mode="wait">
              <motion.div key={kind} className="vs-page" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
                <Home kind={kind} onOpen={setDetail} />
              </motion.div>
            </AnimatePresence>
            <AnimatePresence>
              {detail && <Detail key={detail.id} item={detail} onClose={() => setDetail(null)} />}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>{settings && <Settings key="settings" onClose={() => setSettings(false)} />}</AnimatePresence>
      <AnimatePresence>
        {player && (player.engine === 'mpv'
          ? <MpvBridge key="mpv" />
          : <Player key={player.src + (player.videoId || '')} />)}
      </AnimatePresence>
      <Busy />
      {!player && <UpdateNote />}
      <Toasts />
      {intro && <VesperIntro onDone={() => setIntro(false)} />}
    </div>
  );
}

// ---------------------------------------------------------------- En-tête

function TopBar({ kind, onKind, onHome, onSettings }: { kind: Kind; onKind: (k: Kind) => void; onHome: () => void; onSettings: () => void }) {
  const profile = useProfile();
  return (
    <header className="vs-top">
      <div className="vs-logo">VESPER</div>
      <nav className="vs-nav">
        <button className="vs-nav-home" onClick={onHome}>Accueil</button>
        <div className="vs-nav-kinds">
          {(['movie', 'series'] as const).map((k) => (
            <button key={k} className={kind === k ? 'is-on' : ''} onClick={() => onKind(k)}>
              {k === 'movie' ? 'Films' : 'Séries'}
              {kind === k && <motion.span layoutId="vs-kind-line" className="vs-kind-line" transition={{ duration: 0.45, ease: [0.3, 0, 0.2, 1] }} />}
            </button>
          ))}
        </div>
      </nav>
      <div className="vs-top-right">
        {profile && <span className="vs-top-profile">{profile.name}</span>}
        <button className="vs-gear" onClick={onSettings} aria-label="Réglages">
          <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.1" aria-hidden>
            <circle cx="12" cy="12" r="3.2" />
            <path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6" />
            <circle cx="12" cy="12" r="7.2" />
          </svg>
        </button>
      </div>
    </header>
  );
}

// ---------------------------------------------------------------- Profils au lancement

function Gate() {
  const profiles = useStore((s) => s.profiles);
  const selectProfile = useStore((s) => s.selectProfile);
  return (
    <motion.div className="vs-gate" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.9 }} data-nav-scope>
      <div className="vs-logo vs-logo-lg">VESPER</div>
      <p className="vs-gate-ask">Qui regarde ce soir ?</p>
      <div className="vs-gate-list">
        {profiles.map((p, i) => (
          <motion.button
            key={p.id}
            className="vs-gate-item"
            onClick={() => selectProfile(p.id)}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35 + i * 0.08, duration: 0.6 }}
            data-nav-default={i === 0 || undefined}
          >
            <span className="vs-initial vs-initial-lg">{initialOf(p.name)}</span>
            <span>{p.name}</span>
          </motion.button>
        ))}
      </div>
    </motion.div>
  );
}

// ---------------------------------------------------------------- Chargement, messages, mise à jour

function Busy() {
  const { busy, cancel, set } = useBusy();
  return (
    <AnimatePresence>
      {busy && <LoadingScreen key="busy" info={busy} onBack={() => { if (cancel) cancel.cancelled = true; set(null, null); }} />}
    </AnimatePresence>
  );
}

function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);
  return (
    <div className="vs-toasts">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} className="vs-toast" onClick={() => dismiss(t.id)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} layout>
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
    <div className="vs-update">
      {busy ? (
        <span>{st.state === 'installing' ? 'Installation · Vesper va redémarrer' : `Mise à jour${st.progress ? ` · ${st.progress} %` : '…'}`}</span>
      ) : (
        <>
          <span>Version {st.version} disponible</span>
          <button onClick={() => window.nocta?.update.install()}>Installer</button>
          <button onClick={() => setLater(st.version || null)}>Plus tard</button>
        </>
      )}
    </div>
  );
}
