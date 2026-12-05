// Delivery addresses across Kota Santara, derived from the city plan. Pure (no Three.js).
// Every address has a "stand" point: where the courier stops (in the street, in front of the door),
// plus a "door" point where the customer appears, and human-readable text for the HUD and dialogue.
import { AREA, AREA_INFO, G, TILE } from './cityPlan.js';

const FACE = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
const WALL_NAMES = {
  0xf4e1c1: 'krem', 0xe8f0d8: 'hijau muda', 0xf6d6d6: 'pink', 0xd9e8f5: 'biru muda',
  0xfff1b8: 'kuning', 0xe6dcf5: 'ungu muda', 0xd5f0e6: 'hijau mint', 0xf7e3cf: 'oranye muda',
};
const TOWER_NAMES = ['Graha Santara', 'Wisma Cempaka', 'Menara Pelangi', 'Gedung Sinar Jaya', 'Wisma Bahari', 'Graha Mandiri Kita',
  'Menara Teratai', 'Gedung Sejahtera', 'Wisma Nusantara', 'Graha Kencana', 'Menara Kopi Senja', 'Gedung Serba Ada', 'Wisma Merdeka', 'Graha Lestari'];
const TOWER_COLOR_NAMES = { 0x8fb8de: 'kaca biru', 0xd8d2c4: 'abu-abu', 0xeeeeee: 'putih', 0x7fc4b8: 'hijau tosca', 0xc9b79c: 'cokelat', 0x9aa7c7: 'biru keunguan', 0xe7c49a: 'krem' };
const GANG_COLS = [7, 12, 17, 22, 27];
const GANG_NAMES = ['Gang Mawar', 'Gang Melati', 'Gang Kenanga', 'Gang Dahlia', 'Gang Kamboja'];
const DRIVABLE = new Set([G.ROAD, G.STREET, G.ALLEY, G.SIDEWALK, G.PLAZA]);
const titleCase = (s) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * Build the address list. `collision` (a CollisionWorld) is used to keep stand points out of walls.
 * Returns [{ id, area, areaName, title, detail, stand: {x,z}, door: {x,z}, face }].
 */
export function buildAddresses(plan, collision) {
  const out = [];
  const free = (x, z) => !collision.overlaps(x, z, 1.0) && DRIVABLE.has(plan.groundAt(x, z));
  // Stand point in front of a building face (or the first face that works).
  const standFor = (b, faces, dist = 2.1) => {
    for (const f of faces) {
      const [fx, fz] = FACE[f];
      const x = b.x + fx * (b.w / 2), z = b.z + fz * (b.d / 2);
      const s = { x: x + fx * dist, z: z + fz * dist };
      if (free(s.x, s.z)) return { face: f, stand: s, door: { x: x + fx * 0.7, z: z + fz * 0.7 } };
    }
    return null;
  };
  const add = (a) => { a.areaName = AREA_INFO[a.area].name; out.push(a); };

  // Residential: the numbered lots with coloured fences.
  for (const l of plan.lots) {
    const fz = l.face === 'S' ? 1 : -1;
    add({ id: `res:${l.id}`, area: AREA.RESIDENTIAL, title: `${l.street} No. ${l.number}`, detail: `Rumah pagar ${l.fence}`,
      stand: { ...l.gate }, door: { x: l.gate.x, z: l.gate.z - fz * 2.6 }, face: l.face });
  }

  const byArea = (a) => plan.buildings.filter((b) => plan.areaAt(b.x, b.z) === a);
  // Kampung: houses and warungs facing an alley or the kampung street.
  const gangCount = {};
  for (const b of byArea(AREA.KAMPUNG)) {
    if (b.kind !== 'house' && b.kind !== 'warung') continue;
    const s = standFor(b, [b.face || 'S'], 2.0);
    if (!s) continue;
    const onMain = plan.streetAt(s.stand.x, s.stand.z) === 'Jl. Kampung Melati';
    let gang = 'Jl. Kampung Melati';
    if (!onMain) {
      const col = s.stand.x / TILE - 0.5;
      let k = 0;
      for (let i = 1; i < GANG_COLS.length; i++) if (Math.abs(GANG_COLS[i] - col) < Math.abs(GANG_COLS[k] - col)) k = i;
      gang = GANG_NAMES[k];
    }
    gangCount[gang] = (gangCount[gang] || 0) + 1;
    const n = gangCount[gang];
    const detail = b.kind === 'warung' ? `${titleCase(b.sign.text)}, titip di warung` : `Rumah cat ${WALL_NAMES[b.color] || 'putih'}`;
    add({ id: `kmp:${gang}#${n}`, area: AREA.KAMPUNG, title: `${gang} No. ${n}`, detail, ...s });
  }

  // Market: shophouses (ruko) around Pasar Santara, by their shop sign.
  const signCount = {};
  for (const b of byArea(AREA.MARKET)) {
    if (b.kind !== 'ruko') continue;
    const s = standFor(b, [b.sign.face], 2.2);
    if (!s) continue;
    const name = titleCase(b.sign.text);
    signCount[name] = (signCount[name] || 0) + 1;
    const title = signCount[name] > 1 ? `${name} (cabang ${signCount[name]})` : name;
    add({ id: `pas:${title}`, area: AREA.MARKET, title, detail: 'Ruko di Pasar Santara', ...s });
  }

  // Downtown: office towers (named) and the mall.
  let t = 0;
  for (const b of byArea(AREA.DOWNTOWN)) {
    if (b.kind === 'mall') {
      const s = standFor(b, ['S'], 2.2);
      if (s) add({ id: 'pkt:Santara Plaza', area: AREA.DOWNTOWN, title: 'Santara Plaza', detail: 'Mall, titip ke satpam lobi', ...s });
      continue;
    }
    if (b.kind !== 'tower') continue;
    const s = standFor(b, ['S', 'N', 'E', 'W'], 1.9);
    if (!s) continue;
    const name = TOWER_NAMES[t % TOWER_NAMES.length] + (t >= TOWER_NAMES.length ? ` ${Math.floor(t / TOWER_NAMES.length) + 1}` : '');
    t++;
    add({ id: `pkt:${name}`, area: AREA.DOWNTOWN, title: name, detail: `Gedung ${TOWER_COLOR_NAMES[b.color] || 'tinggi'}, Lt. ${2 + (t * 7) % 12}`, ...s });
  }
  return out;
}
