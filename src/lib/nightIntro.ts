// « La nuit tombe » : l'intro cinéma de NOCTA, en 3D (Three.js).
// Elle démarre sur le beat : une immense lune rouge au-dessus d'une mer de nuages, qui pulse au
// rythme et se creuse en croissant (le logo), pendant que des lucioles montent écrire NOCTA.
// Tout est piloté par le temps du morceau (calé sur Nightcall de Kavinsky : arrivée du beat à
// 10,82 s, 91 battements par minute).
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

// ---------- Le minutage (en secondes de morceau) ----------
export const T = {
  drop: 10.82, // le beat arrive : la lune (moment du morceau où l'intro commence)
  start: 10.82,
  beat: 60 / 91,
  carve: 12.2, // la lune devient croissant
  logo: 14.4, // le logo net apparaît
  fade: 19.0,
  end: 20.6,
};

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const smooth = (x: number) => x * x * (3 - 2 * x);
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/** Pseudo-hasard reproductible : la même ville à chaque lancement */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** Pulsation sur le beat (après l'arrivée du beat) : 1 au coup, puis retombe */
export function beatPulse(t: number) {
  if (t < T.drop) return 0;
  const k = ((t - T.drop) % T.beat) / T.beat;
  return Math.exp(-k * 5);
}

// ---------- Textures dessinées ----------
function puffTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = rng(7);
  for (let i = 0; i < 16; i++) {
    const x = 64 + (r() - 0.5) * 50, y = 64 + (r() - 0.5) * 34, rad = 18 + r() * 34;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, 'rgba(255,255,255,0.34)');
    grd.addColorStop(0.55, 'rgba(255,255,255,0.12)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.18, 'rgba(255,255,255,0.55)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.12)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

/** Points de la silhouette « NOCTA », comme le logo (lettres posées sur une courbe) */
function wordPoints(count: number): { x: number; y: number }[] {
  const W = 640, H = 184;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.font = '900 156px "Inter Variable", Inter, system-ui, sans-serif';
  g.textBaseline = 'alphabetic';
  // Même courbe que le logo : M8,80 Q160,58 312,80 (en double)
  const word = 'NOCTA';
  const spacing = -6;
  const widths = [...word].map((ch) => g.measureText(ch).width + spacing);
  const total = widths.reduce((a, b) => a + b, 0) - spacing;
  let x = (W - total) / 2;
  for (let i = 0; i < word.length; i++) {
    const cx = x + widths[i] / 2;
    const u = cx / W;
    const y = 2 * (1 - u) * u * (116 - 160) + 160; // bord de la courbe (y=160 aux bouts, 138 au centre)
    const slope = (2 * (1 - 2 * u) * (116 - 160)) / W;
    g.save();
    g.translate(cx, y);
    g.rotate(Math.atan(slope));
    g.fillText(word[i], -widths[i] / 2 + spacing / 2, 0);
    g.restore();
    x += widths[i];
  }
  const data = g.getImageData(0, 0, W, H).data;
  const filled: { x: number; y: number }[] = [];
  for (let y = 0; y < H; y += 2) for (let xx = 0; xx < W; xx += 2) if (data[(y * W + xx) * 4 + 3] > 128) filled.push({ x: xx / W - 0.5, y: 0.5 - y / H });
  const r = rng(11);
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const p = filled[Math.floor(r() * filled.length)] || { x: 0, y: 0 };
    out.push({ x: p.x * (W / H), y: p.y });
  }
  return out;
}

// ---------- Shaders ----------
const skyVert = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const skyFrag = /* glsl */`
  uniform float uNight;   // 0 coucher de soleil → 1 nuit
  uniform float uMoon;    // lumière rouge de la lune (après le beat)
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform float uTime;
  varying vec3 vDir;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, -0.2, 1.0);
    // Coucher de soleil
    vec3 duskLow = vec3(1.0, 0.45, 0.20);
    vec3 duskMid = vec3(0.78, 0.25, 0.42);
    vec3 duskTop = vec3(0.16, 0.08, 0.32);
    vec3 dusk = mix(duskLow, duskMid, smoothstep(0.0, 0.18, h));
    dusk = mix(dusk, duskTop, smoothstep(0.15, 0.6, h));
    // Nuit
    vec3 nightLow = vec3(0.05, 0.07, 0.17);
    vec3 nightTop = vec3(0.006, 0.008, 0.03);
    vec3 night = mix(nightLow, nightTop, smoothstep(0.0, 0.55, h));
    vec3 col = mix(dusk, night, uNight);
    // Halo du soleil
    float sun = max(dot(d, normalize(uSunDir)), 0.0);
    col += vec3(1.0, 0.55, 0.25) * pow(sun, 18.0) * (1.0 - uNight) * 1.2;
    col += vec3(1.0, 0.35, 0.2) * pow(sun, 3.0) * (1.0 - uNight) * 0.25;
    // Étoiles
    vec3 cell = floor(d * 420.0);
    float s = hash(cell);
    float tw = 0.65 + 0.35 * sin(uTime * 2.0 + s * 40.0);
    float star = step(0.9965, s) * smoothstep(0.02, 0.25, h) * tw;
    col += vec3(0.9, 0.92, 1.0) * star * uNight * 1.4;
    // Lueur rouge de la lune
    float m = max(dot(d, normalize(uMoonDir)), 0.0);
    col += vec3(0.5, 0.01, 0.04) * (pow(m, 14.0) * 0.18 + pow(m, 90.0) * 0.3) * uMoon;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const moonVert = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const moonFrag = /* glsl */`
  uniform float uCarve;   // 0 pleine lune → 1 croissant
  uniform float uGlow;
  uniform float uOpacity;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float disk = smoothstep(1.0, 0.985, r);
    // Croissant : un second disque glisse sur la lune
    vec2 c = vec2(mix(2.4, 0.42, uCarve), mix(0.0, 0.16, uCarve));
    float cut = smoothstep(0.96, 0.98, length(p - c));
    float shape = disk * cut;
    // Relief : quelques mers et cratères, très doux
    float n = noise(p * 3.0) * 0.55 + noise(p * 7.0) * 0.3 + noise(p * 15.0) * 0.15;
    vec3 base = mix(vec3(0.95, 0.02, 0.07), vec3(0.22, 0.0, 0.012), smoothstep(-0.9, 1.0, -p.y * 0.7 + p.x * 0.6));
    base *= 0.72 + 0.4 * n;
    // Bord lumineux
    float rim = smoothstep(0.82, 1.0, r) * disk;
    vec3 col = base + vec3(1.0, 0.08, 0.14) * rim * 0.35;
    col *= 0.95 + uGlow * 0.25;
    gl_FragColor = vec4(col, shape * uOpacity);
  }
`;

const fliesVert = /* glsl */`
  attribute vec3 aFrom;
  attribute vec3 aTo;
  attribute float aSeed;
  uniform float uK;       // 0 départ → 1 lettres formées
  uniform float uTime;
  uniform float uFade;
  uniform float uPixel;
  varying float vA;
  void main() {
    float k = clamp((uK - aSeed * 0.35) / 0.65, 0.0, 1.0);
    k = k < 0.5 ? 4.0 * k * k * k : 1.0 - pow(-2.0 * k + 2.0, 3.0) / 2.0;
    vec3 p = mix(aFrom, aTo, k);
    // Trajectoire en arc, qui ondule comme une luciole
    p.x += sin(uTime * 1.7 + aSeed * 30.0) * 9.0 * (1.0 - k);
    p.y += sin(k * 3.14159) * 60.0 * (0.5 + aSeed);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vA = (0.35 + 0.65 * k) * uFade * (0.75 + 0.25 * sin(uTime * 6.0 + aSeed * 50.0));
    gl_PointSize = uPixel * (4.2 + (1.0 - k) * 4.0) * (300.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;
const fliesFrag = /* glsl */`
  varying float vA;
  void main() {
    float a = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(mix(vec3(1.0, 0.7, 0.6), vec3(1.0, 0.04, 0.1), 0.5) * 2.6 * a * vA, a * vA);
  }
`;

// ---------- La scène ----------
export interface NightIntro {
  /** Dessine l'image au temps t (secondes de morceau) ; renvoie les réglages de l'interface */
  render: (t: number) => void;
  resize: (w: number, h: number) => void;
  dispose: () => void;
}

/** Position du logo net à l'écran (centre, en part de la hauteur) */
export const LOGO_Y = 0.66;
/** Largeur du logo, en part de la hauteur de l'écran */
export const LOGO_W = 0.62;

export function createNightIntro(canvas: HTMLCanvasElement, w: number, h: number): NightIntro {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x2a1530, 0.00055);
  const camera = new THREE.PerspectiveCamera(52, w / h, 1, 9000);
  scene.add(camera);

  const r = rng(2026);
  const disposables: { dispose: () => void }[] = [];
  const keep = <X extends { dispose: () => void }>(x: X) => { disposables.push(x); return x; };

  // Ciel
  const sunDir = new THREE.Vector3(0, 0.08, -1).normalize();
  const moonDir = new THREE.Vector3(0, 0.3, -1).normalize();
  const skyMat = keep(new THREE.ShaderMaterial({
    vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uNight: { value: 0 }, uMoon: { value: 0 }, uSunDir: { value: sunDir }, uMoonDir: { value: moonDir }, uTime: { value: 0 } },
  }));
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(6000, 48, 24)), skyMat);
  scene.add(sky);

  const glowTex = keep(glowTexture());

  // Sol (tout en bas, sous la mer de nuages)
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(12000, 12000)), keep(new THREE.MeshBasicMaterial({ color: 0x030205 })));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);


  // Nuages : une couche vers 560–760 m, qu'on traverse
  const puff = keep(puffTexture());
  const clouds: THREE.Sprite[] = [];
  const cloudMats = [0, 1, 2].map(() => keep(new THREE.SpriteMaterial({ map: puff, color: 0xffffff, transparent: true, depthWrite: false, opacity: 0.9 })));
  for (let i = 0; i < 520; i++) {
    const s = new THREE.Sprite(cloudMats[i % 3]);
    const x = (r() - 0.5) * 4200, z = -r() * 4200 + 900;
    s.position.set(x, 560 + r() * 200, z);
    const sc = 260 + r() * 420;
    s.scale.set(sc * 1.6, sc, 1);
    clouds.push(s);
    scene.add(s);
  }

  // Lune : face à la caméra, très loin
  const moonMat = keep(new THREE.ShaderMaterial({
    vertexShader: moonVert, fragmentShader: moonFrag, transparent: true, depthWrite: false, fog: false,
    uniforms: { uCarve: { value: 0 }, uGlow: { value: 0 }, uOpacity: { value: 0 } },
  }));
  moonMat.toneMapped = false;
  const moon = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), moonMat);
  scene.add(moon);
  const haloMat = keep(new THREE.SpriteMaterial({ map: glowTex, color: 0xb00020, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true, opacity: 0 }));
  const halo = new THREE.Sprite(haloMat);
  scene.add(halo);

  // Lucioles : groupe attaché à la caméra (elles viennent écrire le logo à l'écran)
  const FLIES = 2400;
  const word = wordPoints(FLIES);
  const fFrom: number[] = [], fTo: number[] = [], fSeed: number[] = [];
  const D = 600; // profondeur du plan des lettres
  const planeH = 2 * D * Math.tan(THREE.MathUtils.degToRad(52 / 2));
  for (let i = 0; i < FLIES; i++) {
    fFrom.push((r() - 0.5) * planeH * 3.2, -planeH * (0.7 + r() * 0.9), -D - (r() - 0.3) * 500);
    const p = word[i];
    // Même taille et même place que le logo net affiché ensuite (largeur LOGO_W × hauteur d'écran)
    const unit = (planeH * LOGO_W) / (640 / 184);
    fTo.push(p.x * unit, (0.5 - LOGO_Y) * planeH + p.y * unit, -D);
    fSeed.push(r());
  }
  const fGeo = keep(new THREE.BufferGeometry());
  fGeo.setAttribute('position', new THREE.Float32BufferAttribute(fTo, 3));
  fGeo.setAttribute('aFrom', new THREE.Float32BufferAttribute(fFrom, 3));
  fGeo.setAttribute('aTo', new THREE.Float32BufferAttribute(fTo, 3));
  fGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(fSeed, 1));
  const fMat = keep(new THREE.ShaderMaterial({
    vertexShader: fliesVert, fragmentShader: fliesFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, depthTest: false,
    uniforms: { uK: { value: 0 }, uTime: { value: 0 }, uFade: { value: 0 }, uPixel: { value: dpr } },
  }));
  const flies = new THREE.Points(fGeo, fMat);
  flies.frustumCulled = false;
  flies.renderOrder = 10;
  camera.add(flies);

  // Post-traitement : halo lumineux (bloom)
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.9, 0.7, 0.62);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---------- Chemin de la caméra ----------
  const camPos = new THREE.Vector3();
  const look = new THREE.Vector3();
  const fogTop = new THREE.Color(0x090309);

  function render(t: number) {
    const time = t;
    // Au-dessus de la mer de nuages, face à la lune ; la caméra avance très lentement
    const drift = seg(t, T.start, T.end);
    const y = 840 + drift * 60;
    const z = 220 - drift * 120;
    camPos.set(Math.sin(t * 0.12) * 40, y, z);
    // La lune dans le haut de l'image, le logo en dessous
    look.set(0, y + 1500 * 0.32 - 300, z - 1500);
    camera.position.copy(camPos);
    camera.lookAt(look);

    // Ciel de nuit (étoiles), brouillard sombre au loin
    skyMat.uniforms.uNight.value = 1;
    skyMat.uniforms.uTime.value = time;
    const fog = scene.fog as THREE.FogExp2;
    fog.color.copy(fogTop);
    fog.density = 0.00042;

    // Mer de nuages sous la lune : sombre, avec des reliefs rouges qui pulsent au rythme
    cloudMats.forEach((m, i) => {
      const v = [0.004, 0.02, 0.085][i] * (1 + beatPulse(t) * 0.35);
      m.color.setRGB(v, v * 0.06, v * 0.12);
      m.opacity = 0.62;
    });
    for (let i = 0; i < clouds.length; i++) clouds[i].position.x += Math.sin(i) * 0.04;

    // Lune
    const moonOn = t >= T.drop ? 1 : 0;
    const pulse = beatPulse(t);
    const R = 330;
    const mpos = new THREE.Vector3(0, camPos.y + 1500 * 0.32, camPos.z - 1500);
    moon.position.copy(mpos);
    moon.scale.set(R * 2, R * 2, 1);
    moon.lookAt(camPos);
    moonMat.uniforms.uOpacity.value = moonOn;
    moonMat.uniforms.uCarve.value = easeInOut(seg(t, T.carve - 0.6, T.logo - 0.4));
    moonMat.uniforms.uGlow.value = pulse;
    halo.position.copy(mpos).addScaledVector(new THREE.Vector3().subVectors(camPos, mpos).normalize(), 10);
    const hs = R * (3.4 + pulse * 0.5 + (1 - seg(t, T.drop, T.drop + 1.5)) * 2.5);
    halo.scale.set(hs, hs, 1);
    haloMat.opacity = moonOn * (0.32 + pulse * 0.22) * (1 - 0.3 * moonMat.uniforms.uCarve.value);
    skyMat.uniforms.uMoon.value = moonOn * (0.7 + pulse * 0.25);
    moonDir.subVectors(mpos, camPos).normalize();

    // Lucioles : montent à l'arrivée du beat et écrivent NOCTA, puis laissent place au logo net
    fMat.uniforms.uK.value = seg(t, T.drop + 0.4, T.logo);
    fMat.uniforms.uTime.value = time;
    fMat.uniforms.uFade.value = smooth(seg(t, T.drop + 0.2, T.drop + 1.2)) * (1 - 0.85 * smooth(seg(t, T.logo, T.logo + 1.4)));

    // Halo lumineux : éclat à l'arrivée du beat
    bloom.strength = 0.55 + Math.max(0, 1.8 * (1 - seg(t, T.drop, T.drop + 0.9))) + pulse * 0.25;

    // Tests : couper un élément pour comprendre une image
    const dbg = (window as unknown as { __nightDebug?: Record<string, boolean> }).__nightDebug;
    if (dbg) {
      clouds.forEach((c) => { c.visible = !dbg.clouds; });
      halo.visible = !dbg.halo;
      if (dbg.sky) skyMat.uniforms.uMoon.value = 0;
      if (dbg.bloom) bloom.strength = 0;
    }
    composer.render();
  }

  return {
    render,
    resize(nw, nh) {
      renderer.setSize(nw, nh, false);
      composer.setSize(nw, nh);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
    },
    dispose() {
      composer.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    },
  };
}
