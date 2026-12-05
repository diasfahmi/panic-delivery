// Kota Santara: the city layout as pure data (no Three.js), so it can be unit-tested and drives
// both rendering (cityBuilder.js) and gameplay (collision, surfaces, areas, addresses).
//
// Grid: N x N tiles of TILE metres. World X = east, world Z = south. Tile (c, r) spans
// x in [c*TILE, (c+1)*TILE), z in [r*TILE, (r+1)*TILE).
//
//            c0          c31-32 (Jl. Pahlawan)          c63
//   r0   +------------------+-+------------------------+
//        |  PASAR (market)  | |  PUSAT KOTA (downtown) |
//        |                  | |                        |
//   r31  +==================+ +========================+  Jl. Santara Raya
//        |  KAMPUNG (alleys)| | HUB  |  PERUMAHAN      |
//        |                  | |      |  (residential)  |
//   r63  +------------------+-+------------------------+   (ring road Jl. Lingkar all around)
import { rng } from '../core/math.js';

export const TILE = 4;
export const N = 64;
export const SIZE = TILE * N;

export const G = { LOT: 0, ROAD: 1, STREET: 2, ALLEY: 3, SIDEWALK: 4, PLAZA: 5, GRASS: 6, DIRT: 7 };
export const AREA = { ROAD: 0, MARKET: 1, DOWNTOWN: 2, KAMPUNG: 3, RESIDENTIAL: 4, HUB: 5 };
export const AREA_INFO = {
  [AREA.ROAD]: { key: 'road', name: 'Jalan Raya' },
  [AREA.MARKET]: { key: 'market', name: 'Pasar Santara' },
  [AREA.DOWNTOWN]: { key: 'downtown', name: 'Pusat Kota' },
  [AREA.KAMPUNG]: { key: 'kampung', name: 'Kampung Melati' },
  [AREA.RESIDENTIAL]: { key: 'residential', name: 'Perumahan Griya Asri' },
  [AREA.HUB]: { key: 'hub', name: 'Hub Kurir Santara' },
};

// Surfaces a vehicle drives on (everything not covered by a collider is drivable).
export const SURFACE = {
  [G.LOT]: { grip: 1, speed: 0.75 },
  [G.ROAD]: { grip: 1, speed: 1 },
  [G.STREET]: { grip: 1, speed: 1 },
  [G.ALLEY]: { grip: 0.95, speed: 1 },
  [G.SIDEWALK]: { grip: 0.95, speed: 0.95 },
  [G.PLAZA]: { grip: 1, speed: 1 },
  [G.GRASS]: { grip: 0.7, speed: 0.6 },
  [G.DIRT]: { grip: 0.8, speed: 0.8 },
};

const FENCE_COLORS = [
  { name: 'hijau', hex: 0x3fa34d }, { name: 'biru', hex: 0x3a7bd5 }, { name: 'putih', hex: 0xf2efe6 },
  { name: 'hitam', hex: 0x2d2d33 }, { name: 'kuning', hex: 0xf2c230 }, { name: 'merah', hex: 0xc8423b },
];
const RUKO_SIGNS = ['TOKO MAKMUR', 'SUMBER REJEKI', 'KONTER PULSA', 'APOTEK SEHAT', 'BENGKEL JAYA MOTOR', 'TOKO EMAS', 'LAUNDRY KILAT',
  'FOTOKOPI 24 JAM', 'TOKO KUE BU RINI', 'WARUNG KOPI', 'MIE AYAM PAK JO', 'SEMBAKO MURAH', 'ES TEH JUMBO', 'BAKSO MANTAP', 'SALON CANTIK',
  'TOKO BANGUNAN', 'NASI PADANG', 'BATIK SANTARA', 'TOKO HP', 'MARTABAK 88'];
const GANG_NAMES = ['GANG MAWAR', 'GANG MELATI', 'GANG KENANGA', 'GANG DAHLIA', 'GANG KAMBOJA'];
const WARUNG_NAMES = ['WARUNG BU TINI', 'WARUNG MBAK SRI', 'WARUNG PAK DIN', 'WARKOP BERKAH', 'WARUNG NASI UDUK'];
const WALL_COLORS = [0xf4e1c1, 0xe8f0d8, 0xf6d6d6, 0xd9e8f5, 0xfff1b8, 0xe6dcf5, 0xd5f0e6, 0xf7e3cf];
const ROOF_COLORS = [0xc0603a, 0xb5532f, 0xd27843, 0x8f4a2f, 0x4f7a8c, 0x5b8a4a];
const TOWER_COLORS = [0x8fb8de, 0xd8d2c4, 0xeeeeee, 0x7fc4b8, 0xc9b79c, 0x9aa7c7, 0xe7c49a];
const TARP_COLORS = [0x2f80ed, 0xeb5757, 0xf2c94c, 0x27ae60, 0xf2994a, 0x9b51e0];

export function buildCity(seed = 7) {
  const R = rng(seed);
  const ground = new Uint8Array(N * N).fill(G.LOT);
  const area = new Uint8Array(N * N).fill(AREA.ROAD);
  const plan = {
    seed, N, TILE, SIZE, ground, area,
    buildings: [], props: [], colliders: [], bumps: [], potholes: [], lots: [], gapuras: [], cables: [],
    spawn: null,
  };

  const idx = (c, r) => r * N + c;
  const inMap = (c, r) => c >= 0 && r >= 0 && c < N && r < N;
  const setG = (c0, r0, c1, r1, g) => { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (inMap(c, r)) ground[idx(c, r)] = g; };
  const setA = (c0, r0, c1, r1, a) => { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (inMap(c, r)) area[idx(c, r)] = a; };
  const getG = (c, r) => (inMap(c, r) ? ground[idx(c, r)] : -1);
  const box = (c0, r0, c1, r1) => ({ minX: c0 * TILE, maxX: (c1 + 1) * TILE, minZ: r0 * TILE, maxZ: (r1 + 1) * TILE });
  const collider = (b, h, tag) => plan.colliders.push({ minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, h, tag });
  const building = (b) => {
    b.x = (b.minX + b.maxX) / 2; b.z = (b.minZ + b.maxZ) / 2; b.w = b.maxX - b.minX; b.d = b.maxZ - b.minZ;
    // Roof height (renderer uses the same value) so camera checks include roofs, not just walls.
    const ROOF = { house: 1.1 + Math.min(b.w, b.d) * 0.12, house2: 1.1 + Math.min(b.w, b.d) * 0.12, warung: 1.0, hub: 3, musholla: 3.4, tower: b.sign ? 2.2 : 2.2, ruko: 0.6, mall: 0.5, stalls: 0.2 };
    b.roofH = ROOF[b.kind] ?? 0.5;
    plan.buildings.push(b);
    collider(b, b.h + b.roofH, b.kind);
    return b;
  };
  // Small round-ish props get a square collider.
  const prop = (p, r = 0, h = 2) => { plan.props.push(p); if (r > 0) collider({ minX: p.x - r, maxX: p.x + r, minZ: p.z - r, maxZ: p.z + r }, h, p.kind); return p; };
  const cx = (c) => (c + 0.5) * TILE;
  // Unit vector of a facing letter (front of a building points this way).
  const FACE = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };

  // ------------------------------------------------------------------ base network
  setA(0, 0, 30, 30, AREA.MARKET); setA(33, 0, 63, 30, AREA.DOWNTOWN);
  setA(0, 33, 30, 63, AREA.KAMPUNG); setA(33, 33, 63, 63, AREA.RESIDENTIAL);
  setA(34, 34, 45, 44, AREA.HUB);
  setA(30, 0, 33, 63, AREA.ROAD); setA(0, 30, 63, 33, AREA.ROAD);

  // Map edge: a wall of trees all around (solid).
  setG(0, 0, 63, 0, G.GRASS); setG(0, 63, 63, 63, G.GRASS); setG(0, 0, 0, 63, G.GRASS); setG(63, 0, 63, 63, G.GRASS);
  collider(box(0, 0, 63, 0), 6, 'edge'); collider(box(0, 63, 63, 63), 6, 'edge');
  collider(box(0, 1, 0, 62), 6, 'edge'); collider(box(63, 1, 63, 62), 6, 'edge');
  for (let i = 1; i < 63; i += 2) {
    plan.props.push({ kind: 'tree', x: cx(i), z: cx(0), s: R.range(0.9, 1.3) }, { kind: 'tree', x: cx(i), z: cx(63), s: R.range(0.9, 1.3) });
    plan.props.push({ kind: 'tree', x: cx(0), z: cx(i), s: R.range(0.9, 1.3) }, { kind: 'tree', x: cx(63), z: cx(i), s: R.range(0.9, 1.3) });
  }

  // Sidewalks along the two avenues, then the ring road, then the avenues and the big crossroads.
  setG(1, 30, 62, 30, G.SIDEWALK); setG(1, 33, 62, 33, G.SIDEWALK);
  setG(30, 1, 30, 62, G.SIDEWALK); setG(33, 1, 33, 62, G.SIDEWALK);
  setG(1, 1, 62, 2, G.STREET); setG(1, 61, 62, 62, G.STREET); setG(1, 1, 2, 62, G.STREET); setG(61, 1, 62, 62, G.STREET);
  setG(1, 31, 62, 32, G.ROAD); setG(31, 1, 32, 62, G.ROAD);
  setG(30, 30, 33, 33, G.ROAD);
  plan.streets = [
    { name: 'Jl. Santara Raya', ...box(1, 31, 62, 32) }, { name: 'Jl. Pahlawan', ...box(31, 1, 32, 62) },
    { name: 'Jl. Lingkar', ...box(1, 1, 62, 2) }, { name: 'Jl. Lingkar', ...box(1, 61, 62, 62) },
    { name: 'Jl. Lingkar', ...box(1, 1, 2, 62) }, { name: 'Jl. Lingkar', ...box(61, 1, 62, 62) },
  ];

  // Speed bump across a 2-tile street. axis 'x' = street runs along x (bump spans z).
  const bump = (c, r, axis) => {
    const t = 0.35;
    if (axis === 'x') plan.bumps.push({ minX: cx(c) - t, maxX: cx(c) + t, minZ: r * TILE, maxZ: (r + 2) * TILE, axis });
    else plan.bumps.push({ minX: c * TILE, maxX: (c + 2) * TILE, minZ: cx(r) - t, maxZ: cx(r) + t, axis });
  };
  // Power pole + cable chain.
  const poleChain = (pts) => {
    for (const p of pts) prop({ kind: 'pole', x: p[0], z: p[1] }, 0.25, 8);
    for (let i = 1; i < pts.length; i++) plan.cables.push([pts[i - 1], pts[i]]);
  };

  // ------------------------------------------------------------------ PASAR SANTARA (market, NW)
  setG(7, 7, 25, 8, G.STREET); setG(7, 24, 25, 25, G.STREET); setG(7, 7, 8, 25, G.STREET); setG(24, 7, 25, 25, G.STREET);
  setG(15, 3, 16, 6, G.STREET); setG(15, 26, 16, 30, G.STREET); setG(3, 15, 6, 16, G.STREET); setG(26, 15, 30, 16, G.STREET);
  setG(9, 9, 23, 23, G.PLAZA);
  bump(20, 7, 'x'); bump(12, 24, 'x');
  // Stall rows (lapak) with tarps; aisles between them are drivable (yes, people ride through the market).
  for (const [r0] of [[10], [13], [18], [21]]) {
    for (const c0 of [10, 18]) {
      const stalls = [];
      for (let i = 0; i < 5; i++) stalls.push({ tarp: R.pick(TARP_COLORS), goods: R.pick([0xe63946, 0xf4a261, 0x2a9d8f, 0xe9c46a, 0x90be6d, 0xf28482]) });
      building({ kind: 'stalls', ...box(c0, r0, c0 + 4, r0 + 1), h: 2.6, stalls });
    }
  }
  building({ kind: 'tower', ...box(16, 16, 16, 16), h: 10, color: 0xf4e1c1, roofColor: 0x2a9d8f, sign: { text: 'PASAR SANTARA', face: 'S' } });
  // Informal parking (parkir liar) along the central aisle, and a couple of carts.
  for (let i = 0; i < 6; i++) prop({ kind: 'parkedBike', x: 15 * TILE + 1.1, z: 10 * TILE + 0.6 + i * 1.25 + (i > 2 ? 8 : 0), rot: Math.PI / 2, color: R.pick(TARP_COLORS) }, 0.6, 1.2);
  prop({ kind: 'gerobak', x: cx(9), z: cx(16), rot: Math.PI / 2, label: 'BAKSO' }, 0.9, 2);
  prop({ kind: 'gerobak', x: cx(23), z: cx(12), rot: -Math.PI / 2, label: 'ES CENDOL' }, 0.9, 2);
  // Ruko (shophouses) around the market: 2-tile frontage, facing the market ring street.
  const ruko = (c0, r0, c1, r1, face) => {
    building({ kind: 'ruko', ...box(c0, r0, c1, r1), h: R.pick([7, 8, 8, 10]), color: R.pick(WALL_COLORS), roofColor: R.pick(ROOF_COLORS),
      door: R.pick([0x7f8c8d, 0x5d6d7e, 0x95a5a6, 0x34495e]), sign: { text: R.pick(RUKO_SIGNS), face } });
  };
  const rukoRow = (from, to, fixed0, fixed1, horizontal, faceFn) => {
    let a = from;
    while (a <= to) {
      const w = to - a + 1 === 3 ? 3 : 2;
      const b = Math.min(to, a + w - 1);
      if (horizontal) ruko(a, fixed0, b, fixed1, faceFn(a)); else ruko(fixed0, a, fixed1, b, faceFn(a));
      a = b + 1;
    }
  };
  rukoRow(3, 14, 3, 6, true, (a) => (a < 7 ? 'N' : 'S')); rukoRow(17, 29, 3, 6, true, (a) => (a > 24 ? 'N' : 'S'));
  rukoRow(3, 14, 26, 29, true, (a) => (a < 7 ? 'S' : 'N')); rukoRow(17, 29, 26, 29, true, (a) => (a > 24 ? 'S' : 'N'));
  rukoRow(7, 14, 3, 6, false, () => 'E'); rukoRow(17, 25, 3, 6, false, () => 'E');
  rukoRow(7, 14, 26, 29, false, () => 'W'); rukoRow(17, 25, 26, 29, false, () => 'W');

  // ------------------------------------------------------------------ PUSAT KOTA (downtown, NE)
  setG(46, 3, 47, 30, G.STREET); setG(33, 16, 60, 17, G.STREET);
  const blocks = [[34, 3, 45, 15], [48, 3, 60, 15], [34, 18, 45, 29], [48, 18, 60, 29]];
  for (const [c0, r0, c1, r1] of blocks) {
    setG(c0, r0, c1, r1, G.SIDEWALK);
    if (c0 === 48 && r0 === 18) {
      building({ kind: 'mall', ...box(49, 19, 59, 25), h: 15, color: 0xf7f3ea, roofColor: 0xd9d4c7, sign: { text: 'SANTARA PLAZA', face: 'S' } });
      setG(49, 26, 59, 28, G.PLAZA);
      prop({ kind: 'fountain', x: cx(54), z: cx(27) }, 2.2, 1.5);
      for (let i = 0; i < 7; i++) prop({ kind: 'parkedBike', x: 50 * TILE + 1 + i * 1.3, z: 28 * TILE + 2.2, rot: 0, color: R.pick(TARP_COLORS) }, 0.55, 1.2);
      continue;
    }
    // Split the block interior into tower lots (binary partition).
    const lots = [];
    const split = (a0, b0, a1, b1) => {
      const w = a1 - a0 + 1, d = b1 - b0 + 1;
      if (w > 6 || (w > 5 && d <= 6 && R.chance(0.5) && w >= d)) { const m = R.int(a0 + 2, a1 - 2); split(a0, b0, m, b1); split(m + 1, b0, a1, b1); return; }
      if (d > 6 || (d > 5 && R.chance(0.4))) { const m = R.int(b0 + 2, b1 - 2); split(a0, b0, a1, m); split(a0, m + 1, a1, b1); return; }
      lots.push([a0, b0, a1, b1]);
    };
    split(c0 + 1, r0 + 1, c1 - 1, r1 - 1);
    for (const [a0, b0, a1, b1] of lots) {
      const area2 = (a1 - a0 + 1) * (b1 - b0 + 1);
      building({ kind: 'tower', ...box(a0, b0, a1, b1), h: Math.round(R.range(10, 18) + area2 * R.range(0.4, 1.1)), color: R.pick(TOWER_COLORS),
        roofColor: 0x9aa0a6, billboard: R.chance(0.3) ? R.pick(['KOPI SENJA', 'PINJOL? JANGAN!', 'SANTARA FM', 'MIE INSTAN', 'CAT TEMBOK']) : null });
    }
    // Street trees and lamps on the block's outer sidewalk ring.
    for (let c = c0; c <= c1; c += 3) for (const r of [r0, r1]) prop({ kind: R.chance(0.7) ? 'tree' : 'lamp', x: cx(c), z: cx(r) + (r === r0 ? -1.2 : 1.2), s: R.range(0.8, 1.1) }, 0.35, 5);
  }
  prop({ kind: 'gerobak', x: cx(44), z: cx(29) + 1, rot: 0, label: 'NASI GORENG' }, 0.9, 2);
  prop({ kind: 'gerobak', x: cx(50), z: cx(15) + 1, rot: 0, label: 'KOPI KELILING' }, 0.9, 2);

  // ------------------------------------------------------------------ KAMPUNG MELATI (alleys, SW)
  setG(3, 46, 30, 47, G.STREET);
  bump(10, 46, 'x'); bump(21, 46, 'x');
  const alleyCols = [7, 12, 17, 22, 27];
  const alleyAt = new Set();
  const markAlley = (c, r) => { if (c >= 3 && c <= 29 && r >= 34 && r <= 60 && getG(c, r) !== G.STREET) { ground[idx(c, r)] = G.ALLEY; alleyAt.add(idx(c, r)); } };
  const gapura = (x, z, name) => {
    plan.gapuras.push({ x, z, name });
    for (const s of [-1, 1]) collider({ minX: x + s * 1.75 - 0.18, maxX: x + s * 1.75 + 0.18, minZ: z - 0.18, maxZ: z + 0.18 }, 4.2, 'gapura');
  };
  alleyCols.forEach((c0, i) => {
    let c = c0;
    for (let r = 34; r <= 60; r++) {
      markAlley(c, r);
      if (r === 45) gapura(cx(c), 46 * TILE - 0.25, GANG_NAMES[i]);
      if (r !== 45 && r !== 47 && r > 35 && r < 59 && R.chance(0.13)) { // a kink: shift one column, keep the corner connected
        const nc = c + (R.chance(0.5) ? 1 : -1);
        if (Math.abs(nc - c0) <= 1 && nc >= 4 && nc <= 28) { markAlley(nc, r); c = nc; }
      }
    }
    if (getG(c0, 33) === G.SIDEWALK) ground[idx(c0, 33)] = G.ALLEY; // curb cut onto the avenue
    gapura(cx(c0), 34 * TILE + 0.25, GANG_NAMES[i]);
  });
  for (const r of [38, 42, 51, 55]) {
    for (let k = 0; k <= alleyCols.length; k++) {
      const a = k === 0 ? 3 : alleyCols[k - 1], b = k === alleyCols.length ? 29 : alleyCols[k];
      if (k === 0 || R.chance(0.6)) for (let c = a; c <= b; c++) markAlley(c, r);
    }
  }
  // Musholla on a free 2x2 lot near the middle.
  const free2 = (c, r) => [[0, 0], [1, 0], [0, 1], [1, 1]].every(([dc, dr]) => getG(c + dc, r + dr) === G.LOT);
  let mus = null;
  for (let rr = 39; rr <= 44 && !mus; rr++) for (let cc = 13; cc <= 20 && !mus; cc++) if (free2(cc, rr)) mus = [cc, rr];
  const used = new Uint8Array(N * N);
  if (mus) {
    building({ kind: 'musholla', ...box(mus[0], mus[1], mus[0] + 1, mus[1] + 1), h: 5, color: 0xf3f0e2, roofColor: 0x2e9e6a });
    for (const [dc, dr] of [[0, 0], [1, 0], [0, 1], [1, 1]]) used[idx(mus[0] + dc, mus[1] + dr)] = 1;
  }
  // Fill the rest with small dense houses; houses next to the main street may become warungs.
  let warungs = 0;
  for (let r = 34; r <= 60; r++) {
    for (let c = 3; c <= 29; c++) {
      if (getG(c, r) !== G.LOT || used[idx(c, r)]) continue;
      let w = R.chance(0.45) ? 2 : 1, d = R.chance(0.35) ? 2 : 1;
      const ok = (cc, rr) => getG(cc, rr) === G.LOT && !used[idx(cc, rr)];
      if (w === 2 && !(ok(c + 1, r))) w = 1;
      if (d === 2 && !(ok(c, r + 1) && (w === 1 || ok(c + 1, r + 1)))) d = 1;
      for (let dr = 0; dr < d; dr++) for (let dc = 0; dc < w; dc++) used[idx(c + dc, r + dr)] = 1;
      // Face the neighbouring passage (street/alley) if any.
      const near = (cc, rr) => [G.STREET, G.ALLEY, G.SIDEWALK, G.ROAD].includes(getG(cc, rr));
      let face = 'S';
      if (near(c, r + d)) face = 'S'; else if (near(c, r - 1)) face = 'N'; else if (near(c - 1, r)) face = 'W'; else if (near(c + w, r)) face = 'E';
      const onMain = (r + d === 46 || r - 1 === 47);
      if (onMain && warungs < 5 && R.chance(0.5)) {
        building({ kind: 'warung', ...box(c, r, c + w - 1, r + d - 1), h: 3.6, color: R.pick(WALL_COLORS), roofColor: R.pick(ROOF_COLORS), face,
          awning: R.pick(TARP_COLORS), sign: { text: WARUNG_NAMES[warungs], face } });
        warungs++;
      } else {
        building({ kind: 'house', ...box(c, r, c + w - 1, r + d - 1), h: R.range(3.2, 5.8), color: R.pick(WALL_COLORS), roofColor: R.pick(ROOF_COLORS), face });
      }
    }
  }
  // Bunting (umbul-umbul / triangle flags) strung across some alleys.
  for (const c of alleyCols) for (const r of [37, 41, 50, 57]) if (getG(c, r) === G.ALLEY && R.chance(0.7)) plan.props.push({ kind: 'bunting', x: cx(c), z: cx(r), rot: 0 });
  poleChain([3, 8, 13, 18, 23, 28].map((c) => [cx(c), 46 * TILE - 0.4]));

  // ------------------------------------------------------------------ HUB KURIR SANTARA (SE corner)
  setG(34, 34, 45, 44, G.PLAZA);
  building({ kind: 'hub', ...box(36, 35, 43, 38), h: 8, color: 0xf0f0f0, roofColor: 0x6c4ab6, sign: { text: 'HUB KURIR SANTARA', face: 'S' } });
  // Fence with gates (north + east), open to the avenue on the west.
  const fence = (b, tag = 'fence') => { collider(b, 1.4, tag); plan.props.push({ kind: 'fenceRun', ...b, color: 0x6c4ab6 }); };
  fence({ minX: 34 * TILE, maxX: 38 * TILE, minZ: 34 * TILE, maxZ: 34 * TILE + 0.3 });
  fence({ minX: 42 * TILE, maxX: 46 * TILE, minZ: 34 * TILE, maxZ: 34 * TILE + 0.3 });
  fence({ minX: 46 * TILE - 0.3, maxX: 46 * TILE, minZ: 34 * TILE, maxZ: 39 * TILE });
  fence({ minX: 46 * TILE - 0.3, maxX: 46 * TILE, minZ: 43 * TILE, maxZ: 45 * TILE });
  for (let i = 0; i < 8; i++) prop({ kind: 'parkedBike', x: 37 * TILE + i * 1.6, z: 44 * TILE + 1.4, rot: 0, color: 0xff8c42, courier: true }, 0.55, 1.2);
  for (let i = 0; i < 5; i++) prop({ kind: 'crates', x: 37 * TILE + 2 + i * 6, z: 39 * TILE + 1.2, n: R.int(2, 5) }, 0.9, 1.6);
  prop({ kind: 'board', x: 34 * TILE + 2.2, z: 40 * TILE, rot: Math.PI / 2, label: 'PAPAN ORDER' }, 0.6, 2.4);
  // Parcel counter (loket) against the warehouse front: accepted packages are picked up here.
  const counter = { minX: 36 * TILE + 0.5, maxX: 37 * TILE + 0.5, minZ: 39 * TILE, maxZ: 39 * TILE + 1.1 };
  collider(counter, 1.1, 'counter');
  plan.props.push({ kind: 'counter', ...counter, label: 'LOKET PAKET' });
  plan.pickup = { x: (counter.minX + counter.maxX) / 2, z: counter.maxZ + 2.4 };
  plan.board = { x: 34 * TILE + 2.2, z: 40 * TILE };
  plan.spawn = { x: 41 * TILE, z: 41.6 * TILE, heading: -Math.PI / 2 };

  // ------------------------------------------------------------------ PERUMAHAN GRIYA ASRI (SE)
  setG(46, 33, 47, 60, G.STREET); setG(48, 37, 60, 38, G.STREET); setG(33, 45, 60, 46, G.STREET); setG(33, 53, 60, 54, G.STREET);
  plan.streets.push({ name: 'Jl. Flamboyan', ...box(46, 33, 47, 60) }, { name: 'Jl. Anggrek', ...box(48, 37, 60, 38) },
    { name: 'Jl. Kenanga', ...box(33, 45, 60, 46) }, { name: 'Jl. Cempaka', ...box(33, 53, 60, 54) }, { name: 'Jl. Kampung Melati', ...box(3, 46, 30, 47) });
  bump(40, 45, 'x'); bump(55, 45, 'x'); bump(38, 53, 'x'); bump(52, 53, 'x'); bump(54, 37, 'x');
  bump(46, 50, 'z'); bump(46, 57, 'z');
  for (let r = 34; r <= 60; r++) if (getG(60, r) === G.LOT) setG(60, r, 60, r, G.GRASS);
  for (let r = 35; r <= 59; r += 3) if (getG(60, r) === G.GRASS) prop({ kind: 'tree', x: cx(60), z: cx(r), s: R.range(0.9, 1.3) }, 0.35, 5);
  const bands = [ // [rowStart, facing, streetName]  (3 rows: yard on the street side)
    [34, 'S', 'Jl. Anggrek'], [39, 'N', 'Jl. Anggrek'], [42, 'S', 'Jl. Kenanga'], [47, 'N', 'Jl. Kenanga'],
    [50, 'S', 'Jl. Cempaka'], [55, 'N', 'Jl. Cempaka'], [58, 'S', 'Jl. Lingkar'],
  ];
  const numbers = {};
  let warungMadura = false;
  for (const [r0, face, street] of bands) {
    const cols = r0 < 45 ? [48] : [34, 48];
    for (const cStart of cols) {
      const cEnd = cStart === 34 ? 45 : 59;
      for (let c = cStart; c + 1 <= cEnd; c += 2) {
        const yardRow = face === 'S' ? r0 + 2 : r0;
        const houseR0 = face === 'S' ? r0 : r0 + 1;
        setG(c, yardRow, c + 1, yardRow, G.GRASS);
        const fc = R.pick(FENCE_COLORS);
        numbers[street] = (numbers[street] || 0) + 1;
        const num = numbers[street];
        const isWarung = !warungMadura && street === 'Jl. Kenanga' && c === 48 && face === 'N';
        if (isWarung) warungMadura = true;
        const h = isWarung ? 3.8 : R.pick([4.2, 4.5, 7, 7.5]);
        building({ kind: isWarung ? 'warung' : 'house2', ...box(c, houseR0, c + 1, houseR0 + 1), h, color: R.pick(WALL_COLORS), roofColor: R.pick(ROOF_COLORS),
          face, awning: isWarung ? 0x2e7d32 : null, sign: isWarung ? { text: 'WARUNG MADURA 24 JAM', face } : null, number: num });
        // Yard + fence: the fence runs along the street edge of the yard.
        const yard = box(c, yardRow, c + 1, yardRow);
        collider(yard, 1.3, 'yard');
        const fz = face === 'S' ? yard.maxZ : yard.minZ;
        plan.props.push({ kind: 'fence', minX: yard.minX + 0.1, maxX: yard.maxX - 0.1, z: fz, color: fc.hex, face });
        const [fx, fzDir] = FACE[face];
        plan.lots.push({
          id: `${street}#${num}`, street, number: num, area: 'residential', fence: fc.name, face,
          gate: { x: (yard.minX + yard.maxX) / 2 + fx * 0, z: fz + fzDir * 2.2 }, // standing point in the street, in front of the gate
          house: { x: (yard.minX + yard.maxX) / 2, z: face === 'S' ? yard.minZ - 4 : yard.maxZ + 4 },
        });
        if (c % 4 === 0) plan.props.push({ kind: 'pole', x: yard.minX + 0.3, z: fz + (face === 'S' ? -0.4 : 0.4) });
      }
    }
  }

  // ------------------------------------------------------------------ avenue dressing
  for (let i = 3; i <= 60; i += 4) {
    if (i >= 29 && i <= 34) continue;
    const okTree = (c, r) => getG(c, r) === G.SIDEWALK;
    if (okTree(i, 30)) prop({ kind: 'tree', x: cx(i), z: cx(30) - 1.0, s: R.range(0.9, 1.2) }, 0.35, 5);
    if (okTree(i + 2, 33)) prop({ kind: 'tree', x: cx(i + 2), z: cx(33) + 1.0, s: R.range(0.9, 1.2) }, 0.35, 5);
    if (okTree(30, i)) prop({ kind: 'tree', x: cx(30) - 1.0, z: cx(i), s: R.range(0.9, 1.2) }, 0.35, 5);
    if (okTree(33, i + 2)) prop({ kind: 'tree', x: cx(33) + 1.0, z: cx(i + 2), s: R.range(0.9, 1.2) }, 0.35, 5);
  }
  poleChain([5, 9, 13, 20, 24, 28].map((r) => [cx(33) + 1.5, cx(r)]));
  poleChain([36, 40, 44, 48, 52, 56, 60].map((c) => [cx(c), cx(30) - 1.5]));
  prop({ kind: 'gerobak', x: cx(28), z: cx(33) + 0.8, rot: 0, label: 'SATE AYAM' }, 0.9, 2);
  prop({ kind: 'gerobak', x: cx(30) - 0.6, z: cx(40), rot: Math.PI / 2, label: 'GORENGAN' }, 0.9, 2);
  prop({ kind: 'gerobak', x: cx(36), z: cx(33) + 0.8, rot: 0, label: 'ES DOGER' }, 0.9, 2);

  // Potholes on asphalt, away from bumps, crossings and the hub.
  let tries = 0;
  while (plan.potholes.length < 16 && tries++ < 2000) {
    const c = R.int(1, 62), r = R.int(1, 62), g = getG(c, r);
    if (g !== G.ROAD && g !== G.STREET) continue;
    const x = c * TILE + R.range(0.8, 3.2), z = r * TILE + R.range(0.8, 3.2);
    if (Math.hypot(x - plan.spawn.x, z - plan.spawn.z) < 30) continue;
    if (plan.bumps.some((b) => x > b.minX - 3 && x < b.maxX + 3 && z > b.minZ - 3 && z < b.maxZ + 3)) continue;
    if (plan.potholes.some((p) => Math.hypot(p.x - x, p.z - z) < 10)) continue;
    plan.potholes.push({ x, z, r: R.range(0.55, 0.95) });
  }

  // ------------------------------------------------------------------ queries
  plan.groundAt = (x, z) => getG(Math.floor(x / TILE), Math.floor(z / TILE));
  plan.areaAt = (x, z) => { const c = Math.floor(x / TILE), r = Math.floor(z / TILE); return inMap(c, r) ? area[idx(c, r)] : AREA.ROAD; };
  plan.streetAt = (x, z) => (plan.streets.find((s) => x >= s.minX && x < s.maxX && z >= s.minZ && z < s.maxZ) || {}).name || null;
  return plan;
}
