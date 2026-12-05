// Generated background music (original, no samples): a small step sequencer playing light funk
// grooves. Songs crossfade by context (menu / roam). Recorded tracks can replace this later through
// the same play(context) API.
import { rng } from '../core/math.js';

const CH = { // chord tones as MIDI note numbers (root first)
  Em7: [40, 43, 47, 50], A7: [45, 49, 52, 55], Cmaj7: [36, 40, 43, 47], B7: [47, 51, 54, 57],
  Dm7: [38, 41, 45, 48], G7: [43, 47, 50, 53], Am7: [45, 48, 52, 55], Fmaj7: [41, 45, 48, 52],
};
const P = (s) => s.split('').map((ch) => (ch === 'x' ? 1 : ch === 'g' ? 0.35 : ch === 'o' ? 2 : 0));

const SONGS = {
  menu: {
    bpm: 94, swing: 0.16, seed: 3,
    bars: ['Fmaj7', 'Em7', 'Dm7', 'G7'],
    kick: P('x.......x.x.....'), snare: P('....x.......x...'), hat: P('x.x.x.x.x.x.x.xo'),
    bass: [0, null, null, null, null, null, 7, null, 12, null, null, 10, null, null, 7, null],
    stab: P('......x.......x.'), lead: 0.35, scale: [60, 62, 64, 67, 69, 72, 74],
  },
  roam: {
    bpm: 112, swing: 0.1, seed: 9,
    bars: ['Em7', 'A7', 'Em7', 'A7', 'Cmaj7', 'B7', 'Em7', 'A7'],
    kick: P('x.....x...x..x..'), snare: P('....x..g....x.g.'), hat: P('xxxoxxxxxxxoxxxx'),
    bass: [0, null, null, 12, null, null, 10, 0, null, null, 7, null, 0, null, 10, 12],
    stab: P('..x....x..x.....'), lead: 0.6, scale: [64, 67, 69, 71, 74, 76, 79],
  },
  job: { // on a delivery: brighter, busier groove
    bpm: 120, swing: 0.08, seed: 21,
    bars: ['Dm7', 'G7', 'Dm7', 'G7', 'Fmaj7', 'Em7', 'Am7', 'G7'],
    kick: P('x.....x.x.....x.'), snare: P('....x..g....x..g'), hat: P('xxxoxxxxxxxoxxxo'),
    bass: [0, null, 12, null, null, 10, null, 7, 0, null, 12, null, 10, null, 7, null],
    stab: P('..x...x...x...x.'), lead: 0.8, scale: [62, 65, 67, 69, 72, 74, 77],
  },
  hurry: { // time running low: faster, tense
    bpm: 138, swing: 0.04, seed: 33,
    bars: ['Am7', 'Am7', 'Fmaj7', 'B7'],
    kick: P('x...x...x...x...'), snare: P('....x.......x.xg'), hat: P('xxxxxxxxxxxxxxxo'),
    bass: [0, null, 0, 12, 0, null, 0, 12, 0, null, 0, 12, 10, null, 7, null],
    stab: P('x.....x.....x...'), lead: 0.9, scale: [69, 71, 72, 74, 76, 77, 80],
  },
};
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class Music {
  constructor(a) {
    this.a = a;
    this.tracks = {};
    for (const name of Object.keys(SONGS)) {
      const g = a.gain(0); g.connect(a.bus.music);
      this.tracks[name] = { name, song: SONGS[name], gain: g, step: 0, nextTime: 0, playing: false, phrases: {} };
    }
    this.current = null;
    this.timer = null;
  }

  /** Switch music context ('menu' | 'roam' | 'job' | 'hurry' | null for silence). */
  play(name) {
    if (this.current === name) return;
    const t = this.a.ctx.currentTime;
    for (const tr of Object.values(this.tracks)) {
      if (tr.name === name) {
        if (!tr.playing) { tr.playing = true; tr.step = 0; tr.nextTime = t + 0.08; }
        tr.gain.gain.cancelScheduledValues(t);
        tr.gain.gain.setTargetAtTime(1, t, 0.4);
      } else if (tr.playing) {
        tr.gain.gain.cancelScheduledValues(t);
        tr.gain.gain.setTargetAtTime(0, t, 0.5);
        tr.stopAt = t + 2.5;
      }
    }
    this.current = name;
    if (!this.timer) this.timer = setInterval(() => this.tick(), 25);
  }

  tick() {
    const a = this.a;
    if (!a.ready) return;
    const now = a.ctx.currentTime;
    for (const tr of Object.values(this.tracks)) {
      if (!tr.playing) continue;
      if (tr.name !== this.current && tr.stopAt && now > tr.stopAt) { tr.playing = false; tr.stopAt = 0; continue; }
      if (tr.nextTime < now - 0.5) tr.nextTime = now + 0.05; // tab was asleep: don't burst-schedule
      const stepDur = 60 / tr.song.bpm / 4;
      while (tr.nextTime < now + 0.12) {
        const swing = tr.step % 2 ? tr.song.swing * stepDur : 0;
        this.playStep(tr, tr.step, tr.nextTime + swing, stepDur);
        tr.step++;
        tr.nextTime += stepDur;
      }
    }
    if (Object.values(this.tracks).every((tr) => !tr.playing)) { clearInterval(this.timer); this.timer = null; }
  }

  playStep(tr, step, t, sd) {
    const s = tr.song, i = step % 16, bar = Math.floor(step / 16) % s.bars.length, out = tr.gain;
    const chord = CH[s.bars[bar]];
    if (s.kick[i]) this.kick(out, t, 0.85);
    if (s.snare[i]) this.snare(out, t, 0.5 * s.snare[i]);
    if (s.hat[i]) this.hat(out, t, s.hat[i] === 2 ? 0.18 : 0.04, i % 4 === 0 ? 0.16 : 0.1);
    const b = s.bass[i];
    if (b !== null && b !== undefined) this.bass(out, t, chord[0] - 12 + b, sd * (i % 4 === 3 ? 1 : 1.6), 0.55);
    if (s.stab[i]) this.stab(out, t, chord.slice(1).map((m) => m + 12), 0.1);
    // Lead: a generated 2-bar phrase per (bar pair), repeated with variation.
    const pair = Math.floor((Math.floor(step / 16) % s.bars.length) / 2);
    const key = `${pair}`;
    if (!tr.phrases[key]) {
      const R = rng(s.seed * 100 + pair);
      const notes = {};
      let deg = R.int(1, 4);
      for (let k = 0; k < 32; k++) {
        if ((k % 4 === 0 ? 0.45 : k % 2 === 0 ? 0.3 : 0.12) * s.lead > R()) {
          deg = Math.max(0, Math.min(s.scale.length - 1, deg + R.pick([-2, -1, -1, 1, 1, 2, 0])));
          notes[k] = { m: s.scale[deg], len: R.pick([1, 2, 2, 3]) };
        }
      }
      tr.phrases[key] = notes;
    }
    const n = tr.phrases[key][(Math.floor(step / 16) % 2) * 16 + i];
    if (n && Math.floor(step / (16 * s.bars.length)) % 2 === 1) this.lead(out, t, n.m, n.len * sd, 0.07); // lead on every other loop
  }

  // ---- instruments
  kick(out, t, v) {
    const a = this.a, o = a.osc('sine', 150, t), g = a.gain();
    o.frequency.exponentialRampToValueAtTime(46, t + 0.16);
    a.env(g, t, v * 0.9, 0.002, 0.24);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.3);
  }
  snare(out, t, v) {
    const a = this.a, n = a.noiseSrc(t, 0.14), f = a.filter('highpass', 1700, 0.7), g = a.gain();
    a.env(g, t, v * 0.5, 0.002, 0.12);
    n.connect(f).connect(g).connect(out);
    const o = a.osc('triangle', 190, t), g2 = a.gain();
    a.env(g2, t, v * 0.35, 0.002, 0.07);
    o.connect(g2).connect(out); o.start(t); o.stop(t + 0.1);
  }
  hat(out, t, len, v) {
    const a = this.a, n = a.noiseSrc(t, len), f = a.filter('highpass', 7200, 0.5), g = a.gain();
    a.env(g, t, v, 0.001, len);
    n.connect(f).connect(g).connect(out);
  }
  bass(out, t, m, len, v) {
    const a = this.a, o = a.osc('sawtooth', hz(m), t), o2 = a.osc('square', hz(m - 12), t), f = a.filter('lowpass', 300, 7), g = a.gain();
    f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(1300, t + 0.02); f.frequency.exponentialRampToValueAtTime(320, t + 0.18);
    const g2 = a.gain(0.5); o2.connect(g2).connect(f);
    a.env(g, t, v * 0.45, 0.004, Math.max(0.1, len));
    o.connect(f).connect(g).connect(out);
    o.start(t); o2.start(t); o.stop(t + len + 0.1); o2.stop(t + len + 0.1);
  }
  stab(out, t, ms, v) {
    const a = this.a, f = a.filter('lowpass', 2200, 1.5), g = a.gain();
    a.env(g, t, v, 0.004, 0.13);
    f.connect(g).connect(out);
    for (const m of ms) for (const det of [-6, 6]) { const o = a.osc('square', hz(m), t); o.detune.value = det; o.connect(f); o.start(t); o.stop(t + 0.2); }
  }
  lead(out, t, m, len, v) {
    const a = this.a, o = a.osc('triangle', hz(m), t), o2 = a.osc('sine', hz(m + 12), t), g = a.gain();
    o.frequency.setValueAtTime(hz(m) * 0.97, t); o.frequency.linearRampToValueAtTime(hz(m), t + 0.03);
    const g2 = a.gain(0.3); o2.connect(g2).connect(g);
    a.env(g, t, v, 0.01, Math.max(0.12, len * 0.9));
    o.connect(g).connect(out);
    o.start(t); o2.start(t); o.stop(t + len + 0.15); o2.stop(t + len + 0.15);
  }
}
