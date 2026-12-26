// Sounds, computed once by formula (no sound files), and vibration.
const TAU = Math.PI * 2;

/** All sounds as samples between -1 and 1 at `rate` samples per second. */
export function synth(rate) {
  const make = (sec, f) => {
    const out = new Float32Array(Math.round(sec * rate));
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      out[i] = Math.max(-1, Math.min(1, f(t))) * Math.min(1, (sec - t) / 0.01); // no click at the end
    }
    return out;
  };
  const noise = (cut) => { let v = 0; const k = 1 - Math.exp(-TAU * cut / rate); return () => (v += (Math.random() * 2 - 1 - v) * k); };
  const sweep = (from, to, sec) => { let p = 0; return (t) => Math.sin(p += TAU * from * Math.pow(to / from, Math.min(1, t / sec)) / rate); };
  const fade = (t, sec) => Math.exp(-t / sec);
  const notes = (list, len, gap) => (t) => list.reduce((s, f, i) => {
    const u = t - i * gap;
    return u < 0 ? s : s + (Math.sin(TAU * f * u) + 0.3 * Math.sin(2 * TAU * f * u)) * fade(u, len) * Math.min(1, u / 0.005) * 0.35;
  }, 0);
  const one = (n, p, f) => (t) => f(t, n ? n() : 0, p ? p(t) : 0);
  return {
    shot: make(0.2, one(noise(2600), sweep(260, 60, 0.1), (t, n, s) => n * 1.8 * fade(t, 0.03) + s * 0.8 * fade(t, 0.06))),
    gatling: make(0.09, one(noise(4200), sweep(380, 140, 0.05), (t, n, s) => n * 1.1 * fade(t, 0.015) + s * 0.45 * fade(t, 0.025))),
    bounce: make(0.08, (t) => (Math.sin(TAU * 1900 * t) + 0.6 * Math.sin(TAU * 2870 * t)) * 0.45 * fade(t, 0.014)),
    boom: make(0.8, one(noise(700), sweep(110, 32, 0.4), (t, n, s) => n * 3.2 * fade(t, 0.16) + s * 0.8 * fade(t, 0.2))),
    puff: make(0.2, one(noise(900), null, (t, n) => n * 1.5 * fade(t, 0.06))),
    laser: make(0.4, one(null, sweep(1500, 180, 0.35), (t, n, s) => (s * 0.45 + Math.sign(s) * 0.15) * fade(t, 0.16))),
    missile: make(0.5, one(noise(1500), sweep(120, 300, 0.4), (t, n, s) => (n * 1.6 + s * 0.2) * Math.min(1, t / 0.05) * fade(t, 0.18))),
    mine: make(0.12, one(noise(1500), sweep(300, 120, 0.06), (t, n, s) => (n * 0.6 + s * 0.6) * fade(t, 0.025))),
    shield: make(0.35, one(null, sweep(1500, 700, 0.3), (t, n, s) => (s * 0.35 + Math.sin(TAU * 2210 * t) * 0.2) * fade(t, 0.1))),
    pick: make(0.35, notes([660, 990], 0.09, 0.08)),
    win: make(1, notes([523, 659, 784, 1047], 0.18, 0.12)),
    lose: make(0.9, notes([440, 370, 294], 0.2, 0.17)),
    draw: make(0.6, notes([440, 440], 0.15, 0.2)),
  };
}

const VOLUME = [0, 0.25, 0.55, 1]; // off, low, medium, high
const MAX_VOICES = 14, MIN_GAP = 0.03; // sounds at the same time; seconds between two equal ones
let ctx = null, buffers = null, master = null, volume = 0, vibration = false, voices = 0;
const last = {};

export function setSound(level, vibrate) {
  volume = VOLUME[level] || 0; vibration = vibrate;
  if (master) master.gain.value = volume;
}
/** Browsers allow sound only after a touch: called at every touch, does something the first time. */
export function unlockSound() {
  if (!volume) return;
  if (!ctx) {
    const AC = window.AudioContext;
    if (!AC) return;
    ctx = new AC({ latencyHint: 'interactive' });
    master = ctx.createGain(); master.gain.value = volume;
    const limit = ctx.createDynamicsCompressor(); // many explosions at once must not distort
    master.connect(limit); limit.connect(ctx.destination);
    buffers = {};
    for (const [k, d] of Object.entries(synth(ctx.sampleRate))) {
      buffers[k] = ctx.createBuffer(1, d.length, ctx.sampleRate);
      buffers[k].getChannelData(0).set(d);
    }
  }
  if (ctx.state === 'suspended' && !document.hidden) ctx.resume();
}
export function silence(on) { if (ctx) { if (on) ctx.suspend(); else ctx.resume(); } }

/** gain: 0..1, pan: -1 (left) .. 1 (right). */
export function play(name, gain = 1, pan = 0) {
  if (!ctx || !volume || ctx.state !== 'running' || gain < 0.02) return;
  const now = ctx.currentTime;
  if (voices >= MAX_VOICES || now - (last[name] || -1) < MIN_GAP) return;
  last[name] = now; voices++;
  const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner();
  s.buffer = buffers[name];
  s.playbackRate.value = gain === 1 ? 1 : 0.94 + Math.random() * 0.12;
  g.gain.value = gain; p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
  s.connect(g); g.connect(p); p.connect(master);
  s.onended = () => { voices--; };
  s.start();
}

export function vibrate(ms) {
  if (!vibration) return;
  const LT = window.LT;
  if (LT && LT.vibrate) LT.vibrate(ms); else if (navigator.vibrate) navigator.vibrate(ms);
}
