const { app, BrowserWindow, ipcMain, dialog, shell, session: electronSession } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const store = require('./store.cjs');
const media = require('./media-server.cjs');
const { MpvSession, mpvBinary } = require('./mpv.cjs');
const intro = require('./intro.cjs');
const subsync = require('./subsync.cjs');
const assistant = require('./assistant.cjs');
const remote = require('./remote.cjs');
const transfer = require('./transfer.cjs');
const updater = require('./updater.cjs');
const variant = require('./variant.cjs');
const stills = require('./stills.cjs');
const { palette } = require('./palette.cjs');

const isDev = !!process.env.NOCTA_DEV;
let win;
let session = null;

function loadRenderer(w, query) {
  // Interface du lecteur (?overlay) : celle de NOCTA, sauf pour Vesper qui a la sienne
  const file = query && query.overlay != null ? variant.overlay : variant.entry;
  const page = file === 'index.html' ? '' : file;
  if (isDev) w.loadURL('http://127.0.0.1:5173/' + page + (query ? '?' + new URLSearchParams(query) : ''));
  else w.loadFile(path.join(__dirname, '..', 'dist', file), query ? { query } : undefined);
}

// Mémorise le plein écran entre deux lancements
const winStateFile = () => path.join(app.getPath('userData'), 'window.json');
function readWinState() {
  try { return JSON.parse(fs.readFileSync(winStateFile(), 'utf8')); } catch { return {}; }
}
function writeWinState(state) {
  try { fs.writeFileSync(winStateFile(), JSON.stringify(state)); } catch {}
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: variant.bg,
    show: false,
    icon: fs.existsSync(path.join(__dirname, '..', 'build', variant.icon)) ? path.join(__dirname, '..', 'build', variant.icon) : undefined,
    titleBarStyle: 'hidden',
    titleBarOverlay: process.platform === 'darwin'
      ? undefined
      : { color: '#00000000', symbolColor: '#ffffff', height: 36 },
    trafficLightPosition: { x: 16, y: 12 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });

  const state = readWinState();
  win.once('ready-to-show', () => {
    win.show();
    if (state.fullscreen) win.setFullScreen(true);
  });

  // Bouton « agrandir » = vrai plein écran (sans la barre des tâches), comme une app TV
  win.on('maximize', () => {
    if (process.platform === 'darwin') return;
    win.unmaximize();
    win.setFullScreen(true);
  });
  // F11 bascule le plein écran
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      e.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });

  // Liens externes -> navigateur système
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  win.on('enter-full-screen', () => { win.webContents.send('win:fullscreen', true); writeWinState({ fullscreen: true }); });
  win.on('leave-full-screen', () => { win.webContents.send('win:fullscreen', false); writeWinState({ fullscreen: false }); });

  win.on('closed', () => { if (session) session.stop(); });
  loadRenderer(win);
}

// ---------- IPC ----------

// Stockage persistant (profils, réglages, addons)
ipcMain.on('store:load', (e) => { e.returnValue = store.load(); });
ipcMain.handle('store:save', (_e, data) => store.save(data));

// Requêtes HTTP depuis le process principal (pas de soucis de CORS)
// ---------- Morceau de l'intro cinéma (« La nuit tombe ») ----------
// Le fichier choisi est copié chez NOCTA (il ne quitte jamais le PC).
const trackInfoFile = () => path.join(app.getPath('userData'), 'intro-track.json');
const readTrackInfo = () => { try { return JSON.parse(fs.readFileSync(trackInfoFile(), 'utf8')); } catch { return null; } };
ipcMain.handle('introTrack:pick', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Choisir le son de l\'intro',
    properties: ['openFile'],
    filters: [{ name: 'Audio', extensions: ['mp3', 'm4a', 'aac', 'ogg', 'opus', 'wav', 'flac', 'webm'] }],
  });
  if (r.canceled || !r.filePaths[0]) return readTrackInfo();
  const src = r.filePaths[0];
  const ext = path.extname(src).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.mp3';
  const old = readTrackInfo();
  if (old && old.file) fs.rmSync(path.join(app.getPath('userData'), old.file), { force: true });
  const file = `intro-track${ext}`;
  fs.copyFileSync(src, path.join(app.getPath('userData'), file));
  const info = { name: path.basename(src, path.extname(src)), file };
  fs.writeFileSync(trackInfoFile(), JSON.stringify(info));
  return info;
});
ipcMain.handle('introTrack:info', () => readTrackInfo());
ipcMain.handle('introTrack:get', () => {
  const info = readTrackInfo();
  if (!info) return null;
  try {
    const buf = fs.readFileSync(path.join(app.getPath('userData'), info.file));
    const mime = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav', '.flac': 'audio/flac', '.webm': 'audio/webm' }[path.extname(info.file)] || 'audio/mpeg';
    return { name: info.name, mime, data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
  } catch { return null; }
});
ipcMain.handle('introTrack:clear', () => {
  const info = readTrackInfo();
  if (info && info.file) fs.rmSync(path.join(app.getPath('userData'), info.file), { force: true });
  fs.rmSync(trackInfoFile(), { force: true });
  return null;
});
// Couleurs d'un film (fiche et lecteur aux couleurs de l'affiche)
ipcMain.handle('media:palette', (_e, url) => palette(url));
ipcMain.handle('http:json', async (_e, url, opts = {}) => {
  try {
    const res = await fetch(url, {
      method: opts.method || 'GET',
      headers: opts.headers,
      body: opts.body,
      signal: AbortSignal.timeout(opts.timeout || 20000),
    });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = text; }
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return { ok: false, status: 0, error: String(err && err.message || err) };
  }
});

ipcMain.handle('media:port', () => media.port());
ipcMain.handle('media:probe', (_e, src) => media.probe(src));
ipcMain.handle('media:langs', (_e, src) => media.trackLangs(src));
ipcMain.handle('media:capabilities', () => media.capabilities());
ipcMain.handle('media:keyframe', (_e, src, t) => media.keyframeBefore(src, t));


// ---------- Lecteur mpv intégré ----------
ipcMain.handle('player:available', () => !!mpvBinary());
ipcMain.handle('player:open', async (_e, req) => {
  if (session) session.stop();
  const s = new MpvSession(win, loadRenderer);
  session = s;
  s.onStopped = () => { if (session === s) session = null; };
  try {
    await s.start(req);
    // Planches de film (NOCTA) : les images du film sont gardées pendant la lecture
    if (variant.VARIANT === 'nocta') { s.recorder = new stills.Recorder(s); s.recorder.start(req); }
    return { ok: true };
  } catch (err) {
    s.silent = true;
    s.stop(String(err && err.message || err));
    return { ok: false, error: String(err && err.message || err) };
  }
});
ipcMain.handle('player:load', (_e, req) => session && session.load(req));
ipcMain.handle('player:cmd', (_e, args) => session ? session.send(args).then((r) => r && r.data) : null);
ipcMain.handle('player:close', () => session && session.stop());
ipcMain.handle('player:info', (_e, info) => session && session.setInfo(info));
ipcMain.handle('player:ready', () => session && session.ready());
ipcMain.handle('player:next', () => session && session.sendMain('player:next'));
ipcMain.handle('player:intro', (_e, mark) => session && session.sendMain('player:intro', mark));
// Source illisible / bloquée, « Réessayer » ou « Choisir une autre source » : géré par la fenêtre principale
ipcMain.handle('player:action', (_e, name, data) => {
  if (session && ['failed', 'retry', 'pickOther', 'xray'].includes(name)) session.sendMain(`player:${name}`, data);
});
// Ambilight changé depuis le lecteur : appliqué tout de suite et mémorisé dans les réglages
ipcMain.handle('player:ambilight', (_e, mode) => {
  if (!session || !['off', 'bars', 'immersive'].includes(mode)) return;
  session.setAmbilight(mode);
  session.sendMain('player:ambilight', mode);
});
// Détection du générique par empreinte audio
ipcMain.handle('intro:detect', (_e, job) => intro.detect(job));
ipcMain.handle('intro:has', (_e, seriesId, videoId) => intro.hasFp(seriesId, videoId));
// IA de l'X-Ray (services gratuits, clés de l'utilisateur)
ipcMain.handle('assistant:create', (_e, req) => assistant.create(req));
ipcMain.handle('assistant:testKey', (_e, key) => assistant.testKey(key));
// Planches de film : 9 images de ce qui a été vu, et la galerie « Mes planches »
ipcMain.handle('planche:available', () => variant.VARIANT === 'nocta');
ipcMain.handle('planche:tiles', () => (session && session.req && session.req.videoId ? stills.tiles(session.req.videoId) : { ok: false, reason: 'none' }));
ipcMain.handle('planche:save', (_e, p) => stills.save(p));
ipcMain.handle('planche:capture', (_e, meta) => (session ? stills.capture(session, meta || {}) : Promise.reject(new Error('Aucune lecture'))));
ipcMain.handle('planche:list', () => stills.list());
ipcMain.handle('planche:print', (_e, videoId) => {
  const id = videoId || (session && session.req && session.req.videoId);
  return id ? stills.print(id) : null;
});
ipcMain.handle('planche:full', (_e, id) => stills.full(id));
ipcMain.handle('planche:remove', (_e, id) => stills.remove(id));
ipcMain.handle('planche:export', (_e, id) => stills.exportOne(id));
// Recalage automatique des sous-titres
ipcMain.handle('player:subsync', (_e, job) => subsync.sync(job));
ipcMain.handle('player:fullscreen', async () => {
  if (session && session.pip) await session.setPip(false);
  win.setFullScreen(!win.isFullScreen());
  return !win.isFullScreen();
});
ipcMain.handle('player:minimize', () => win.minimize());
// Mini-lecteur flottant : la fenêtre du lecteur se réduit dans un coin, toujours au-dessus
ipcMain.handle('player:pip', (_e, on) => (session ? session.setPip(!!on) : false));
ipcMain.handle('player:pipMove', (_e, dx, dy) => session && session.movePip(dx, dy));
ipcMain.handle('player:pipSize', () => session && session.resizePip());
// Boutons « Passer l'intro » / « Épisode suivant » visibles : relayés à la télécommande
ipcMain.handle('player:remote', (_e, st) => { if (session) session.remote = st; });

// ---------- Télécommande (téléphone) ----------
const REMOTE_KEYS = new Set(['up', 'down', 'left', 'right', 'ok', 'back', 'home', 'playpause', 'skip', 'next']);
function remoteState() {
  const s = session;
  if (!s || s.closed) return { mode: 'nav' };
  const meta = (s.req && s.req.meta) || {};
  return {
    mode: 'player',
    player: {
      title: (s.req && s.req.title) || meta.name || '',
      subtitle: (s.req && s.req.subtitle) || '',
      art: meta.background || meta.poster || null,
      time: Math.round(s.last.time || 0),
      duration: Math.round(s.last.duration || 0),
      paused: !!s.props.pause,
      volume: typeof s.props.volume === 'number' ? Math.round(s.props.volume) : 100,
      started: !!s.started,
      skip: (s.remote && s.remote.skip) || null,
      next: (s.info && s.info.next && s.info.next.label) || null,
    },
  };
}
function remoteKey(k) {
  if (session && session.overlay && !session.overlay.isDestroyed()) session.sendOverlay('remote:key', k);
  else if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.webContents.send('remote:key', k);
  }
}
function onRemoteMessage(msg) {
  if (msg.t === 'key' && REMOTE_KEYS.has(msg.k)) return remoteKey(msg.k);
  if (msg.t === 'text' && win && !win.isDestroyed()) return win.webContents.send('remote:text', String(msg.v ?? '').slice(0, 120));
  if (!session) return;
  if (msg.t === 'seek' && Number.isFinite(msg.v)) return session.send(['seek', Math.max(0, msg.v), 'absolute']);
  if (msg.t === 'volume' && Number.isFinite(msg.v)) {
    const v = Math.max(0, Math.min(100, Math.round(msg.v)));
    session.send(['set_property', 'volume', v]);
    session.send(['set_property', 'mute', v === 0]);
  }
}
async function remoteStatusToRenderer() {
  if (win && !win.isDestroyed()) win.webContents.send('remote:status', await remote.status());
}
// ---------- Mises à jour ----------
ipcMain.handle('update:status', () => updater.status());
ipcMain.handle('update:check', () => updater.check({ manual: true }));
ipcMain.handle('update:install', () => updater.install());

// Envoyer vers la TV : le PC cherche la TV sur le réseau local puis lui envoie ses données
ipcMain.handle('transfer:scan', (e) => transfer.scan((tv) => { if (!e.sender.isDestroyed()) e.sender.send('transfer:found', tv); }));
ipcMain.handle('transfer:stopScan', () => transfer.stopScan());
ipcMain.handle('transfer:send', (_e, ip, code) => transfer.send(ip, code, store.load()));
ipcMain.handle('remote:status', () => remote.status());
ipcMain.handle('remote:setEnabled', async (_e, v) => { const st = await remote.setEnabled(v); remoteStatusToRenderer(); return st; });
ipcMain.handle('remote:reset', async () => { const st = await remote.resetToken(); remoteStatusToRenderer(); return st; });

ipcMain.handle('dialog:openVideo', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Ouvrir une vidéo',
    properties: ['openFile'],
    filters: [{ name: 'Vidéos', extensions: ['mkv', 'mp4', 'avi', 'mov', 'webm', 'm4v', 'ts', 'wmv', 'flv'] }],
  });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('app:quit', () => app.quit());
ipcMain.handle('win:isFullscreen', () => win.isFullScreen());

// ---------- Configuration / installation d'addons ----------
// Ouvre la page de configuration d'un addon (ou stremio-addons.net) dans une fenêtre.
// Les boutons « Install » de ces pages ouvrent un lien stremio://… : on l'intercepte
// pour installer l'addon directement dans NOCTA.
let addonsWin = null;
function openAddonsWindow(url) {
  if (addonsWin && !addonsWin.isDestroyed()) { addonsWin.loadURL(url); addonsWin.focus(); return; }
  const ses = electronSession.fromPartition('persist:addons');
  if (!ses.protocol.isProtocolHandled('stremio')) {
    ses.protocol.handle('stremio', (req) => {
      installFrom(req.url);
      return new Response('<html><body style="background:#111"></body></html>', { headers: { 'content-type': 'text/html' } });
    });
  }
  addonsWin = new BrowserWindow({
    parent: win,
    width: 1180,
    height: 820,
    backgroundColor: '#111111',
    autoHideMenuBar: true,
    title: 'NOCTA · Addons',
    webPreferences: { partition: 'persist:addons', contextIsolation: true, nodeIntegration: false },
  });
  const intercept = (e, target) => {
    if (/^stremio:/i.test(target)) { if (e) e.preventDefault(); installFrom(target); return true; }
    return false;
  };
  addonsWin.webContents.on('will-navigate', (e, target) => intercept(e, target));
  addonsWin.webContents.on('will-frame-navigate', (e) => intercept(e, e.url));
  addonsWin.webContents.setWindowOpenHandler(({ url: target }) => {
    if (intercept(null, target)) return { action: 'deny' };
    addonsWin.loadURL(target);
    return { action: 'deny' };
  });
  addonsWin.on('closed', () => { addonsWin = null; });
  addonsWin.loadURL(url);
}
function installFrom(stremioUrl) {
  const manifestUrl = stremioUrl.replace(/^stremio:\/\//i, 'https://');
  if (win && !win.isDestroyed()) {
    win.webContents.send('addons:install', manifestUrl);
    win.focus();
  }
  if (addonsWin && !addonsWin.isDestroyed()) addonsWin.close();
}
ipcMain.handle('addons:openWindow', (_e, url) => openAddonsWindow(url));

ipcMain.handle('app:openLogs', () => shell.openPath(app.getPath('userData')));
ipcMain.handle('shell:openExternal', (_e, url) => shell.openExternal(url));

ipcMain.handle('win:toggleFullscreen', () => {
  win.setFullScreen(!win.isFullScreen());
  return win.isFullScreen();
});
ipcMain.handle('win:setFullscreen', (_e, v) => { win.setFullScreen(!!v); return win.isFullScreen(); });

// ---------- Cycle de vie ----------

// Les bandes-annonces et sons peuvent démarrer sans clic préalable
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

app.whenReady().then(async () => {
  // Images des planches : seulement celles des films les plus récents
  setTimeout(() => stills.cleanup(), 20000);
  await media.start();
  // Aucune permission sensible (ni micro ni caméra)
  const allow = (p) => p === 'clipboard-sanitized-write' || p === 'fullscreen';
  electronSession.defaultSession.setPermissionRequestHandler((_wc, p, cb) => cb(allow(p)));
  electronSession.defaultSession.setPermissionCheckHandler((_wc, p) => allow(p));
  electronSession.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['https://www.youtube-nocookie.com/*', 'https://www.youtube.com/*'] },
    (details, cb) => {
      const headers = { ...details.requestHeaders };
      if (!headers.Referer && !headers.referer) headers.Referer = 'https://nocta.app/';
      cb({ requestHeaders: headers });
    },
  );
  // Machine à remonter le temps (3D) : les affiches servent de textures WebGL, ce qui exige l'autorisation CORS de leur site
  electronSession.defaultSession.webRequest.onHeadersReceived(
    { urls: ['https://images.metahub.space/*', 'https://image.tmdb.org/*', 'https://m.media-amazon.com/*', 'https://*.metahub.space/*'] },
    (details, cb) => {
      const headers = {};
      for (const [k, v] of Object.entries(details.responseHeaders || {})) if (k.toLowerCase() !== 'access-control-allow-origin') headers[k] = v;
      headers['Access-Control-Allow-Origin'] = ['*'];
      cb({ responseHeaders: headers });
    },
  );
  createWindow();
  updater.init((st) => { if (win && !win.isDestroyed()) win.webContents.send('update:status', st); });
  // Télécommande du téléphone : seulement dans NOCTA (les autres applis peuvent être ouvertes en même temps)
  if (variant.VARIANT === 'nocta') remote.init(app.getPath('userData'), {
    getState: remoteState,
    onMessage: onRemoteMessage,
    onClients: (count, device) => {
      if (device && win && !win.isDestroyed()) win.webContents.send('remote:connected', device);
      remoteStatusToRenderer();
    },
  });
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => {
  media.stop();
  remote.stop();
  transfer.stopScan();
  if (session) session.stop();
  if (process.platform !== 'darwin') app.quit();
});
