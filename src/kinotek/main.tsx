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

// Premier lancement : VO avec sous-titres français vérifiés, pas de thème saisonnier, un profil unique
try {
  if (!localStorage.getItem('kinotek-init')) {
    useStore.getState().updateSettings({ preferFrench: false, verifyLanguage: true, autoFrenchSubs: true, seasonalTheme: 'off', autoplayNext: false });
    localStorage.setItem('kinotek-init', '1');
  }
} catch { /* pas de stockage */ }

const overlay = new URLSearchParams(location.search).has('overlay');

// Lecteur épuré : ni mini-lecteur flottant (I) ni capture (C). Les touches sont arrêtées avant
// d'atteindre le lecteur de NOCTA, et leurs boutons sont masqués (kinotek.css).
if (overlay) {
  window.addEventListener('keydown', (e) => {
    if (!e.ctrlKey && !e.metaKey && !e.altKey && /^[iIcCpP]$/.test(e.key)) e.stopImmediatePropagation();
  }, true);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="never">
      {overlay ? <MpvOverlay /> : <KinotekApp />}
    </MotionConfig>
  </StrictMode>,
);
