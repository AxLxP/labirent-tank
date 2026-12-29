// Sounds, computed once by formula (no sound files), and vibration.
const TAU = Math.PI * 2;

/**
 * All sounds as samples between -1 and 1 at `rate` samples per second. The owner wants them deep, but phone speakers
 * hardly play anything below 250 Hz: the weight comes from 200-600 Hz and from the overtones that `warm` adds to low tones.
 */
export function synth(rate) {
  const make = (sec, peak, f) => {
    const out = new Float32Array(Math.round(sec * rate));
    let max = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      out[i] = f(t) * Math.min(1, t / 0.002) * Math.min(1, (sec - t) / 0.02); // no click at the start and the end
      max = Math.max(max, Math.abs(out[i]));
    }
    return out.map(v => v * peak / max);
  };
  const noise = (cut) => { // white noise, low-passed twice, about as loud as a sine
    let v = 0, w = 0; const k = 1 - Math.exp(-TAU * cut / rate), gain = 1.6 / Math.sqrt(k);
    return () => { v += (Math.random() * 2 - 1 - v) * k; w += (v - w) * k; return w * gain; };
  };
  const sweep = (from, to, sec) => { let p = 0; return (t) => Math.sin(p += TAU * from * Math.pow(to / from, Math.min(1, t / sec)) / rate); };
  const warm = (v, drive) => Math.tanh(v * drive);
  const fade = (t, sec) => Math.exp(-t / sec);
  const notes = (list, len, gap) => (t) => list.reduce((s, f, i) => {
    const u = t - i * gap;
    return u < 0 ? s : s + (Math.sin(TAU * f * u) + 0.3 * Math.sin(2 * TAU * f * u)) * fade(u, len) * Math.min(1, u / 0.008);
  }, 0);
  const one = (n, p, f) => (t) => f(t, n ? n() : 0, p ? p(t) : 0);
  const crack = noise(1500), rumble = noise(330);
  return {
    shot: make(0.32, 0.95, one(noise(750), sweep(300, 75, 0.12), (t, n, s) => warm(s * fade(t, 0.09) + n * 0.6 * fade(t, 0.05), 2.2))),
    gatling: make(0.13, 0.7, one(noise(900), sweep(330, 130, 0.06), (t, n, s) => warm(s * fade(t, 0.035) + n * 0.5 * fade(t, 0.02), 1.8))),
    bounce: make(0.13, 0.7, one(noise(600), sweep(430, 260, 0.05), (t, n, s) => warm(s * fade(t, 0.03) + n * 0.4 * fade(t, 0.012), 1.4))),
    // sniper tank: a dry crack with a long dark tail; a wall that a bullet goes through
    snipe: make(0.75, 1, one(noise(520), sweep(480, 70, 0.1), (t, n, s) => warm(crack() * 0.6 * fade(t, 0.025) + s * fade(t, 0.08) + n * 0.7 * fade(t, 0.2), 2.6))),
    pierce: make(0.16, 0.7, one(noise(700), sweep(340, 180, 0.06), (t, n, s) => warm(n * fade(t, 0.035) + s * 0.5 * fade(t, 0.03), 1.8))),
    // mortar tank: a short full thump; the shell coming down; feet and barrel that move
    mortar: make(0.42, 1, one(noise(480), sweep(400, 120, 0.09), (t, n, s) => warm(crack() * 0.35 * fade(t, 0.018) + s * fade(t, 0.07) + n * 0.9 * fade(t, 0.09), 2.4))),
    fall: make(0.55, 0.55, one(noise(700), sweep(820, 380, 0.5), (t, n, s) => (s * 0.8 + n * 0.35) * Math.min(1, t / 0.3))),
    dig: make(0.5, 0.65, one(noise(650), sweep(230, 300, 0.4), (t, n, s) => warm(s * 0.5 + n * 0.6, 1.8) * (0.6 + 0.4 * Math.sign(Math.sin(TAU * 13 * t))) * fade(t, 0.3))),
    // a short crack, a heavy thump and a long uneven rumble
    boom: make(1.5, 1, one(null, sweep(190, 38, 0.45), (t, n, s) => warm(crack() * 0.7 * fade(t, 0.04) + s * 1.1 * fade(t, 0.22)
      + rumble() * fade(t, 0.38) * (0.8 + 0.2 * Math.sin(TAU * 11 * t)), 2.4))),
    // explosive bullet: shorter and drier than boom
    blast: make(0.6, 0.95, one(noise(900), sweep(330, 70, 0.2), (t, n, s) => warm(n * 0.9 * fade(t, 0.07) + s * fade(t, 0.12), 2.4))),
    puff: make(0.22, 0.7, one(noise(450), null, (t, n) => n * fade(t, 0.06))),
    laser: make(0.45, 0.8, one(null, sweep(620, 110, 0.35), (t, n, s) => warm(s * fade(t, 0.18), 2.5))),
    missile: make(0.6, 0.8, one(noise(500), sweep(90, 210, 0.45), (t, n, s) => warm(n + s * 0.5, 1.3) * Math.min(1, t / 0.05) * fade(t, 0.22))),
    mine: make(0.16, 0.8, one(noise(600), sweep(260, 120, 0.07), (t, n, s) => warm(s * fade(t, 0.04) + n * 0.4 * fade(t, 0.02), 1.6))),
    shield: make(0.4, 0.7, one(null, sweep(720, 300, 0.3), (t, n, s) => (s + Math.sin(TAU * 905 * t) * 0.4) * fade(t, 0.11))),
    pick: make(0.4, 0.6, notes([392, 587], 0.1, 0.09)),
    alarm: make(0.7, 0.75, notes([392, 294, 392, 294], 0.09, 0.13)),
    tick: make(0.12, 0.55, notes([440], 0.03, 0)),
    shift: make(0.8, 0.95, one(noise(420), sweep(150, 420, 0.5), (t, n, s) => warm(n * 0.9 + s * 0.6, 1.8) * Math.min(1, t / 0.04) * fade(t, 0.22))), // walls that move
    win: make(1.1, 0.7, notes([262, 330, 392, 523], 0.2, 0.13)),
    lose: make(1, 0.7, notes([262, 220, 175], 0.22, 0.18)),
    draw: make(0.7, 0.7, notes([262, 262], 0.16, 0.2)),
  };
}

/** Wind or rain without a seam: the end fades into the beginning. */
function rushing(rate, cut) {
  const n = rate * 4, m = rate, raw = new Float32Array(n + m), k = 1 - Math.exp(-TAU * cut / rate);
  let v = 0, w = 0, max = 0;
  for (let i = 0; i < raw.length; i++) { v += (Math.random() * 2 - 1 - v) * k; w += (v - w) * k; raw[i] = w; max = Math.max(max, Math.abs(w)); }
  return raw.subarray(0, n).map((x, i) => (i < m ? x * i / m + raw[n + i] * (1 - i / m) : x) / max * (1 + 0.35 * Math.sin(TAU * i / n * 3)) / 1.35);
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
let storm = null, stormKind = '';
/** Sound of the weather, level 0..1. Called every frame. */
export function stormSound(kind, level) {
  if (!ctx || ctx.state !== 'running') return;
  if (level > 0 && stormKind !== kind) {
    if (storm) storm.source.stop();
    const d = rushing(ctx.sampleRate, { rain: 1100, sand: 520, snow: 420, fog: 180 }[kind]), b = ctx.createBuffer(1, d.length, ctx.sampleRate);
    b.getChannelData(0).set(d);
    storm = { source: ctx.createBufferSource(), gain: ctx.createGain() };
    storm.source.buffer = b; storm.source.loop = true; storm.gain.gain.value = 0;
    storm.source.connect(storm.gain); storm.gain.connect(master); storm.source.start();
    stormKind = kind;
  }
  if (!storm) return;
  storm.gain.gain.setTargetAtTime(level * 0.3, ctx.currentTime, 0.2);
  if (level <= 0 && storm.gain.gain.value < 0.002) { storm.source.stop(); storm = null; stormKind = ''; }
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
