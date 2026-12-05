// The six package types and what makes each one play differently. Pure data + helpers (no DOM).
//   slots      how much of the 3-slot cargo space it takes
//   pay        pay multiplier on the distance-based fee
//   time       multiplier on the time limit (special = tight deadline)
//   damage     multiplier on crash damage; chip = damage per speed bump / pothole / hard landing
//   handling   multipliers on BIKE_TUNE while it is on the bike (radius = wider bike)
export const PACKAGE_TYPES = {
  regular: {
    key: 'regular', name: 'Paket Biasa', short: 'BIASA', color: '#d39a5b', hex: 0xd39a5b, slots: 1, pay: 1, time: 1, damage: 1, chip: 0,
    handling: {}, desc: 'Kardus biasa. Aman, asal jangan nabrak.',
  },
  fragile: {
    key: 'fragile', name: 'Pecah Belah', short: 'PECAH', color: '#ff4d6d', hex: 0xff4d6d, slots: 1, pay: 1.35, time: 1.1, damage: 2.1, chip: 1,
    handling: {}, pristineBonus: 0.25, desc: 'Isinya kaca! Polisi tidur dan lubang bikin retak. Bonus kalau mulus.',
  },
  heavy: {
    key: 'heavy', name: 'Paket Berat', short: 'BERAT', color: '#6b7280', hex: 0x6b7280, slots: 2, pay: 1.45, time: 1.2, damage: 0.4, chip: 0,
    handling: { maxSpeed: 0.8, boostMax: 0.86, accel: 0.65, maxYaw: 0.8 }, desc: 'Karung beras 25 kg. Motor jadi lambat dan berat belok.',
  },
  oversized: {
    key: 'oversized', name: 'Paket Jumbo', short: 'JUMBO', color: '#8e6cdf', hex: 0x8e6cdf, slots: 3, pay: 1.6, time: 1.2, damage: 0.8, chip: 0,
    handling: { maxYaw: 0.72, grip: 0.75, radius: 1.5, accel: 0.85 }, desc: 'Kardus kulkas mini. Motor jadi lebar, susah lewat gang.',
  },
  cod: {
    key: 'cod', name: 'COD', short: 'COD', color: '#06a77d', hex: 0x06a77d, slots: 1, pay: 1.1, time: 1, damage: 1, chip: 0,
    handling: {}, desc: 'Bayar di tempat. Tagih uangnya, jangan salah kasih kembalian!',
  },
  special: {
    key: 'special', name: 'Paket Spesial', short: 'SPESIAL', color: '#ffbe0b', hex: 0xffbe0b, slots: 1, pay: 2.3, time: 0.72, damage: 1.4, chip: 0.5,
    handling: {}, desc: 'Kue ulang tahun! Waktunya mepet, bayarannya gede. Jangan sampai penyok.',
  },
};
export const TYPE_KEYS = Object.keys(PACKAGE_TYPES);
export const CARGO_SLOTS = 3;

/** Damage numbers (percent of condition). */
export const DAMAGE_TUNE = {
  crashFrom: 2.5,     // impact (m/s) where crash damage starts
  crashPerMs: 3.4,    // % per m/s above that
  bump: 14,           // % per full-severity speed bump (times chip)
  pothole: 11,
  land: 9,            // % per hard landing (times chip)
};

/** BIKE_TUNE adjusted for the packages on board: the strongest effect of each kind wins. */
export function cargoTune(base, typeKeys) {
  const mul = {};
  for (const k of typeKeys) {
    const h = PACKAGE_TYPES[k].handling;
    for (const [p, m] of Object.entries(h)) {
      if (p === 'radius') mul[p] = Math.max(mul[p] ?? 1, m);
      else mul[p] = Math.min(mul[p] ?? 1, m);
    }
  }
  if (!Object.keys(mul).length) return base;
  const t = { ...base };
  for (const [p, m] of Object.entries(mul)) t[p] = base[p] * m;
  return t;
}

/** Damage (in %) a gameplay event does to one package of this type. 0 = none. */
export function damageFor(typeKey, e) {
  const P = PACKAGE_TYPES[typeKey], D = DAMAGE_TUNE;
  switch (e.type) {
    case 'crash': return Math.max(0, e.impact - D.crashFrom) * D.crashPerMs * P.damage;
    case 'bump': return P.chip * D.bump * e.severity;
    case 'pothole': return P.chip * D.pothole * e.severity;
    case 'land': return P.chip * D.land * Math.min(1, e.speed / 9);
    default: return 0;
  }
}
