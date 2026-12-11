/// <reference types="vite/client" />

interface NoctaProbe {
  ok: boolean;
  error?: string;
  duration: number;
  format: string;
  video: { codec: string; profile: string; pixFmt: string; width: number; height: number; colorTransfer: string } | null;
  audios: { index: number; codec: string; channels: number; lang: string; title: string; isDefault: boolean }[];
  subs: { index: number; codec: string; lang: string; title: string; text: boolean; forced: boolean }[];
}

interface NoctaRemoteStatus {
  enabled: boolean;
  running: boolean;
  error: string | null;
  url: string | null;
  urls: string[];
  qr: string | null;
  tailscale: { url: string; qr: string } | null;
  clients: string[];
}

interface NoctaTrackLangs {
  ok: boolean;
  audios?: { lang: string; title: string; forced: boolean }[];
  subs?: { lang: string; title: string; forced: boolean }[];
}

interface NoctaUpdateState {
  state: 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'installing' | 'error';
  current: string;
  version?: string | null;
  notes?: string | null;
  size?: number;
  progress?: number;
  portable?: boolean;
  error?: string | null;
  note?: string;
}

interface FilmPalette { accent: string; accent2: string; glow: string; hue: number }

interface PlancheEntry {
  id: string; kind?: 'planche' | 'capture'; subtitle?: string; title: string; year?: string; director?: string; videoId?: string; upTo?: number; full?: boolean; at: number;
  /** Miniature (data URL) */
  thumb: string;
}

interface NoctaBridge {
  platform: string;
  store: { load: () => any; save: (data: any) => Promise<boolean> };
  http: (url: string, opts?: { method?: string; headers?: Record<string, string>; body?: string; timeout?: number }) =>
    Promise<{ ok: boolean; status: number; data?: any; error?: string }>;
  media: {
    port: () => Promise<number>;
    probe: (src: string) => Promise<NoctaProbe>;
    langs: (src: string) => Promise<NoctaTrackLangs>;
    capabilities: () => Promise<{ ffmpeg: boolean; encoders: string[] }>;
    keyframe: (src: string, t: number) => Promise<number>;
    /** Couleurs d'un film d'après une image (PC) ; null = noir et blanc */
    palette?: (url: string) => Promise<FilmPalette | null>;
  };
  player: {
    available: () => Promise<boolean>;
    open: (req: any) => Promise<{ ok: boolean; error?: string }>;
    load: (req: any) => Promise<void>;
    cmd: (...args: any[]) => Promise<any>;
    close: () => Promise<void>;
    info: (info: any) => Promise<void>;
    next: () => Promise<void>;
    ready: () => Promise<void>;
    intro: (mark: { start: number; end: number } | null) => Promise<void>;
    fullscreen: () => Promise<boolean>;
    minimize: () => Promise<void>;
    /** Mini-lecteur flottant (PC) */
    pip?: (on: boolean) => Promise<boolean>;
    pipMove?: (dx: number, dy: number) => Promise<void>;
    pipSize?: () => Promise<void>;
    remoteState: (st: { skip: 'intro' | 'recap' | null }) => Promise<void>;
    action: (name: 'failed' | 'retry' | 'pickOther' | 'xray', data?: unknown) => Promise<void>;
    ambilight: (mode: 'off' | 'bars' | 'immersive') => Promise<void>;
    subsync: (job: { src: string; url: string; duration: number }) =>
      Promise<{ status: 'ok' | 'synced' | 'unsure'; file?: string; offset?: number; scale?: number }>;
    on: (channel: string, cb: (data: any) => void) => () => void;
  };
  /** Morceau de l'intro cinéma (PC) */
  introTrack?: {
    pick: () => Promise<{ name: string } | null>;
    info: () => Promise<{ name: string } | null>;
    get: () => Promise<{ name: string; mime: string; data: ArrayBuffer } | null>;
    clear: () => Promise<null>;
  };
  /** Planches de film (PC, NOCTA seulement) */
  planches?: {
    available: () => Promise<boolean>;
    tiles: () => Promise<{ ok: true; tiles: { t: number; url: string }[] } | { ok: false; reason: 'few' | 'none'; have?: number }>;
    save: (p: { dataUrl: string; title: string; year?: string; director?: string; videoId?: string; upTo?: number; full?: boolean }) => Promise<{ id: string; file: string }>;
    capture: (meta: { title: string; subtitle?: string; year?: string }) => Promise<{ id: string; thumb: string }>;
    list: () => Promise<PlancheEntry[]>;
    /** Empreinte du film : [moment (s), r, g, b] de chaque image vue */
    print: (videoId?: string) => Promise<{ duration: number; colors: [number, number, number, number][] } | null>;
    full: (id: string) => Promise<string>;
    remove: (id: string) => Promise<void>;
    export: (id: string) => Promise<string>;
  };
  openVideoDialog: () => Promise<string | null>;
  pathForFile: (file: File) => string;
  openExternal: (url: string) => Promise<void>;
  openLogs: () => Promise<string>;
  quit: () => Promise<void>;
  intro: {
    detect: (job: { seriesId: string; a: { id: string; src?: string }; b?: { id: string; src?: string } }) =>
      Promise<Record<string, { start: number; end: number }>>;
    has: (seriesId: string, videoId: string) => Promise<boolean>;
  };
  addons: {
    openWindow: (url: string) => Promise<void>;
    onInstall: (cb: (manifestUrl: string) => void) => () => void;
  };
  assistant: {
    create: (req: { keys: { provider: string; key: string }[]; system: string; tools: unknown; contents: unknown }) =>
      Promise<{ ok: boolean; content?: { role: string; parts: any[] }; finishReason?: string; model?: string; via?: string; error?: string }>;
    testKey: (k: { provider: string; key: string }) => Promise<{ ok: boolean; model?: string; via?: string; ms?: number; error?: string; keyOk?: boolean }>;
  };
  update: {
    status: () => Promise<NoctaUpdateState>;
    check: () => Promise<NoctaUpdateState>;
    install: () => Promise<NoctaUpdateState>;
    on: (cb: (st: NoctaUpdateState) => void) => () => void;
  };
  remote: {
    status: () => Promise<NoctaRemoteStatus>;
    setEnabled: (v: boolean) => Promise<NoctaRemoteStatus>;
    reset: () => Promise<NoctaRemoteStatus>;
    on: (channel: 'key' | 'text' | 'status' | 'connected', cb: (data: any) => void) => () => void;
  };
  /** PC : partage des profils et réglages avec l'appli TV */
  transfer?: {
    scan: () => Promise<{ done: boolean }>;
    stopScan: () => Promise<void>;
    send: (ip: string, code: string) => Promise<{ ok: boolean; error?: string; detail?: string }>;
    onFound: (cb: (tv: { ip: string; name: string }) => void) => () => void;
  };
  /** Android TV : adresse de la TV et réception des données envoyées par le PC */
  tv?: {
    localIp: () => Promise<string>;
    receive: (code: string, onData: (r: { data?: string; error?: string }) => void) => Promise<{ ok: boolean; name?: string; error?: string; stop: () => void }>;
  };
  win: {
    toggleFullscreen: () => Promise<boolean>;
    isFullscreen: () => Promise<boolean>;
    setFullscreen: (v: boolean) => Promise<boolean>;
    onFullscreen: (cb: (v: boolean) => void) => () => void;
  };
}

interface Window {
  nocta?: NoctaBridge;
}
