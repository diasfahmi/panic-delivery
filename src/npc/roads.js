// Road graph for traffic: centrelines of every 2-tile street, split at junctions, plus lane
// geometry for LEFT-hand traffic (Indonesia drives on the left). Pure (no Three.js).
//
// A vehicle drives along "pieces": a straight piece down one directed edge (trimmed short of the
// junctions), then a quadratic curve through the junction onto the next edge.
import { TILE } from '../world/cityPlan.js';

export const LANE = 2;          // lane centre: metres to the left of the road centreline
export const JUNCTION = 5;      // straight pieces stop this far from a junction node

// Centrelines: [x0, z0, x1, z1] (axis-aligned). Derived from the 2-tile streets in cityPlan.js.
const c = (t) => (t + 1) * TILE; // centreline of a 2-tile street starting at tile t
export const ROAD_LINES = [
  // ring road (Jl. Lingkar)
  [c(1), c(1), c(61), c(1)], [c(1), c(61), c(61), c(61)], [c(1), c(1), c(1), c(61)], [c(61), c(1), c(61), c(61)],
  // avenues
  [c(1), c(31), c(61), c(31)], [c(31), c(1), c(31), c(61)],
  // market ring + spokes
  [c(7), c(7), c(24), c(7)], [c(7), c(24), c(24), c(24)], [c(7), c(7), c(7), c(24)], [c(24), c(7), c(24), c(24)],
  [c(15), c(1), c(15), c(7)], [c(15), c(24), c(15), c(31)], [c(1), c(15), c(7), c(15)], [c(24), c(15), c(31), c(15)],
  // downtown
  [c(46), c(1), c(46), c(31)], [c(31), c(16), c(61), c(16)],
  // kampung main street
  [c(1), c(46), c(31), c(46)],
  // residential
  [c(46), c(31), c(46), c(61)], [c(46), c(37), c(61), c(37)], [c(31), c(45), c(61), c(45)], [c(31), c(53), c(61), c(53)],
];

export function buildRoadGraph(lines = ROAD_LINES) {
  const nodes = [];
  const nodeAt = (x, z) => {
    let n = nodes.find((m) => Math.abs(m.x - x) < 0.5 && Math.abs(m.z - z) < 0.5);
    if (!n) { n = { id: nodes.length, x, z, out: [] }; nodes.push(n); }
    return n;
  };
  const horiz = (l) => l[1] === l[3];
  // Points on each line: its ends plus every crossing with a perpendicular line.
  const pts = lines.map((l) => [[l[0], l[1]], [l[2], l[3]]]);
  lines.forEach((a, i) => lines.forEach((b, j) => {
    if (i === j || horiz(a) === horiz(b)) return;
    const [h, v] = horiz(a) ? [a, b] : [b, a];
    const x = v[0], z = h[1];
    const inH = x >= Math.min(h[0], h[2]) - 0.5 && x <= Math.max(h[0], h[2]) + 0.5;
    const inV = z >= Math.min(v[1], v[3]) - 0.5 && z <= Math.max(v[1], v[3]) + 0.5;
    if (inH && inV) pts[i].push([x, z]);
  }));
  const edges = [];
  lines.forEach((l, i) => {
    const key = horiz(l) ? 0 : 1;
    const sorted = pts[i].sort((p, q) => p[key] - q[key]).filter((p, k, arr) => k === 0 || Math.abs(p[key] - arr[k - 1][key]) > 0.5);
    for (let k = 1; k < sorted.length; k++) {
      const A = nodeAt(...sorted[k - 1]), B = nodeAt(...sorted[k]);
      for (const [from, to] of [[A, B], [B, A]]) {
        const len = Math.hypot(to.x - from.x, to.z - from.z);
        const dx = (to.x - from.x) / len, dz = (to.z - from.z) / len;
        const e = { id: edges.length, from: from.id, to: to.id, len, dx, dz, lx: dz, lz: -dx }; // left = (dz, -dx)
        edges.push(e); from.out.push(e.id);
      }
    }
  });
  const graph = { nodes, edges };

  /** Lane point on a directed edge at distance s from its start (offset metres to the left). */
  graph.lanePoint = (e, s, off = LANE) => {
    const A = nodes[e.from];
    return { x: A.x + e.dx * s + e.lx * off, z: A.z + e.dz * s + e.lz * off };
  };
  graph.nearestNode = (x, z) => {
    let best = null, bd = Infinity;
    for (const n of nodes) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } }
    return best;
  };
  /** Next edges from the end of edge e, excluding the U-turn unless it is a dead end. */
  graph.nextEdges = (e) => {
    const out = nodes[e.to].out.map((id) => edges[id]).filter((n) => n.to !== e.from);
    return out.length ? out : nodes[e.to].out.map((id) => edges[id]);
  };
  /** Shortest route of edge ids from a node to a node (Dijkstra; the graph is tiny). */
  graph.route = (fromNode, toNode) => {
    const dist = new Map([[fromNode, 0]]), prev = new Map(), open = new Set([fromNode]);
    while (open.size) {
      let u = null, du = Infinity;
      for (const n of open) if (dist.get(n) < du) { du = dist.get(n); u = n; }
      open.delete(u);
      if (u === toNode) break;
      for (const id of nodes[u].out) {
        const e = edges[id], d = du + e.len;
        if (d < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, d); prev.set(e.to, id); open.add(e.to); }
      }
    }
    if (!prev.has(toNode) && fromNode !== toNode) return null;
    const ids = [];
    for (let n = toNode; n !== fromNode; n = edges[prev.get(n)].from) ids.unshift(prev.get(n));
    return ids;
  };
  /** The two pieces that take a vehicle from edge e onto edge f: straight down e, curve into f. */
  graph.straight = (e, off = LANE) => {
    const trim = Math.min(JUNCTION, e.len / 2 - 0.5);
    return { kind: 'line', edge: e.id, p0: graph.lanePoint(e, trim, off), p1: graph.lanePoint(e, e.len - trim, off) };
  };
  graph.curve = (e, f, off = LANE) => {
    const te = Math.min(JUNCTION, e.len / 2 - 0.5), tf = Math.min(JUNCTION, f.len / 2 - 0.5);
    const p0 = graph.lanePoint(e, e.len - te, off), p1 = graph.lanePoint(f, tf, off);
    // cross < 0: the new direction is on the left (x east, z south), the tight kerb-side turn.
    // Control point: where the two lane lines cross (straight on: the midpoint; U-turn: beyond the node).
    const cross = e.dx * f.dz - e.dz * f.dx;
    let cpt;
    if (Math.abs(cross) > 0.5) {
      const t = ((p1.x - p0.x) * f.dz - (p1.z - p0.z) * f.dx) / cross;
      cpt = { x: p0.x + e.dx * t, z: p0.z + e.dz * t };
    } else if (e.dx * f.dx + e.dz * f.dz > 0) cpt = { x: (p0.x + p1.x) / 2, z: (p0.z + p1.z) / 2 };
    else { const N = nodes[e.to]; cpt = { x: N.x + e.dx * 4, z: N.z + e.dz * 4 }; }
    return { kind: 'curve', from: e.id, edge: f.id, p0, c: cpt, p1, turn: Math.abs(cross) > 0.5 ? (cross < 0 ? 'left' : 'right') : 'straight' };
  };
  return graph;
}

/** Position, unit direction and approximate length of a piece at parameter t (0..1). */
export function pieceAt(p, t) {
  if (p.kind === 'line') {
    const dx = p.p1.x - p.p0.x, dz = p.p1.z - p.p0.z, L = Math.hypot(dx, dz) || 1;
    return { x: p.p0.x + dx * t, z: p.p0.z + dz * t, dx: dx / L, dz: dz / L };
  }
  const u = 1 - t;
  const x = u * u * p.p0.x + 2 * u * t * p.c.x + t * t * p.p1.x;
  const z = u * u * p.p0.z + 2 * u * t * p.c.z + t * t * p.p1.z;
  let dx = 2 * u * (p.c.x - p.p0.x) + 2 * t * (p.p1.x - p.c.x), dz = 2 * u * (p.c.z - p.p0.z) + 2 * t * (p.p1.z - p.c.z);
  const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
  return { x, z, dx, dz };
}
export function pieceLength(p) {
  if (p.len) return p.len;
  if (p.kind === 'line') p.len = Math.hypot(p.p1.x - p.p0.x, p.p1.z - p.p0.z);
  else { let L = 0, prev = pieceAt(p, 0); for (let i = 1; i <= 8; i++) { const q = pieceAt(p, i / 8); L += Math.hypot(q.x - prev.x, q.z - prev.z); prev = q; } p.len = L; }
  return Math.max(0.1, p.len);
}
