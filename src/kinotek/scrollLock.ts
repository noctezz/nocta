import { useEffect } from 'react';

/** Bloque le défilement de la page derrière une fiche ou un panneau ouvert (la position est gardée) */
let locks = 0;
export function useScrollLock() {
  useEffect(() => {
    if (locks++ === 0) document.documentElement.classList.add('kt-locked');
    return () => { if (--locks === 0) document.documentElement.classList.remove('kt-locked'); };
  }, []);
}
