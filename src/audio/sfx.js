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
  // ---- packages (one pickup/placement sound per type, plus damage and delivery stingers)
  pkg_regular: { // cardboard: soft thud + paper scuff
    dur: 0.3, vary: 0.08,
    play(a, out, t, { pitch, vol }) {
      thump(a, out, t, 180 * pitch, 70, 0.12, 0.5 * vol);
      noiseHit(a, out, t + 0.01, 'bandpass', 1500 * pitch, 1.2, 0.12, 0.28 * vol, 700);
    },
  },
  pkg_fragile: { // careful placement, then glass jingling inside
    dur: 0.6, vary: 0.05,
    play(a, out, t, { pitch, vol }) {
      thump(a, out, t, 220 * pitch, 110, 0.08, 0.25 * vol);
      for (let i = 0; i < 5; i++) tone(a, out, t + 0.06 + i * 0.055 + Math.random() * 0.02, 'sine', (2600 + Math.random() * 1800) * pitch, 0.12, 0.05 * vol);
    },
  },
  pkg_heavy: { // a big sack lands: deep double thump + groan
    dur: 0.55, vary: 0.05,
    play(a, out, t, { pitch, vol }) {
      thump(a, out, t, 90 * pitch, 32, 0.3, 0.95 * vol);
      noiseHit(a, out, t, 'lowpass', 600, 0.8, 0.22, 0.4 * vol);
      thump(a, out, t + 0.16, 70 * pitch, 30, 0.2, 0.5 * vol);
      tone(a, out, t + 0.05, 'sawtooth', 120 * pitch, 0.3, 0.04 * vol, 85 * pitch, 0.02); // "hrrngh"
    },
  },
  pkg_oversized: { // big box dragged: long cardboard friction + bonk
    dur: 0.8, vary: 0.06,
    play(a, out, t, { pitch, vol }) {
      noiseHit(a, out, t, 'bandpass', 700 * pitch, 2, 0.5, 0.32 * vol, 1400 * pitch);
      thump(a, out, t + 0.48, 140 * pitch, 55, 0.18, 0.6 * vol);
    },
  },
  pkg_cod: { // cash register: key clack + "ka-ching"
    dur: 0.7, vary: 0.02,
    play(a, out, t, { pitch, vol }) {
      noiseHit(a, out, t, 'highpass', 2500, 1, 0.04, 0.3 * vol);
      noiseHit(a, out, t + 0.07, 'highpass', 2500, 1, 0.04, 0.25 * vol);
      for (const [d, f] of [[0.16, 2093], [0.22, 2637]]) { tone(a, out, t + d, 'sine', f * pitch, 0.45, 0.14 * vol); tone(a, out, t + d, 'sine', f * 2.76 * pitch, 0.2, 0.04 * vol); }
    },
  },
  pkg_special: { // sparkly arpeggio
    dur: 0.7, vary: 0,
    play(a, out, t, { pitch, vol }) {
      [784, 988, 1175, 1568].forEach((f, i) => { tone(a, out, t + i * 0.06, 'triangle', f * pitch, 0.3, 0.1 * vol); tone(a, out, t + i * 0.06, 'sine', f * 2 * pitch, 0.15, 0.03 * vol); });
    },
  },
  pkgDamage: { // cardboard crunch
    dur: 0.3, vary: 0.12,
    play(a, out, t, { pitch, vol }) {
      for (let i = 0; i < 3; i++) noiseHit(a, out, t + i * 0.035, 'bandpass', (900 + i * 500) * pitch, 2, 0.06, 0.3 * vol);
      thump(a, out, t, 160 * pitch, 80, 0.08, 0.3 * vol);
    },
  },
  glassCrack: { // fragile cargo cracking: tinkles
    dur: 0.5, vary: 0.08,
    play(a, out, t, { pitch, vol }) {
      noiseHit(a, out, t, 'highpass', 4500, 0.8, 0.06, 0.3 * vol);
      for (let i = 0; i < 6; i++) tone(a, out, t + 0.02 + Math.random() * 0.3, 'sine', (3000 + Math.random() * 3000) * pitch, 0.08, 0.06 * vol);
    },
  },
  pkgBroken: { // comedic smash + sad descending whistle
    dur: 1.1, vary: 0.03,
    play(a, out, t, { pitch, vol }) {
      SFX.glassCrack.play(a, out, t, { pitch, vol: vol * 1.3 });
      noiseHit(a, out, t, 'lowpass', 2400, 0.8, 0.3, 0.4 * vol, 300);
      tone(a, out, t + 0.25, 'triangle', 900 * pitch, 0.7, 0.09 * vol, 240 * pitch, 0.02);
    },
  },
  deliverOk: { // happy 4-note jingle
    dur: 1.0, vary: 0,
    play(a, out, t, { pitch, vol }) {
      [523, 659, 784, 1047].forEach((f, i) => { tone(a, out, t + i * 0.09, 'square', f * pitch, 0.16, 0.06 * vol); tone(a, out, t + i * 0.09, 'triangle', f * pitch, 0.3, 0.12 * vol); });
      tone(a, out, t + 0.36, 'triangle', 1319 * pitch, 0.5, 0.1 * vol);
    },
  },
  deliverBad: { // "wah-wah" trombone
    dur: 1.2, vary: 0,
    play(a, out, t, { pitch, vol }) {
      [311, 294, 277].forEach((f, i) => tone(a, out, t + i * 0.24, 'sawtooth', f * pitch, 0.22, 0.07 * vol, f * 0.97 * pitch, 0.02));
      tone(a, out, t + 0.72, 'sawtooth', 262 * pitch, 0.5, 0.07 * vol, 233 * pitch, 0.02);
    },
  },
  jobAccept: { // stamp + ding
    dur: 0.5, vary: 0.02,
    play(a, out, t, { pitch, vol }) {
      thump(a, out, t, 200 * pitch, 90, 0.07, 0.4 * vol);
      noiseHit(a, out, t, 'bandpass', 1200, 1, 0.04, 0.25 * vol);
      tone(a, out, t + 0.08, 'sine', 1318 * pitch, 0.35, 0.12 * vol);
    },
  },
  timeLow: { // urgent double beep
    dur: 0.4, vary: 0,
    play(a, out, t, { pitch, vol }) { for (let i = 0; i < 2; i++) tone(a, out, t + i * 0.14, 'square', 1250 * pitch, 0.08, 0.09 * vol); },
  },
  tick: { dur: 0.06, vary: 0, play(a, out, t, { pitch, vol }) { tone(a, out, t, 'square', 1800 * pitch, 0.03, 0.04 * vol); } },
  hmm: { // customer "hmm?" (voice-like formant glide)
    dur: 0.5, vary: 0.15,
    play(a, out, t, { pitch, vol }) {
      const o = a.osc('sawtooth', 170 * pitch, t), f = a.filter('bandpass', 700, 3), g = a.gain();
      o.frequency.linearRampToValueAtTime(230 * pitch, t + 0.3);
      a.env(g, t, 0.12 * vol, 0.04, 0.35);
      o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + 0.45);
    },
  },
  coin: { dur: 0.3, vary: 0.04, play(a, out, t, { pitch, vol }) { tone(a, out, t, 'square', 988 * pitch, 0.06, 0.07 * vol); tone(a, out, t + 0.06, 'square', 1319 * pitch, 0.18, 0.07 * vol); } },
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
  // ---- Phase 3: city NPCs
  carHorn: { // a car's "tet-teeet": lower, fuller than the scooter horn
    dur: 0.6, vary: 0.04,
    play(a, out, t, { pitch, vol }) {
      const f = a.filter('lowpass', 1500, 0.8), g = a.gain();
      for (const fr of [311, 392, 466]) { const o = a.osc('sawtooth', fr * pitch, t); o.connect(f); o.start(t); o.stop(t + 0.55); }
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16 * vol, t + 0.01);
      g.gain.setValueAtTime(0.16 * vol, t + 0.1); g.gain.linearRampToValueAtTime(0.02 * vol, t + 0.13);
      g.gain.linearRampToValueAtTime(0.16 * vol, t + 0.17); g.gain.setValueAtTime(0.16 * vol, t + 0.46); g.gain.linearRampToValueAtTime(0.0001, t + 0.52);
      f.connect(g).connect(out);
    },
  },
  motoHorn: { // another scooter's "tin tin!"
    dur: 0.4, vary: 0.06,
    play(a, out, t, { pitch, vol }) { for (let i = 0; i < 2; i++) SFX.horn.play(a, out, t + i * 0.17, { pitch: pitch * 1.18, vol: vol * 0.7 }); },
  },
  npcPass: { // a vehicle whooshing past close by (Doppler-ish: pitch falls as it goes)
    dur: 1.2, vary: 0.08,
    play(a, out, t, { pitch, vol }) {
      const o = a.osc('sawtooth', 150 * pitch, t), f = a.filter('lowpass', 900, 1.2), g = a.gain();
      o.frequency.linearRampToValueAtTime(165 * pitch, t + 0.35); o.frequency.exponentialRampToValueAtTime(95 * pitch, t + 1.1);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16 * vol, t + 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
      o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + 1.2);
      noiseHit(a, out, t + 0.2, 'bandpass', 900, 0.8, 0.6, 0.12 * vol, 300); // wind
    },
  },
  nearMiss: { // comedy slide whistle up + "whoosh"
    dur: 0.6,
    play(a, out, t, { pitch, vol }) {
      tone(a, out, t, 'sine', 500 * pitch, 0.42, 0.12 * vol, 1500 * pitch, 0.02);
      noiseHit(a, out, t, 'bandpass', 1800, 1.2, 0.35, 0.16 * vol, 500);
    },
  },
  yelp: { // a pedestrian's startled "eh!": quick rising voice glide
    dur: 0.3, vary: 0.2,
    play(a, out, t, { pitch, vol }) {
      const o = a.osc('sawtooth', 260 * pitch, t), f = a.filter('bandpass', 1100 * pitch, 2.5), g = a.gain();
      o.frequency.exponentialRampToValueAtTime(520 * pitch, t + 0.16);
      a.env(g, t, 0.14 * vol, 0.01, 0.2);
      o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + 0.25);
    },
  },
  pedOof: { // "aduh!": falling voice + body thump + comedy boing
    dur: 0.7, vary: 0.12,
    play(a, out, t, { pitch, vol }) {
      const o = a.osc('sawtooth', 330 * pitch, t), f = a.filter('bandpass', 800 * pitch, 2), g = a.gain();
      o.frequency.exponentialRampToValueAtTime(150 * pitch, t + 0.3);
      a.env(g, t, 0.16 * vol, 0.01, 0.32);
      o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + 0.36);
      thump(a, out, t + 0.12, 110, 45, 0.2, 0.5 * vol);
      tone(a, out, t + 0.2, 'sine', 180 * pitch, 0.35, 0.1 * vol, 420 * pitch); // boing
    },
  },
  phoneRing: { // a cheap phone ringtone: two warbling bursts
    dur: 1.1, vary: 0,
    play(a, out, t, { vol }) {
      for (let k = 0; k < 2; k++) for (let i = 0; i < 8; i++) tone(a, out, t + k * 0.5 + i * 0.045, 'square', i % 2 ? 1320 : 1760, 0.04, 0.05 * vol);
    },
  },
  chatter: { // warung talk: a few overlapping voice-like syllables (ambience)
    dur: 1.4, bus: 'env', vary: 0.15,
    play(a, out, t, { pitch, vol }) {
      for (let i = 0; i < 7; i++) {
        const st = t + i * 0.16 + Math.random() * 0.08, f0 = (140 + Math.random() * 120) * pitch;
        const o = a.osc('sawtooth', f0, st), f = a.filter('bandpass', 500 + Math.random() * 900, 3), g = a.gain();
        o.frequency.linearRampToValueAtTime(f0 * (0.85 + Math.random() * 0.4), st + 0.12);
        a.env(g, st, 0.05 * vol, 0.02, 0.12);
        o.connect(f).connect(g).connect(out); o.start(st); o.stop(st + 0.18);
      }
      if (Math.random() < 0.4) tone(a, out, t + 0.9, 'triangle', 420 * pitch, 0.25, 0.04 * vol, 300 * pitch); // a laugh-ish drop
    },
  },
  vendorCall: { // a market seller's long sing-song call ("sayuuur...")
    dur: 1.3, bus: 'env', vary: 0.1,
    play(a, out, t, { pitch, vol }) {
      const o = a.osc('sawtooth', 240 * pitch, t), f = a.filter('bandpass', 900, 2.5), g = a.gain();
      o.frequency.linearRampToValueAtTime(300 * pitch, t + 0.25); o.frequency.setValueAtTime(300 * pitch, t + 0.7); o.frequency.linearRampToValueAtTime(220 * pitch, t + 1.1);
      f.frequency.linearRampToValueAtTime(650, t + 1.1);
      a.env(g, t, 0.08 * vol, 0.06, 1.1, 'lin');
      o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + 1.25);
    },
  },
  clatter: { // market activity: crates, scales, plastic bags
    dur: 0.6, bus: 'env', vary: 0.2,
    play(a, out, t, { pitch, vol }) {
      for (let i = 0; i < 4; i++) noiseHit(a, out, t + i * 0.09 + Math.random() * 0.05, 'bandpass', (1400 + Math.random() * 1800) * pitch, 4, 0.05, 0.1 * vol);
    },
  },
};
