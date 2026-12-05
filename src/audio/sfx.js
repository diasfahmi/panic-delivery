// Synthesized one-shot sound recipes (no audio files to download). Each recipe:
//   { dur, bus?, vary?, play(a, out, t, { pitch, vol }) }   a = AudioManager, out = destination node.
// Later phases can swap any recipe for a recorded sample without touching gameplay code.

function thump(a, out, t, f0, f1, dur, vol) {
  const o = a.osc('sine', f0, t), g = a.gain();
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  a.env(g, t, vol, 0.004, dur);
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
}
function noiseHit(a, out, t, type, freq, q, dur, vol, sweepTo) {
  const n = a.noiseSrc(t, dur), f = a.filter(type, freq, q), g = a.gain();
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  a.env(g, t, vol, 0.003, dur);
  n.connect(f).connect(g).connect(out);
}
function tone(a, out, t, type, f0, dur, vol, f1, attack = 0.005) {
  const o = a.osc(type, f0, t), g = a.gain();
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  a.env(g, t, vol, attack, dur);
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + attack + 0.05);
}

export const SFX = {
  // "Tin!" - a buzzy scooter horn: two detuned squares through a bandpass.
  horn: {
    dur: 0.3, vary: 0.01,
    play(a, out, t, { pitch, vol }) {
      const f = a.filter('bandpass', 900, 0.9), g = a.gain();
      for (const fr of [410, 497]) { const o = a.osc('square', fr * pitch, t); o.connect(f); o.start(t); o.stop(t + 0.28); }
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.32 * vol, t + 0.01);
      g.gain.setValueAtTime(0.32 * vol, t + 0.2); g.gain.linearRampToValueAtTime(0.0001, t + 0.26);
      f.connect(g).connect(out);
    },
  },
  crash: {
    dur: 0.45,
    play(a, out, t, { pitch, vol }) {
      noiseHit(a, out, t, 'lowpass', 3200 * pitch, 0.7, 0.32, 0.55 * vol, 260);
      thump(a, out, t, 130 * pitch, 42, 0.26, 0.8 * vol);
      noiseHit(a, out, t + 0.03, 'bandpass', 2600 * pitch, 3, 0.22, 0.25 * vol); // plastic rattle
    },
  },
  crashHard: {
    dur: 0.9,
    play(a, out, t, { pitch, vol }) {
      SFX.crash.play(a, out, t, { pitch: pitch * 0.85, vol: vol * 1.1 });
      tone(a, out, t + 0.01, 'sine', 523 * pitch, 0.55, 0.12 * vol);   // metal clang partials
      tone(a, out, t + 0.01, 'sine', 1187 * pitch, 0.35, 0.08 * vol);
      tone(a, out, t + 0.12, 'triangle', 1100 * pitch, 0.5, 0.07 * vol, 320); // comedic slide-whistle drop
    },
  },
  scrape: {
    dur: 0.14, vary: 0.15,
    play(a, out, t, { pitch, vol }) { noiseHit(a, out, t, 'bandpass', 1900 * pitch, 2.5, 0.12, 0.18 * vol); },
  },
  bump: { // speed bump (polisi tidur): suspension thud + plastic body clack
    dur: 0.35,
    play(a, out, t, { pitch, vol }) {
      thump(a, out, t, 95 * pitch, 40, 0.22, 0.75 * vol);
      noiseHit(a, out, t + 0.015, 'highpass', 2400, 0.8, 0.05, 0.3 * vol);
      thump(a, out, t + 0.11, 80 * pitch, 38, 0.16, 0.45 * vol);
    },
  },
  pothole: {
    dur: 0.3,
    play(a, out, t, { pitch, vol }) {
      thump(a, out, t, 70 * pitch, 34, 0.2, 0.8 * vol);
      noiseHit(a, out, t, 'bandpass', 900 * pitch, 1.5, 0.09, 0.35 * vol);
    },
  },
  land: { dur: 0.25, play(a, out, t, { pitch, vol }) { thump(a, out, t, 85 * pitch, 36, 0.18, 0.55 * vol); } },
  curb: { dur: 0.15, vary: 0.1, play(a, out, t, { pitch, vol }) { thump(a, out, t, 120 * pitch, 60, 0.08, 0.35 * vol); noiseHit(a, out, t, 'highpass', 3000, 1, 0.03, 0.12 * vol); } },
  boost: {
    dur: 0.6,
    play(a, out, t, { pitch, vol }) {
      noiseHit(a, out, t, 'bandpass', 500 * pitch, 1.4, 0.55, 0.3 * vol, 2600 * pitch);
      tone(a, out, t, 'sawtooth', 140 * pitch, 0.35, 0.07 * vol, 320 * pitch, 0.02);
    },
  },
  boostEmpty: {
    dur: 0.45,
    play(a, out, t, { pitch, vol }) { for (let i = 0; i < 3; i++) thump(a, out, t + i * 0.11, 150 * pitch, 60, 0.07, 0.3 * vol); },
  },
  // UI
  click: { dur: 0.08, vary: 0.04, play(a, out, t, { pitch, vol }) { tone(a, out, t, 'triangle', 880 * pitch, 0.06, 0.18 * vol, 660 * pitch); } },
  open: { dur: 0.2, play(a, out, t, { pitch, vol }) { tone(a, out, t, 'triangle', 520 * pitch, 0.09, 0.16 * vol); tone(a, out, t + 0.07, 'triangle', 780 * pitch, 0.12, 0.16 * vol); } },
  close: { dur: 0.2, play(a, out, t, { pitch, vol }) { tone(a, out, t, 'triangle', 780 * pitch, 0.09, 0.14 * vol); tone(a, out, t + 0.07, 'triangle', 520 * pitch, 0.12, 0.14 * vol); } },
  area: { // marimba-ish two-note chime when entering a new part of town
    dur: 0.6, vary: 0,
    play(a, out, t, { pitch, vol }) {
      for (const [i, f] of [[0, 659], [1, 988]]) { tone(a, out, t + i * 0.11, 'sine', f * pitch, 0.45, 0.16 * vol); tone(a, out, t + i * 0.11, 'sine', f * 4 * pitch, 0.08, 0.04 * vol); }
    },
  },
  nope: { dur: 0.3, play(a, out, t, { pitch, vol }) { tone(a, out, t, 'square', 220 * pitch, 0.12, 0.1 * vol); tone(a, out, t + 0.13, 'square', 175 * pitch, 0.15, 0.1 * vol); } },
  // Ambience one-shots (played spatially on the env bus by ambience.js)
  chirp: {
    dur: 0.3, bus: 'env', vary: 0.2,
    play(a, out, t, { pitch, vol }) { for (let i = 0; i < 3; i++) tone(a, out, t + i * 0.08, 'sine', 3200 * pitch, 0.05, 0.05 * vol, 4300 * pitch, 0.003); },
  },
  cluck: { // chicken: "petok petok"
    dur: 0.5, bus: 'env', vary: 0.1,
    play(a, out, t, { pitch, vol }) {
      for (let i = 0; i < 3; i++) { const f = a.filter('bandpass', 1100 * pitch, 4); const o = a.osc('square', 520 * pitch * (i === 2 ? 1.25 : 1), t + i * 0.13); const g = a.gain(); a.env(g, t + i * 0.13, 0.12 * vol, 0.004, 0.07); o.connect(f).connect(g).connect(out); o.start(t + i * 0.13); o.stop(t + i * 0.13 + 0.1); }
    },
  },
  bark: {
    dur: 0.45, bus: 'env', vary: 0.1,
    play(a, out, t, { pitch, vol }) {
      for (let i = 0; i < 2; i++) { noiseHit(a, out, t + i * 0.2, 'bandpass', 600 * pitch, 3, 0.11, 0.25 * vol); tone(a, out, t + i * 0.2, 'sawtooth', 330 * pitch, 0.1, 0.05 * vol, 220 * pitch); }
    },
  },
  farHorn: {
    dur: 0.5, bus: 'env', vary: 0.12,
    play(a, out, t, { pitch, vol }) {
      const f = a.filter('lowpass', 1400, 0.7), g = a.gain();
      for (const fr of [370, 450]) { const o = a.osc('square', fr * pitch, t); o.connect(f); o.start(t); o.stop(t + 0.45); }
      a.env(g, t, 0.12 * vol, 0.01, 0.38, 'lin');
      f.connect(g).connect(out);
    },
  },
  passBy: { // a motorbike passing somewhere nearby
    dur: 2.2, bus: 'env', vary: 0.1,
    play(a, out, t, { pitch, vol }) {
      const o = a.osc('sawtooth', 95 * pitch, t), f = a.filter('lowpass', 700, 1), g = a.gain();
      o.frequency.linearRampToValueAtTime(120 * pitch, t + 1); o.frequency.linearRampToValueAtTime(80 * pitch, t + 2.1);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.12 * vol, t + 1); g.gain.linearRampToValueAtTime(0.0001, t + 2.1);
      o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + 2.2);
    },
  },
};
