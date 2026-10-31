// Trois applis à partir du même code : NOCTA, NOCTA Mini (interface minimaliste qui partage la
// bibliothèque de NOCTA) et Vesper (appli indépendante : ses propres profils, addons et progression).
// L'appli empaquetée porte « noctaVariant » dans son package.json (voir les workflows).
const pkg = require('../package.json');

const VARIANT = process.env.NOCTA_VARIANT || pkg.noctaVariant || (process.env.NOCTA_MINI === '1' ? 'mini' : 'nocta');
const MINI = VARIANT === 'mini';
const VESPER = VARIANT === 'vesper';

const CONFIG = {
  nocta: { entry: 'index.html', overlay: 'index.html', icon: 'icon.png', asset: 'NOCTA-Setup.exe', tagRe: /^v\d+\.\d+\.\d+$/, nameRe: /^NOCTA\b/, bg: '#000000' },
  mini: { entry: 'mini.html', overlay: 'index.html', icon: 'icon-mini.png', asset: 'NOCTA-Mini-Setup.exe', tagRe: /^mini-v\d+\.\d+\.\d+$/, nameRe: /^NOCTA Mini\b/, bg: '#0a0a0a' },
  // Vesper a son propre lecteur (noir et blanc) : la fenêtre du lecteur charge aussi vesper.html
  vesper: { entry: 'vesper.html', overlay: 'vesper.html', icon: 'icon-vesper.png', asset: 'Vesper-Setup.exe', tagRe: /^vesper-v\d+\.\d+\.\d+$/, nameRe: /^Vesper\b/, bg: '#000000' },
};

module.exports = { VARIANT, MINI, VESPER, ...CONFIG[VARIANT] };
