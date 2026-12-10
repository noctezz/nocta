import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Camera, Check, Download, LayoutGrid, Loader2, Play, X } from 'lucide-react';
import { composePlanche, captionOf, type PlancheInfo } from '../lib/planche';
import { formatTime } from '../lib/playback';

// Planches de film, dans le lecteur : la touche P (ou le bouton) compose la planche de ce qui a été
// vu jusque-là ; au générique de fin, NOCTA propose celle du film entier.

const api = () => window.nocta?.planches;
const cmd = (...a: any[]) => window.nocta!.player.cmd(...a);

/** Planches et captures : seulement dans NOCTA (pas Mini ni Vesper) */
export function useGalleryAvailable() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    let alive = true;
    api()?.available().then((v) => alive && setOk(!!v)).catch(() => {});
    return () => { alive = false; };
  }, []);
  return ok;
}

interface Props {
  /** Captures d'image (films et séries) */
  enabled: boolean;
  /** Planches (films seulement) */
  planches: boolean;
  /** Épisode en cours (légende des captures) */
  subtitle?: string;
  /** Identifie la vidéo en cours (la proposition de fin n'apparaît qu'une fois par film) */
  videoKey: string;
  info: PlancheInfo;
  time: number;
  duration: number;
  paused: boolean;
  eof: boolean;
}

type Shown = { url: string; id: string; full: boolean; upTo: number };

export function PlancheLayer({ enabled, planches, subtitle, videoKey, info, time, duration, paused, eof }: Props) {
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<Shown | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [offer, setOffer] = useState(false);
  const offered = useRef<string | null>(null);
  const resumeAfter = useRef(false);
  const latest = useRef({ time, duration, paused, info });
  latest.current = { time, duration, paused, info };

  // ---------- Capture d'image (touche C) ----------
  const [shot, setShot] = useState<{ n: number; thumb?: string; error?: boolean } | null>(null);
  const shooting = useRef(false);
  const capture = async () => {
    if (shooting.current || shown) return;
    shooting.current = true;
    const n = Date.now();
    setShot({ n });
    try {
      const { thumb } = await api()!.capture({ title: info.title, subtitle, year: info.year });
      setShot((s) => (s?.n === n ? { n, thumb } : s));
    } catch {
      setShot((s) => (s?.n === n ? { n, error: true } : s));
    } finally {
      shooting.current = false;
      setTimeout(() => setShot((s) => (s?.n === n ? null : s)), 3500);
    }
  };

  const make = async (full: boolean) => {
    if (!planches || busy || shown) return;
    setOffer(false);
    setBusy(true);
    try {
      const r = await api()!.tiles();
      if (!r.ok) {
        setMessage('Pas encore assez d’images pour une planche : regarde encore quelques minutes.');
        setTimeout(() => setMessage(null), 4500);
        return;
      }
      const { time: t, paused: p, info: inf } = latest.current;
      const url = await composePlanche(r.tiles.map((x) => x.url), inf);
      const { id } = await api()!.save({ dataUrl: url, ...inf, upTo: Math.round(t), full });
      resumeAfter.current = !p;
      if (!p) cmd('set_property', 'pause', true);
      setSaved(false);
      setShown({ url, id, full, upTo: t });
    } catch {
      setMessage('La planche n’a pas pu être créée.');
      setTimeout(() => setMessage(null), 4500);
    } finally {
      setBusy(false);
    }
  };

  const closeView = () => {
    setShown(null);
    if (resumeAfter.current) cmd('set_property', 'pause', false);
    resumeAfter.current = false;
  };

  // Touche P ; Échap ferme la planche (sans fermer le lecteur)
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (shown && (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeView();
        return;
      }
      if (shown) { e.stopImmediatePropagation(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.key === 'p' || e.key === 'P') && planches) {
        e.preventDefault();
        e.stopImmediatePropagation();
        make(false);
      }
      if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        e.stopImmediatePropagation();
        capture();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  // Générique de fin : la planche du film entier est proposée (une fois par film)
  useEffect(() => {
    if (!enabled || !planches || offered.current === videoKey || duration < 20 * 60) return;
    if (eof || time / duration >= 0.93) {
      offered.current = videoKey;
      setOffer(true);
    }
  }, [enabled, planches, videoKey, time, duration, eof]);
  useEffect(() => {
    if (!offer) return;
    const t = setTimeout(() => setOffer(false), 25000);
    return () => clearTimeout(t);
  }, [offer]);

  if (!enabled) return null;
  return (
    <>
      {/* Capture : un éclair blanc, puis la miniature en bas à droite */}
      <AnimatePresence>
        {shot && (
          <motion.div key={`f${shot.n}`} className="pl-flash" initial={{ opacity: 0.55 }} animate={{ opacity: 0 }} transition={{ duration: 0.5 }} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {shot && (shot.thumb || shot.error) && (
          <motion.div key={`c${shot.n}`} className="pl-shot" initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10 }}>
            {shot.thumb && <img src={shot.thumb} alt="" />}
            <div>
              <strong>{shot.error ? 'La capture n’a pas pu être faite' : <><Camera size={15} /> Image capturée</>}</strong>
              {!shot.error && <span>Rangée dans « Mes planches »</span>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {offer && !shown && (
          <motion.div className="pl-offer" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }}>
            <LayoutGrid size={20} />
            <div>
              <strong>La planche du film est prête</strong>
              <span>Les 9 plus belles images de ce que tu as vu</span>
            </div>
            <button className="pl-offer-go" onClick={() => make(true)}>Voir</button>
            <button className="pl-offer-x" onClick={() => setOffer(false)} aria-label="Fermer"><X size={16} /></button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {(busy || message) && !shown && (
          <motion.div className="pl-toast" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {busy ? <><Loader2 size={16} className="spin" /> Composition de la planche…</> : message}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {shown && (
          <motion.div className="pl-view" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }} onMouseDown={(e) => e.target === e.currentTarget && closeView()}>
            <motion.img
              src={shown.url}
              alt={captionOf(info)}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, ease: [0.2, 0, 0, 1] }}
            />
            <div className="pl-view-bar">
              <div className="pl-view-text">
                <strong>{shown.full ? 'Le film entier' : `Ce que tu as vu, jusqu’à ${formatTime(shown.upTo)}`}</strong>
                <span>Rangée dans « Mes planches » (menu de ton profil)</span>
              </div>
              <button className="btn btn-glass" disabled={saved} onClick={() => api()!.export(shown.id).then(() => setSaved(true)).catch(() => {})}>
                {saved ? <><Check size={18} /> Enregistrée dans Images</> : <><Download size={18} /> Enregistrer dans Images</>}
              </button>
              <button className="btn btn-white" onClick={closeView}><Play size={18} /> {resumeAfter.current ? 'Reprendre le film' : 'Fermer'}</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
