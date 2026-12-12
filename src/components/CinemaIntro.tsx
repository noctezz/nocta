import { useEffect, useRef, useState } from 'react';
import { createNightIntro, LOGO_W, LOGO_Y, T } from '../lib/nightIntro';
import { playNightSound } from '../lib/nightSound';
import { useStore } from '../lib/store';
import { Logo } from './Logo';

// « La nuit tombe » : l'intro cinéma de NOCTA (option dans les Paramètres).
// L'image suit le temps du morceau choisi (ou de la bande-son de secours) : chaque moment fort
// tombe pile. Un clic ou une touche passe l'intro.

declare global {
  interface Window {
    /** Tests : fige l'intro sur un instant précis (secondes) */
    __nightIntroAt?: number;
  }
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

export function CinemaIntro({ onDone }: { onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const logo = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLDivElement>(null);
  const skipRef = useRef<() => void>(() => {});
  const finish = useRef(onDone);
  finish.current = onDone;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let scene: ReturnType<typeof createNightIntro>;
    try {
      scene = createNightIntro(canvas.current!, window.innerWidth, window.innerHeight);
    } catch {
      // Pas de WebGL : on passe directement à l'appli
      setFailed(true);
      finish.current();
      return;
    }
    const onResize = () => scene.resize(window.innerWidth, window.innerHeight);
    window.addEventListener('resize', onResize);

    // ---------- Horloge : le morceau choisi, sinon la bande-son de secours ----------
    let clock: () => number = () => -1;
    let fadeAudio: (s: number) => void = () => {};
    let audio: HTMLAudioElement | null = null;
    let blobUrl: string | null = null;
    let alive = true;
    const offset = useStore.getState().settings.introTrackOffset || 0;
    const frozen = typeof window.__nightIntroAt === 'number';

    const startSynth = () => {
      const s = playNightSound(0.8);
      if (s) { clock = s.clock; fadeAudio = s.fadeOut; return; }
      const t0 = performance.now();
      clock = () => T.start + (performance.now() - t0) / 1000;
    };

    (async () => {
      if (frozen) return;
      const track = await window.nocta?.introTrack?.get().catch(() => null);
      if (!alive) return;
      if (!track) return startSynth();
      blobUrl = URL.createObjectURL(new Blob([track.data], { type: track.mime }));
      const a = new Audio(blobUrl);
      audio = a;
      // Le morceau démarre directement sur le beat, avec un fondu très court (pas de « clac »)
      a.volume = 0;
      a.currentTime = offset + T.start;
      // Entre deux mises à jour de currentTime, l'horloge du navigateur prend le relais (image fluide)
      let base = { song: 0, at: 0 };
      a.addEventListener('timeupdate', () => { base = { song: a.currentTime - offset, at: performance.now() }; });
      const started = await a.play().then(() => true).catch(() => false);
      if (!alive) return;
      if (!started) return startSynth();
      base = { song: a.currentTime - offset, at: performance.now() };
      const fadeIn0 = performance.now();
      const fadeIn = () => { const k = (performance.now() - fadeIn0) / 150; a.volume = 0.9 * Math.min(1, k); if (k < 1 && alive) requestAnimationFrame(fadeIn); };
      fadeIn();
      clock = () => (a.paused ? a.currentTime - offset : base.song + (performance.now() - base.at) / 1000);
      fadeAudio = (s: number) => {
        const v0 = a.volume, t0 = performance.now();
        const step = () => {
          const k = (performance.now() - t0) / (s * 1000);
          a.volume = Math.max(0, v0 * (1 - k));
          if (k < 1) requestAnimationFrame(step); else a.pause();
        };
        step();
      };
    })();

    // ---------- Fin (naturelle ou passée) ----------
    let ending: number | null = null;
    const skip = () => {
      if (ending != null) return;
      ending = performance.now();
      fadeAudio(0.7);
    };
    skipRef.current = skip;
    const onKey = (e: KeyboardEvent) => { e.preventDefault(); e.stopImmediatePropagation(); skip(); };
    window.addEventListener('keydown', onKey, true);

    let raf = 0;
    const frame = () => {
      if (!alive) return;
      const t = frozen ? window.__nightIntroAt! : clock();
      if (t >= 0 || frozen) {
        const tt = Math.max(T.start, t);
        scene.render(tt);
        // Logo net, éclat de l'arrivée du beat, voile noir du début et de la fin
        if (logo.current) {
          const k = seg(tt, T.logo, T.logo + 1.2);
          logo.current.style.opacity = String(k * (1 - seg(tt, T.fade, T.end - 0.3)));
          logo.current.style.transform = `translate(-50%, -50%) scale(${0.97 + 0.03 * k + seg(tt, T.logo, T.end) * 0.04})`;
          logo.current.style.filter = `blur(${(1 - k) * 6}px)`;
        }
        if (flash.current) flash.current.style.opacity = String(tt >= T.drop ? Math.max(0, 0.85 * (1 - seg(tt, T.drop, T.drop + 0.6))) : 0);
        if (veil.current) {
          const out = ending != null ? seg(performance.now(), ending, ending + 700) : seg(tt, T.fade + 0.6, T.end);
          veil.current.style.opacity = String(Math.max(1 - seg(tt, T.start, T.start + 0.25), out));
        }
        if (hint.current) hint.current.style.opacity = String(seg(tt, T.start + 0.8, T.start + 1.4) * (1 - seg(tt, T.logo - 0.6, T.logo)) * 0.6);
        if (!frozen && (tt >= T.end || (ending != null && performance.now() - ending > 700))) {
          alive = false;
          finish.current();
          return;
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey, true);
      fadeAudio(0.3);
      if (audio) { const a = audio; setTimeout(() => a.pause(), 350); }
      if (blobUrl) { const u = blobUrl; setTimeout(() => URL.revokeObjectURL(u), 1000); }
      scene.dispose();
    };
  }, []);

  if (failed) return null;
  return (
    <div className="ci" onClick={() => skipRef.current()}>
      <canvas ref={canvas} className="ci-canvas" />
      <div ref={logo} className="ci-logo" style={{ top: `${LOGO_Y * 100}%`, width: `${LOGO_W * 100}vh` }}>
        <Logo height={100} glow />
      </div>
      <div ref={flash} className="ci-flash" />
      <div ref={veil} className="ci-veil" />
      <div ref={hint} className="ci-hint">Clic ou touche pour passer</div>
    </div>
  );
}
