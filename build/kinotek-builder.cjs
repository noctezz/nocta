// Empaquetage de KinoteK : la Cinémathèque de NOCTA en appli indépendante (ses propres addons,
// ses films vus et sa progression). « noctaVariant: kinotek » fait charger son interface.
const base = require('../package.json').build;

module.exports = {
  ...base,
  appId: 'app.kinotek.player',
  productName: 'KinoteK',
  extraMetadata: { name: 'kinotek', productName: 'KinoteK', noctaVariant: 'kinotek' },
  win: { ...base.win, icon: 'build/icon-kinotek.png' },
  nsis: { ...base.nsis, shortcutName: 'KinoteK', artifactName: 'KinoteK-Setup.${ext}' },
  portable: { artifactName: 'KinoteK-Portable.${ext}' },
};
