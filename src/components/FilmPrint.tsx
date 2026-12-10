import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { printGradient, seenShare, stripes, type PrintData } from '../lib/filmPrint';

/**
 * L'empreinte du film sur sa fiche : une bande de couleurs, une par moment du film, d'après ce que
 * tu as vu. Rien ne s'affiche tant que le film n'a pas été (un peu) regardé dans NOCTA.
 */
export function FilmPrint({ id }: { id: string }) {
  const [data, setData] = useState<PrintData | null>(null);
  useEffect(() => {
    let alive = true;
    window.nocta?.planches?.print(id).then((d) => alive && setData(d)).catch(() => {});
    return () => { alive = false; };
  }, [id]);

  const s = useMemo(() => (data ? stripes(data, 320) : null), [data]);
  if (!s) return null;
  const share = seenShare(s);
  return (
    <motion.section className="fp" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
      <header className="fp-head">
        <span className="fp-title">L’empreinte du film</span>
        <span className="fp-note">{share >= 97 ? 'Le film entier, image par image' : `D’après ce que tu as vu · ${share} %`}</span>
      </header>
      <motion.div
        className="fp-band"
        style={{ backgroundImage: printGradient(s, 'rgba(255, 255, 255, 0.045)') }}
        initial={{ clipPath: 'inset(0 100% 0 0)' }}
        animate={{ clipPath: 'inset(0 0% 0 0)' }}
        transition={{ duration: 1.4, ease: [0.3, 0, 0.2, 1], delay: 0.15 }}
      />
    </motion.section>
  );
}
