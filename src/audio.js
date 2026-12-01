// Fully synthesized audio: SFX + adaptive music. No assets.
let ctx = null, master = null, sfxBus = null, musicBus = null, delay = null;
let muted = false;
let musicMode = 'none', nextNoteT = 0, step = 0;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch (e) { ctx = null; return; }
  master = ctx.createGain(); master.gain.value = 0.7; master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  comp.connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(comp);
  musicBus = ctx.createGain(); musicBus.gain.value = 0.32; musicBus.connect(comp);
  delay = ctx.createDelay(1.0); delay.delayTime.value = 0.38;
  const fb = ctx.createGain(); fb.gain.value = 0.38;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
  delay.connect(lp); lp.connect(fb); fb.connect(delay); lp.connect(musicBus);
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.7;
  return muted;
}

function now() { return ctx.currentTime; }

function tone(freq, dur, { type = 'sine', vol = 0.3, slide = null, attack = 0.005, bus = sfxBus, when = 0, toDelay = false } = {}) {
  if (!ctx) return;
  const t = now() + when;
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(bus);
  if (toDelay && delay) g.connect(delay);
  o.start(t); o.stop(t + dur + 0.05);
}

let noiseBuf = null;
function noise(dur, { vol = 0.3, freq = 1200, q = 1, type = 'bandpass', slide = null, when = 0 } = {}) {
  if (!ctx) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = now() + when;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (slide) f.frequency.exponentialRampToValueAtTime(slide, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(sfxBus);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}

export const sfx = {
  jump(n = 1) { const b = [392, 523, 659][n - 1] || 392; tone(b, 0.16, { type: 'square', vol: 0.08, slide: b * 1.6 }); },
  land() { noise(0.12, { vol: 0.25, freq: 300, type: 'lowpass' }); },
  bigLand() { noise(0.35, { vol: 0.5, freq: 200, type: 'lowpass' }); tone(80, 0.3, { vol: 0.4, slide: 40 }); },
  coin() { tone(988, 0.08, { type: 'square', vol: 0.07 }); tone(1319, 0.25, { type: 'square', vol: 0.07, when: 0.07 }); },
  swing(p = 1) { noise(0.18, { vol: 0.22, freq: 900 * p, q: 2, slide: 3000 * p }); },
  heavySwing() { noise(0.4, { vol: 0.35, freq: 400, q: 1.5, slide: 2500 }); tone(110, 0.35, { type: 'sawtooth', vol: 0.08, slide: 60 }); },
  hit() { noise(0.1, { vol: 0.45, freq: 1800, q: 0.8 }); tone(140, 0.12, { type: 'triangle', vol: 0.35, slide: 60 }); },
  bigHit() { noise(0.25, { vol: 0.6, freq: 900, q: 0.6 }); tone(90, 0.3, { type: 'sawtooth', vol: 0.25, slide: 35 }); },
  hurt() { tone(300, 0.25, { type: 'sawtooth', vol: 0.18, slide: 120 }); noise(0.15, { vol: 0.3, freq: 600 }); },
  dodge() { noise(0.22, { vol: 0.18, freq: 2500, q: 3, slide: 600 }); },
  perfect() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.5, { vol: 0.06, when: i * 0.04, toDelay: true })); },
  shard() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, i === 6 ? 0.9 : 0.18, { type: 'square', vol: 0.07, when: i * 0.11, toDelay: true })); },
  bot() { [880, 1175, 1480].forEach((f, i) => tone(f, 0.12, { type: 'triangle', vol: 0.12, when: i * 0.07 })); },
  heal() { [392, 494, 587, 784].forEach((f, i) => tone(f, 0.35, { vol: 0.08, when: i * 0.08, toDelay: true })); },
  roar() { tone(70, 1.4, { type: 'sawtooth', vol: 0.3, slide: 45, attack: 0.1 }); noise(1.2, { vol: 0.35, freq: 250, q: 0.7, slide: 120 }); },
  slam() { noise(0.6, { vol: 0.7, freq: 160, type: 'lowpass' }); tone(55, 0.6, { vol: 0.5, slide: 28 }); },
  death() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.5, { type: 'triangle', vol: 0.12, when: i * 0.22 })); },
  rest() { [262, 330, 392, 523].forEach((f) => tone(f, 1.8, { vol: 0.06, attack: 0.3, toDelay: true })); },
  freeze() { [1568, 2093, 2637].forEach((f, i) => tone(f, 0.6, { type: 'triangle', vol: 0.06, when: i * 0.05, toDelay: true })); noise(0.3, { vol: 0.15, freq: 5000, q: 4 }); },
  throwDisc() { tone(600, 0.25, { type: 'sawtooth', vol: 0.05, slide: 900 }); },
  crate() { noise(0.2, { vol: 0.4, freq: 700, q: 0.7 }); tone(180, 0.1, { type: 'square', vol: 0.08, slide: 90 }); },
  bounce() { tone(220, 0.3, { type: 'sine', vol: 0.25, slide: 880 }); },
  enemyWindup() { tone(200, 0.35, { type: 'sawtooth', vol: 0.05, slide: 420 }); },
  shoot() { tone(900, 0.2, { type: 'triangle', vol: 0.07, slide: 300 }); },
  ring() { tone(1047, 0.15, { type: 'triangle', vol: 0.1 }); tone(1568, 0.2, { type: 'triangle', vol: 0.08, when: 0.06 }); },
  ui() { tone(660, 0.07, { type: 'square', vol: 0.05 }); },
  denied() { tone(180, 0.18, { type: 'square', vol: 0.07 }); },
  levelUp() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.1, when: i * 0.06 })); },
  victory() { [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, i === 6 ? 1.5 : 0.25, { type: 'triangle', vol: 0.12, when: i * 0.16, toDelay: true })); },
  stagger() { tone(1200, 0.5, { type: 'triangle', vol: 0.1, slide: 300 }); noise(0.4, { vol: 0.4, freq: 1200 }); },
  hover() { noise(0.1, { vol: 0.05, freq: 3000, q: 1 }); },
};

// --- Music --------------------------------------------------------------
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19];
const MINOR = [0, 3, 5, 7, 10, 12];
export function setMusic(mode) { musicMode = mode; if (ctx) nextNoteT = Math.max(nextNoteT, now()); }

export function updateMusic() {
  if (!ctx || muted) return;
  const t = now();
  if (nextNoteT < t) nextNoteT = t + 0.05;
  while (nextNoteT < t + 0.2) {
    scheduleStep(nextNoteT - t);
    nextNoteT += musicMode === 'boss' ? 0.15 : 0.42;
    step++;
  }
}

function scheduleStep(when) {
  if (musicMode === 'explore') {
    const chordRoot = [57, 53, 60, 55][Math.floor(step / 16) % 4];
    if (step % 16 === 0) {
      [0, 7, 12, 16].forEach((iv) => tone(midi(chordRoot - 12 + iv), 6.5, { vol: 0.035, attack: 1.5, bus: musicBus, when }));
    }
    if (Math.random() < 0.42) {
      const n = chordRoot + PENTA[Math.floor(Math.random() * PENTA.length)];
      tone(midi(n), 1.2, { type: 'triangle', vol: 0.05, bus: musicBus, when, toDelay: true });
    }
  } else if (musicMode === 'boss') {
    const s = step % 16;
    if (s % 4 === 0) { tone(120, 0.18, { vol: 0.5, slide: 40, bus: musicBus, when }); }
    if (s % 8 === 4) noise(0.15, { vol: 0.3, freq: 1500, when });
    if (s % 2 === 1) noise(0.04, { vol: 0.08, freq: 7000, q: 2, when });
    const root = [45, 45, 41, 43][Math.floor(step / 16) % 4];
    const bassPat = [0, 0, 12, 0, 3, 0, 12, 7];
    tone(midi(root - 12 + bassPat[s % 8]), 0.14, { type: 'sawtooth', vol: 0.07, bus: musicBus, when });
    if (s === 0 || s === 6 || s === 12) {
      const n = root + 12 + MINOR[Math.floor(Math.random() * MINOR.length)];
      tone(midi(n), 0.5, { type: 'square', vol: 0.035, bus: musicBus, when, toDelay: true });
    }
  }
}
function midi(n) { return 440 * Math.pow(2, (n - 69) / 12); }
