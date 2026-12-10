import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Camera, LayoutGrid, Play } from 'lucide-react';

// Écran de pause « cinéma » : après quelques secondes de pause, l'image s'assombrit doucement et
// laisse place au titre, au temps restant et à l'heure de fin. Les personnages à l'écran restent
// affichés par l'X-Ray, juste en dessous. PC seulement.

const DELAY = 4000;

/** « 1 h 12 restantes », « 38 min restantes » */
function left(sec: number) {
  const m = Math.max(1, Math.round(sec / 60));
  if (m < 60) return `${m} min restante${m > 1 ? 's' : ''}`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} restantes`;
}

/** « Fin à 23 h 42 » (avec la vitesse de lecture en cours) */
function endAt(sec: number, speed: number) {
  const d = new Date(Date.now() + (sec / (speed || 1)) * 1000);
  return `Fin à ${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`;
}

export function PauseScreen({ active, title, subtitle, credits, time, duration, speed, onPlay, onPlanche, onCapture }: {
  /** Pause « calme » : pas de chargement, de menu ouvert ni de fenêtre par-dessus */
  active: boolean;
  title: string;
  subtitle?: string;
  credits?: string;
  time: number;
  duration: number;
  speed: number;
  onPlay: () => void;
  /** Planche disponible (films) */
  onPlanche?: () => void;
  /** Capture de l'image en cours */
  onCapture?: () => void;
}) {
  const [shown, setShown] = useState(false);
  const [, tick] = useState(0);

  useEffect(() => {
    if (!active) { setShown(false); return; }
    const t = setTimeout(() => setShown(true), DELAY);
    return () => clearTimeout(t);
  }, [active]);

  // L'heure de fin avance avec l'horloge pendant la pause
  useEffect(() => {
    if (!shown) return;
    const t = setInterval(() => tick((n) => n + 1), 20000);
    return () => clearInterval(t);
  }, [shown]);

  const rest = duration > 0 ? Math.max(0, duration - time) : 0;
  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          className="ps"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.25 } }}
          transition={{ duration: 1.4, ease: [0.3, 0, 0.2, 1] }}
        >
          <motion.div
            className="ps-body"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.5, ease: [0.2, 0, 0, 1] }}
          >
            <span className="ps-kicker">En pause</span>
            <h1 className="ps-title">{title}</h1>
            {(subtitle || credits) && <p className="ps-sub">{subtitle || credits}</p>}
            {rest > 0 && (
              <p className="ps-time">
                <span>{left(rest)}</span>
                <i />
                <strong>{endAt(rest, speed)}</strong>
              </p>
            )}
            <div className="ps-actions">
              <button className="btn btn-white" onClick={onPlay}><Play size={20} fill="currentColor" /> Reprendre</button>
              {onPlanche && (
                <button className="btn btn-glass" onClick={onPlanche}><LayoutGrid size={19} /> Créer la planche <kbd>P</kbd></button>
              )}
              {onCapture && (
                <button className="btn btn-glass" onClick={onCapture}><Camera size={19} /> Capturer l’image <kbd>C</kbd></button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
