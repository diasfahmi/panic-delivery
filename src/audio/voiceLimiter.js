// Decides whether a one-shot sound may start: stops the same effect from stacking up
// (e.g. 10 scrape sounds in one frame) and caps the total number of live voices. Pure logic.
export class VoiceLimiter {
  constructor({ maxPerSound = 3, minInterval = 0.05, maxTotal = 24 } = {}) {
    this.maxPerSound = maxPerSound;
    this.minInterval = minInterval;
    this.maxTotal = maxTotal;
    this.active = new Map(); // name -> array of end times
    this.last = new Map();   // name -> last start time
  }

  _prune(now) {
    let total = 0;
    for (const [k, ends] of this.active) {
      const live = ends.filter((e) => e > now);
      if (live.length) { this.active.set(k, live); total += live.length; } else this.active.delete(k);
    }
    return total;
  }

  /** Returns true (and records the voice) if `name` may play now for `duration` seconds. */
  allow(name, now, duration, { maxPerSound = this.maxPerSound, minInterval = this.minInterval } = {}) {
    const total = this._prune(now);
    if (total >= this.maxTotal) return false;
    const last = this.last.get(name);
    if (last !== undefined && now - last < minInterval) return false;
    const ends = this.active.get(name) || [];
    if (ends.length >= maxPerSound) return false;
    ends.push(now + duration);
    this.active.set(name, ends);
    this.last.set(name, now);
    return true;
  }

  count(now) { return this._prune(now); }
}
