// Empaquetage de Vesper : appli indépendante (ses propres profils, addons et progression).
// « noctaVariant: vesper » dans le package.json empaqueté fait charger son interface.
const base = require('../package.json').build;

module.exports = {
  ...base,
  appId: 'app.vesper.player',
  productName: 'Vesper',
  extraMetadata: { name: 'vesper', productName: 'Vesper', noctaVariant: 'vesper' },
  win: { ...base.win, icon: 'build/icon-vesper.png' },
  nsis: { ...base.nsis, shortcutName: 'Vesper', artifactName: 'Vesper-Setup.${ext}' },
  portable: { artifactName: 'Vesper-Portable.${ext}' },
};
