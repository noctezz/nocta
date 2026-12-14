// KinoteK : la Cinémathèque de NOCTA en appli à part, sans profils ni recherche.
// Ce fichier sert aussi la fenêtre du lecteur (?overlay) : le lecteur de NOCTA, aux couleurs de KinoteK.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import '@fontsource-variable/inter';
import '../styles.css';
import './kinotek.css';
import { useStore } from '../lib/store';
import { MpvOverlay } from '../components/MpvOverlay';
import { KinotekApp } from './KinotekApp';

if (window.nocta?.platform) document.documentElement.dataset.platform = window.nocta.platform;
document.documentElement.dataset.season = 'none';

const overlay = new URLSearchParams(location.search).has('overlay');

// Réglages de KinoteK, appliqués à chaque lancement : langue originale avec sous-titres français
// vérifiés, la 4K d'abord (sinon la 1080p), et aucun extra de NOCTA (Ambilight, X-Ray, thème saisonnier)
if (!overlay) {
  useStore.getState().updateSettings({
    preferFrench: false, verifyLanguage: true, autoFrenchSubs: true, seasonalTheme: 'off', autoplayNext: false,
    hideUhd: false, maxResolution: 2160, ambilight: 'off', xrayOnPause: false,
  });
}

// Lecteur épuré : ni mini-lecteur flottant (I), ni capture (C), ni planche (P), ni Ambilight (L),
// ni X-Ray (X). Les touches sont arrêtées avant d'atteindre le lecteur de NOCTA, et leurs boutons
// sont masqués (kinotek.css).
if (overlay) {
  window.addEventListener('keydown', (e) => {
    if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[iIcCpPlLxX]$/.test(e.key)) e.stopImmediatePropagation();
  }, true);
}

// Ctrl + Q quitte KinoteK, depuis l'appli comme depuis le lecteur
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'q' || e.key === 'Q')) { e.preventDefault(); void window.nocta?.quit?.(); }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="never">
      {overlay ? <MpvOverlay /> : <KinotekApp />}
    </MotionConfig>
  </StrictMode>,
);
