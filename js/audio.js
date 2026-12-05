// Tiny WebAudio synth: every sound is generated, so there are no asset files to load.
(function (PD) {
  let ctx = null, master = null, muted = false;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.35;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, dur, type = 'square', vol = 0.3, slideTo = null, delay = 0) {
    if (muted || !ensure()) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function noise(dur, vol = 0.3, filterFreq = 1200, delay = 0) {
    if (muted || !ensure()) return;
    const t = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf; f.type = 'lowpass'; f.frequency.value = filterFreq; g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t);
  }

  const vary = (f) => f * (0.92 + Math.random() * 0.16); // small pitch variation so repeats don't grate

  PD.Sfx = {
    unlock: ensure,
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
    pickup() { const f = vary(440); tone(f, 0.08, 'square', 0.2, f * 2); tone(f * 2, 0.08, 'square', 0.15, f * 3, 0.07); },
    heavyPickup() { tone(vary(110), 0.2, 'square', 0.2, 70); },
    glassTink() { tone(vary(2400), 0.09, 'sine', 0.12, 3000); tone(vary(3100), 0.06, 'sine', 0.08, null, 0.04); },
    deliver() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'triangle', 0.3, null, i * 0.07)); },
    bonk(power = 1) { tone(220 * (0.8 + Math.random() * 0.4), 0.18, 'square', 0.25 * power, 70); noise(0.08, 0.2 * power, 900); },
    boing() { const f = vary(180); tone(f, 0.25, 'sine', 0.35, f * 2.9); },
    honk() { tone(370, 0.14, 'sawtooth', 0.15); tone(311, 0.18, 'sawtooth', 0.15, null, 0.16); },
    slip() { tone(300, 0.5, 'sine', 0.3, 1400); },
    splash() { noise(0.25, 0.25, 2500); },
    yelp() { const f = vary(700); tone(f, 0.12, 'triangle', 0.2, f * 1.6); },
    explode() { noise(0.6, 0.5, 700); tone(120, 0.5, 'square', 0.25, 40); },
    tick() { tone(1200, 0.04, 'square', 0.12); },
    dash() { tone(200 * (0.9 + Math.random() * 0.2), 0.15, 'sawtooth', 0.12, 600); noise(0.12, 0.08, 3000); },
    dashReady() { tone(1320, 0.06, 'sine', 0.12); tone(1760, 0.08, 'sine', 0.1, null, 0.05); },
    denied() { tone(140, 0.07, 'square', 0.08); },
    // Whoosh that climbs in pitch as the combo grows.
    nearMiss(combo = 0) { const f = 500 + Math.min(combo, 12) * 60; tone(f, 0.12, 'triangle', 0.18, f * 1.8); noise(0.15, 0.1, 4000); },
    cleanDash() { [784, 988, 1175].forEach((f, i) => tone(f, 0.08, 'square', 0.12, null, i * 0.05)); },
    alarm() { [880, 660, 880, 660].forEach((f, i) => tone(f, 0.12, 'square', 0.1, null, i * 0.13)); },
    wind() { noise(1.6, 0.18, 600); noise(1.2, 0.12, 1400, 0.5); },
    angry() { tone(110, 0.4, 'sawtooth', 0.18, 80); tone(95, 0.35, 'sawtooth', 0.14, 70, 0.25); },
    slap() { noise(0.07, 0.45, 5000); tone(520, 0.08, 'square', 0.18, 260); },
    splat() { noise(0.1, 0.18, 1800); tone(260 + Math.random() * 80, 0.08, 'sine', 0.12, 120); },
    comboBreak() { tone(400, 0.25, 'sawtooth', 0.12, 120); },
    win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.25, 'triangle', 0.3, null, i * 0.1)); },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.3, 'triangle', 0.3, null, i * 0.15)); },
    click() { tone(660, 0.05, 'square', 0.15); },
  };
})(window.PD);
