import { useRef } from 'react';
import { Maximize2, Pause, Play, Scaling, X } from 'lucide-react';

// Mini-lecteur flottant : la vidéo seule, et au survol quelques commandes discrètes. On le déplace
// en le faisant glisser, double-clic pour revenir en grand.

const bridge = () => window.nocta!.player;

export function PipControls({ paused, pct, title, onPlay, onExpand, onClose }: {
  paused: boolean;
  pct: number;
  title: string;
  onPlay: () => void;
  onExpand: () => void;
  onClose: () => void;
}) {
  const drag = useRef<{ x: number; y: number; moved: number; pending: [number, number]; raf: number } | null>(null);

  const flush = () => {
    const d = drag.current;
    if (!d) return;
    d.raf = 0;
    const [dx, dy] = d.pending;
    d.pending = [0, 0];
    if (dx || dy) bridge().pipMove?.(dx, dy);
  };

  return (
    <div className="pip">
      <div
        className="pip-hit"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.screenX, y: e.screenY, moved: 0, pending: [0, 0], raf: 0 };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.screenX - d.x, dy = e.screenY - d.y;
          if (!dx && !dy) return;
          d.x = e.screenX; d.y = e.screenY;
          d.moved += Math.abs(dx) + Math.abs(dy);
          d.pending = [d.pending[0] + dx, d.pending[1] + dy];
          if (!d.raf) d.raf = requestAnimationFrame(flush);
        }}
        onPointerUp={() => {
          const d = drag.current;
          drag.current = null;
          if (d?.raf) cancelAnimationFrame(d.raf);
          if (d && d.pending[0] + d.pending[1]) bridge().pipMove?.(d.pending[0], d.pending[1]);
          // Un simple clic (sans déplacement) met en pause ou relance
          if (d && d.moved < 5) onPlay();
        }}
        onDoubleClick={onExpand}
      />
      <div className="pip-top">
        <span className="pip-title">{title}</span>
        <button onClick={() => bridge().pipSize?.()} title="Changer la taille"><Scaling size={16} /></button>
        <button onClick={onExpand} title="Revenir en grand (I)"><Maximize2 size={16} /></button>
        <button onClick={onClose} title="Fermer le lecteur"><X size={17} /></button>
      </div>
      <button className={`pip-play ${paused ? 'is-paused' : ''}`} onClick={onPlay} aria-label={paused ? 'Lecture' : 'Pause'}>
        {paused ? <Play size={30} fill="currentColor" /> : <Pause size={30} fill="currentColor" />}
      </button>
      <div className="pip-bar"><div style={{ width: `${pct}%` }} /></div>
    </div>
  );
}
