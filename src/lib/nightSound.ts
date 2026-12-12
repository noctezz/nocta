// Bande-son de secours de « La nuit tombe » (quand aucun morceau n'a été choisi), synthétisée en
// direct : un impact sur l'apparition de la lune, une nappe et un battement à 91 BPM.
// L'horloge renvoie le temps « du morceau » (l'intro commence à T.start, sur le beat).
import { T } from './nightIntro';

function reverbBuffer(ctx: AudioContext, seconds: number) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.4);
  }
  return b;
}

/** Lance la bande-son ; renvoie l'horloge (secondes depuis le début) et de quoi l'arrêter en fondu */
export function playNightSound(volume = 0.8): { clock: () => number; fadeOut: (s: number) => void } | null {
  let ctx: AudioContext;
  try { ctx = new AudioContext(); } catch { return null; }
  // Repère : t0 + T.start = maintenant (l'intro commence sur le beat)
  const t0 = ctx.currentTime + 0.05 - T.start;
  const master = ctx.createGain();
  master.gain.value = volume;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.ratio.value = 3;
  master.connect(comp).connect(ctx.destination);
  const verb = ctx.createConvolver();
  verb.buffer = reverbBuffer(ctx, 4);
  const wet = ctx.createGain();
  wet.gain.value = 0.35;
  verb.connect(wet).connect(master);

  // Nappe : accord mineur (la, do, mi, sol) en dents de scie désaccordées
  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.Q.value = 2;
  padFilter.frequency.value = 2400;
  const padGain = ctx.createGain();
  padGain.gain.setValueAtTime(0.0001, t0 + T.drop);
  padGain.gain.linearRampToValueAtTime(0.2, t0 + T.drop + 0.05);
  padGain.gain.setValueAtTime(0.2, t0 + T.fade);
  padGain.gain.linearRampToValueAtTime(0.0001, t0 + T.end);
  padFilter.connect(padGain);
  padGain.connect(master);
  padGain.connect(verb);
  for (const f of [110, 130.81, 164.81, 196]) {
    for (const det of [-7, 7]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      const g = ctx.createGain();
      g.gain.value = 0.12;
      o.connect(g).connect(padFilter);
      o.start(t0 + T.drop);
      o.stop(t0 + T.end + 0.2);
    }
  }

  // Impact à l'arrivée du beat
  const boom = ctx.createOscillator();
  boom.type = 'sine';
  boom.frequency.setValueAtTime(120, t0 + T.drop);
  boom.frequency.exponentialRampToValueAtTime(32, t0 + T.drop + 1.2);
  const bg = ctx.createGain();
  bg.gain.setValueAtTime(0.0001, t0 + T.drop);
  bg.gain.exponentialRampToValueAtTime(0.9, t0 + T.drop + 0.01);
  bg.gain.exponentialRampToValueAtTime(0.0001, t0 + T.drop + 2.2);
  boom.connect(bg); bg.connect(master); bg.connect(verb);
  boom.start(t0 + T.drop); boom.stop(t0 + T.drop + 2.4);

  // Battement (kick) sur chaque temps, jusqu'au fondu
  for (let t = T.drop + T.beat; t < T.fade + 1; t += T.beat) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, t0 + t);
    o.frequency.exponentialRampToValueAtTime(40, t0 + t + 0.25);
    const g = ctx.createGain();
    const lvl = 0.45 * (t > T.fade ? Math.max(0, 1 - (t - T.fade)) : 1);
    g.gain.setValueAtTime(0.0001, t0 + t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, lvl), t0 + t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + t + 0.4);
    o.connect(g).connect(master);
    o.start(t0 + t); o.stop(t0 + t + 0.45);
  }

  return {
    clock: () => ctx.currentTime - t0,
    fadeOut: (s: number) => {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + s);
      setTimeout(() => ctx.close().catch(() => {}), s * 1000 + 200);
    },
  };
}
