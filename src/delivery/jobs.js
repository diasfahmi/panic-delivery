// Delivery jobs: the order board, accepted jobs, pickup at the hub counter, timers, package
// damage, the customer handoff and the payout. Pure simulation (no DOM, no Three.js), so it is
// unit-tested in Node. The game feeds it bike events and positions; it returns events to react to.
//
// Job lifecycle: offer -> accepted ('pickup': go to the hub counter) -> 'carrying' -> delivered.
import { rng, clamp } from '../core/math.js';
import { PACKAGE_TYPES, TYPE_KEYS, CARGO_SLOTS, damageFor } from './packages.js';
import { CUSTOMERS, PERSONALITY_KEYS, openDialogue, reply, situation } from './dialogue.js';

export const JOB_TUNE = {
  offers: 4,              // cards on the board
  basePay: 6000,          // Rupiah per job, plus per metre:
  payPerMetre: 45,
  timeBase: 12,           // seconds, plus distance / pace
  pace: 12,               // m/s of straight-line distance the timer allows for
  timeLowAt: 15,          // seconds left: warning
  fastBonus: 0.35,        // up to +35% pay when delivered with the full timer left
  latePerSecond: 1 / 70,  // -1.4% pay per second late...
  lateFloor: 0.4,         // ...down to 40%
  veryLate: -30,          // seconds: rating -2 instead of -1
  damagedAt: 60, wreckedAt: 25, // condition thresholds for rating -1 / -2
  standRadius: 4.2,       // how close to the address you must stop
  pickupRadius: 3.6,
  minDistance: 45,        // offers are never this close to the hub
  typeWeights: { regular: 30, fragile: 16, heavy: 12, oversized: 9, cod: 18, special: 8 },
};

const round500 = (v) => Math.round(v / 500) * 500;

export class JobSystem {
  /**
   * opts: { addresses, pickup: {x,z}, board: {x,z}, seed }
   */
  constructor({ addresses, pickup, board, seed = 1 }) {
    this.addresses = addresses;
    this.pickup = pickup;
    this.board = board;
    this.R = rng(seed);
    this.offers = [];
    this.active = [];
    this.tracked = 0;
    this.nextId = 1;
    this.session = { delivered: 0, refused: 0, earned: 0, ratingSum: 0 };
    this.fillBoard(true);
  }

  // ---------------------------------------------------------------- board
  usedSlots() { return this.active.reduce((s, j) => s + PACKAGE_TYPES[j.type].slots, 0); }
  freeSlots() { return CARGO_SLOTS - this.usedSlots(); }
  canAccept(offer) { return !!offer && PACKAGE_TYPES[offer.type].slots <= this.freeSlots(); }

  fillBoard(first = false) {
    while (this.offers.length < JOB_TUNE.offers) {
      // The very first board always has an easy regular job, so the first delivery teaches the loop.
      const forceType = first && this.offers.length === 0 ? 'regular' : null;
      this.offers.push(this.makeOffer(forceType, first && this.offers.length === 0));
    }
  }

  pickType() {
    const w = JOB_TUNE.typeWeights;
    let r = this.R() * TYPE_KEYS.reduce((s, k) => s + w[k], 0);
    for (const k of TYPE_KEYS) { r -= w[k]; if (r <= 0) return k; }
    return 'regular';
  }

  makeOffer(forceType = null, near = false) {
    const R = this.R, type = forceType || this.pickType(), P = PACKAGE_TYPES[type];
    const taken = new Set([...this.offers, ...this.active].map((j) => j.address.id));
    const areas = [...new Set(this.addresses.map((a) => a.area))];
    let address = null;
    for (let tries = 0; tries < 60 && !address; tries++) {
      const area = R.pick(areas);
      const pool = this.addresses.filter((a) => a.area === area && !taken.has(a.id));
      const a = R.pick(pool);
      if (!a) continue;
      const d = Math.hypot(a.stand.x - this.pickup.x, a.stand.z - this.pickup.z);
      if (d < JOB_TUNE.minDistance || (near && d > 110)) continue;
      address = a;
    }
    if (!address) address = this.addresses.find((a) => !taken.has(a.id));
    const dist = Math.abs(address.stand.x - this.pickup.x) + Math.abs(address.stand.z - this.pickup.z);
    const timeLimit = Math.round((JOB_TUNE.timeBase + dist / JOB_TUNE.pace) * P.time);
    const pay = round500((JOB_TUNE.basePay + dist * JOB_TUNE.payPerMetre) * P.pay);
    const customer = R.pick(CUSTOMERS), personality = R.pick(PERSONALITY_KEYS);
    let cod = null;
    if (type === 'cod') {
      const price = round500(R.range(23000, 245000));
      const notes = [50000, 100000, 150000, 200000, 250000, 300000];
      const paid = notes.find((n) => n > price) || price;
      cod = { price, paid };
    }
    return { id: this.nextId++, type, address, dist: Math.round(dist), timeLimit, pay, customer, personality, cod };
  }

  /** Accept an offer by id. Returns the job, or null (unknown id / no room). */
  accept(id) {
    const i = this.offers.findIndex((o) => o.id === id);
    if (i < 0 || !this.canAccept(this.offers[i])) return null;
    const [o] = this.offers.splice(i, 1);
    const job = { ...o, state: 'pickup', condition: 100, remaining: o.timeLimit, warned: false, lateNoted: false };
    this.active.push(job);
    this.fillBoard();
    return job;
  }

  // ---------------------------------------------------------------- pickup / carry
  waitingPickup() { return this.active.filter((j) => j.state === 'pickup'); }
  carrying() { return this.active.filter((j) => j.state === 'carrying'); }
  cargoTypes() { return this.carrying().map((j) => j.type); }
  nearPickup(x, z) { return Math.hypot(x - this.pickup.x, z - this.pickup.z) < JOB_TUNE.pickupRadius; }
  nearBoard(x, z) { return Math.hypot(x - this.board.x, z - this.board.z) < 5; }

  /** Load every accepted package. Returns the jobs picked up. */
  pickUp() {
    const got = this.waitingPickup();
    for (const j of got) j.state = 'carrying';
    if (got.length) this.trackNext(0);
    return got;
  }

  /** A carrying job whose address the bike is standing at (closest first). */
  destinationAt(x, z) {
    let best = null, bd = JOB_TUNE.standRadius;
    for (const j of this.carrying()) {
      const d = Math.hypot(x - j.address.stand.x, z - j.address.stand.z);
      if (d < bd) { bd = d; best = j; }
    }
    return best;
  }

  /** Advance timers (only while driving). Returns events: timeLow / late. */
  update(dt) {
    const ev = [];
    for (const j of this.carrying()) {
      j.remaining -= dt;
      if (!j.warned && j.remaining <= JOB_TUNE.timeLowAt && j.remaining > 0) { j.warned = true; ev.push({ type: 'timeLow', job: j }); }
      if (!j.lateNoted && j.remaining <= 0) { j.lateNoted = true; ev.push({ type: 'late', job: j }); }
    }
    return ev;
  }

  /** Apply a bike event (crash, bump, pothole, land) to the cargo. Returns damage events. */
  hit(e) {
    const ev = [];
    for (const j of this.carrying()) {
      if (j.condition <= 0) continue;
      const d = damageFor(j.type, e);
      if (d < 0.5) continue;
      const before = j.condition;
      j.condition = Math.max(0, j.condition - d);
      ev.push({ type: j.condition <= 0 ? 'broken' : 'damage', job: j, amount: before - j.condition, cause: e.type });
    }
    return ev;
  }

  // ---------------------------------------------------------------- tracking (HUD target)
  trackNext(step = 1) {
    const c = this.carrying();
    if (!c.length) { this.tracked = 0; return null; }
    this.tracked = ((this.tracked + step) % c.length + c.length) % c.length;
    return c[this.tracked];
  }
  trackedJob() { const c = this.carrying(); return c.length ? c[Math.min(this.tracked, c.length - 1)] : null; }

  /** Where the player should go next: { kind: 'board' | 'pickup' | 'drop', x, z, job? }. */
  target() {
    if (this.waitingPickup().length) return { kind: 'pickup', x: this.pickup.x, z: this.pickup.z };
    const j = this.trackedJob();
    if (j) return { kind: 'drop', x: j.address.stand.x, z: j.address.stand.z, job: j };
    return { kind: 'board', x: this.board.x, z: this.board.z };
  }

  // ---------------------------------------------------------------- handoff
  /** Start the conversation at the door. Returns { line, choices, situation }. */
  talk(job) { job.dialogue = openDialogue(job, this.R); return job.dialogue; }

  /**
   * Finish a delivery with the chosen answer. Removes the job and returns the result:
   * { ok, rating (1-5), lines: [{label, amount}], total, reply, job }.
   */
  complete(job, choiceKey) {
    const P = PACKAGE_TYPES[job.type], T = JOB_TUNE;
    const r = reply(job, choiceKey, this.R);
    const lines = [];
    let total = 0, rating;
    if (r.refused) {
      rating = 1;
      lines.push({ label: 'Paket ditolak', amount: 0 });
    } else {
      lines.push({ label: 'Ongkir', amount: job.pay });
      total += job.pay;
      if (job.remaining > 0) {
        const b = round500(job.pay * T.fastBonus * (job.remaining / job.timeLimit));
        if (b > 0) { lines.push({ label: 'Bonus cepat', amount: b }); total += b; }
      } else {
        const m = Math.max(T.lateFloor, 1 + job.remaining * T.latePerSecond);
        const cut = -round500(job.pay * (1 - m));
        if (cut < 0) { lines.push({ label: 'Potongan telat', amount: cut }); total += cut; }
      }
      if (job.condition < 99.5) {
        const cut = -round500(job.pay * 0.6 * (1 - job.condition / 100));
        if (cut < 0) { lines.push({ label: `Paket rusak (${Math.round(job.condition)}%)`, amount: cut }); total += cut; }
      } else if (P.pristineBonus) {
        const b = round500(job.pay * P.pristineBonus);
        lines.push({ label: 'Bonus mulus', amount: b }); total += b;
      }
      if (r.cash) { lines.push({ label: 'Kembalian kelebihan', amount: r.cash }); total += r.cash; }
      rating = 5;
      if (job.remaining < 0) rating -= job.personality === 'santai' ? (job.remaining < T.veryLate ? 1 : 0) : (job.remaining < T.veryLate ? 2 : 1);
      if (job.condition < T.wreckedAt) rating -= 2; else if (job.condition < T.damagedAt) rating -= 1;
      rating = clamp(rating + r.rating, 1, 5);
      const tip = rating >= 5 ? round500(this.R.range(2000, 6000)) : rating === 4 ? round500(this.R.range(0, 2000)) : 0;
      if (tip > 0) { lines.push({ label: 'Tip dari customer', amount: tip }); total += tip; }
      if (job.cod) lines.push({ label: `Uang COD ${job.cod.price.toLocaleString('id-ID')} disetor`, amount: 0, note: true });
    }
    this.active.splice(this.active.indexOf(job), 1);
    this.trackNext(0);
    const S = this.session;
    if (r.refused) S.refused++; else S.delivered++;
    S.earned += total; S.ratingSum += rating;
    return { ok: !r.refused, rating, lines, total, reply: r.line, choice: choiceKey, job, situation: situation(job) };
  }
}
