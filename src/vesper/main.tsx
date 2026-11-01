// Vesper : une appli à part entière (profils, addons et progression propres), sobre et en noir et blanc.
// Ce fichier sert aussi la fenêtre du lecteur (?overlay), habillée en noir et blanc.
// Sur la TV (Android), le pont avec l'appareil doit exister avant tout le reste
import '../platform/android';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import '@fontsource-variable/bodoni-moda';
import '@fontsource-variable/jost';
import '../styles.css';
import './vesper.css';
import { useStore } from '../lib/store';
import { MpvOverlay } from '../components/MpvOverlay';
import { VesperApp } from './VesperApp';
import { installPreset } from './preset';

if (window.nocta?.platform) document.documentElement.dataset.platform = window.nocta.platform;
document.documentElement.dataset.season = 'none';

// Premier lancement : réglages de Vesper (VO, sous-titres français, pas de thème saisonnier)
try {
  if (!localStorage.getItem('vesper-init')) {
    useStore.getState().updateSettings({ preferFrench: false, verifyLanguage: true, autoFrenchSubs: true, seasonalTheme: 'off', autoplayNext: true });
    localStorage.setItem('vesper-init', '1');
  }
} catch { /* pas de stockage */ }

// Sur la TV : l'addon de sources est installé tout seul, rien à configurer
if (window.nocta?.platform === 'android') void installPreset();

const overlay = new URLSearchParams(location.search).has('overlay');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion={window.nocta?.platform === 'android' ? 'always' : 'never'}>
      {overlay ? <MpvOverlay /> : <VesperApp />}
    </MotionConfig>
  </StrictMode>,
);
