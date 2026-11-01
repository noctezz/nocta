import { useEffect, useRef } from 'react';

// Ouverture de Vesper : l'étoile du soir trace le cercle de l'emblème, le V se révèle,
// un reflet le traverse, puis le nom s'écrit. Tout est piloté par une seule horloge
// (requestAnimationFrame) pour que chaque élément reste parfaitement synchronisé.
// Un clic ou une touche passe l'animation.

const DURATION = 5200;
const R = 360; // rayon du cercle (repère 1024 × 1024, comme l'icône)
const C = 2 * Math.PI * R;
// Le V de l'icône, en un seul contour : empattements, plein à gauche, délié à droite
const V_PATH = 'M300 265 L472 265 L472 277 L410 277 L530 640 L650 277 L588 277 L588 265 L725 265 L725 277 L664 277 L515 722 L498 722 L345 277 L300 277 Z';
const NAME = 'VESPER';

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOut = (x: number) => 1 - Math.pow(1 - x, 4);

export function VesperIntro({ onDone }: { onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(false);
  // L'appli se redessine pendant l'animation : la fin passe par une référence, pour ne pas la relancer
  const finish = useRef(onDone);
  finish.current = onDone;

  useEffect(() => {
    const el = root.current!;
    const q = <T extends Element>(s: string) => el.querySelector(s) as T;
    const ring = q<SVGCircleElement>('.vi-ring');
    const vLine = q<SVGPathElement>('.vi-v-line');
    const vFill = q<SVGPathElement>('.vi-v-fill');
    const sheen = q<SVGRectElement>('.vi-sheen');
    const star = q<SVGGElement>('.vi-star');
    const glint = q<SVGGElement>('.vi-glint');
    const emblem = q<SVGSVGElement>('.vi-emblem');
    const word = q<HTMLDivElement>('.vi-word');
    const letters = [...el.querySelectorAll<HTMLSpanElement>('.vi-word span')];
    const rule = q<HTMLDivElement>('.vi-rule');
    const vLen = vLine.getTotalLength();
    vLine.style.strokeDasharray = `${vLen}`;
    ring.style.strokeDasharray = `${C}`;

    // Poussière de lumière : quelques centaines de points qui dérivent lentement
    const cv = canvas.current!;
    const ctx = cv.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; };
    resize();
    window.addEventListener('resize', resize);
    const dust = Array.from({ length: 160 }, () => ({
      x: Math.random(), y: Math.random(), r: Math.random() * 1.1 + 0.25,
      v: Math.random() * 0.012 + 0.004, a: Math.random() * 0.5 + 0.15, p: Math.random() * Math.PI * 2,
    }));

    const skip = () => { if (!done.current) { done.current = true; finish.current(); } };
    let start = 0;
    let raf = 0;
    let exitAt = DURATION;
    const fastExit = () => { const now = performance.now() - start; if (now < exitAt - 700) exitAt = now + 700; };

    const frame = (now: number) => {
      if (!start) start = now;
      const t = now - start;
      const T = t / 1000;

      // 1. L'étoile apparaît puis trace le cercle (0,5 → 2,2 s)
      const pRing = easeInOut(seg(t, 500, 2200));
      ring.style.strokeDashoffset = `${C * (1 - pRing)}`;
      const ang = -Math.PI / 2 + pRing * Math.PI * 2;
      const sx = 512 + R * Math.cos(ang);
      const sy = 512 + R * Math.sin(ang);
      const appear = easeOut(seg(t, 150, 700));
      const landed = seg(t, 2200, 2700);
      star.setAttribute('transform', `translate(${sx} ${sy}) scale(${appear * (1 - landed * 0.65)})`);
      star.style.opacity = `${appear * (1 - landed)}`;
      // Elle se pose en haut du cercle et scintille : l'étoile du soir
      const tw = 0.75 + 0.25 * Math.sin(T * 3.1);
      glint.style.opacity = `${landed * tw}`;
      glint.setAttribute('transform', `translate(512 152) rotate(${T * 8}) scale(${0.8 + landed * 0.6})`);

      // 2. Le V se dessine, puis se remplit (1,5 → 3,1 s)
      vLine.style.strokeDashoffset = `${vLen * (1 - easeInOut(seg(t, 1500, 2700)))}`;
      vLine.style.opacity = `${1 - seg(t, 2700, 3200)}`;
      vFill.style.opacity = `${easeOut(seg(t, 2300, 3100))}`;
      // Un reflet traverse le V (3,0 → 3,9 s)
      const pSheen = easeInOut(seg(t, 3000, 3900));
      sheen.setAttribute('x', `${150 + pSheen * 800}`);

      // 3. Le nom (2,9 → 4,1 s) : les lettres se resserrent et sortent du flou
      const pWord = seg(t, 2900, 4100);
      word.style.letterSpacing = `${0.62 + 0.9 * (1 - easeOut(pWord))}em`;
      letters.forEach((s, i) => {
        const p = easeOut(seg(t, 2900 + i * 110, 3700 + i * 110));
        s.style.opacity = `${p}`;
        s.style.filter = `blur(${(1 - p) * 8}px)`;
        s.style.transform = `translateY(${(1 - p) * 10}px)`;
      });
      rule.style.transform = `scaleX(${easeInOut(seg(t, 3300, 4300))})`;

      // L'emblème respire à peine
      emblem.style.transform = `scale(${0.96 + 0.04 * easeOut(seg(t, 0, 4200))})`;

      // 4. Sortie (fin - 0,7 s) : léger zoom, flou et fondu vers l'appli
      const pExit = easeInOut(seg(t, exitAt - 700, exitAt));
      el.style.opacity = `${1 - pExit}`;
      (el.firstElementChild as HTMLElement).style.transform = `scale(${1 + pExit * 0.06})`;
      (el.firstElementChild as HTMLElement).style.filter = pExit ? `blur(${pExit * 6}px)` : '';

      // Poussière
      ctx.clearRect(0, 0, cv.width, cv.height);
      const fade = easeOut(seg(t, 0, 1500)) * (1 - pExit);
      for (const d of dust) {
        d.y -= d.v / 60;
        if (d.y < -0.02) { d.y = 1.02; d.x = Math.random(); }
        const a = d.a * fade * (0.6 + 0.4 * Math.sin(T * 1.7 + d.p));
        ctx.fillStyle = `rgba(242, 239, 232, ${a})`;
        ctx.beginPath();
        ctx.arc((d.x + Math.sin(T * 0.3 + d.p) * 0.004) * cv.width, d.y * cv.height, d.r * dpr, 0, Math.PI * 2);
        ctx.fill();
      }

      if (t >= exitAt) return skip();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const onKey = () => fastExit();
    window.addEventListener('keydown', onKey);
    el.addEventListener('pointerdown', fastExit);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div className="vi" ref={root} aria-label="Vesper">
      <div className="vi-stage">
        <canvas className="vi-dust" ref={canvas} />
        <div className="vi-glow" />
        <svg className="vi-emblem" viewBox="0 0 1024 1024" aria-hidden>
          <defs>
            <radialGradient id="vi-star-g">
              <stop offset="0" stopColor="#fff" stopOpacity="1" />
              <stop offset="0.18" stopColor="#f2efe8" stopOpacity="0.9" />
              <stop offset="0.45" stopColor="#f2efe8" stopOpacity="0.18" />
              <stop offset="1" stopColor="#f2efe8" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="vi-sheen-g" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset="0.5" stopColor="#fff" stopOpacity="0.85" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <clipPath id="vi-v-clip"><path d={V_PATH} /></clipPath>
          </defs>
          <circle className="vi-ring" cx="512" cy="512" r={R} transform="rotate(-90 512 512)" />
          <path className="vi-v-line" d={V_PATH} />
          <path className="vi-v-fill" d={V_PATH} />
          <g clipPath="url(#vi-v-clip)">
            <rect className="vi-sheen" x="-200" y="200" width="120" height="600" fill="url(#vi-sheen-g)" transform="skewX(-18)" />
          </g>
          <g className="vi-glint">
            <circle r="34" fill="url(#vi-star-g)" />
            <path d="M0 -26 L2.2 -2.2 L26 0 L2.2 2.2 L0 26 L-2.2 2.2 L-26 0 L-2.2 -2.2 Z" fill="#fff" opacity="0.9" />
          </g>
          <g className="vi-star">
            <circle r="60" fill="url(#vi-star-g)" />
            <circle r="5" fill="#fff" />
          </g>
        </svg>
        <div className="vi-word" aria-hidden>{[...NAME].map((c, i) => <span key={i}>{c}</span>)}</div>
        <div className="vi-rule" />
      </div>
    </div>
  );
}
