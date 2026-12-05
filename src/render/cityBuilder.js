// Turns the pure city plan into Three.js meshes: chunked, vertex-coloured, flat-shaded low-poly.
import * as THREE from 'three';
import { ChunkedBuilder, MeshBuilder } from './meshBuilder.js';
import { SignAtlas, SignBuilder } from './signAtlas.js';
import { G, TILE, N } from '../world/cityPlan.js';
import { rng } from '../core/math.js';

const GROUND = {
  [G.LOT]: 0xc4ad84, [G.ROAD]: 0x4a4f5b, [G.STREET]: 0x585d69, [G.ALLEY]: 0xa29c90,
  [G.SIDEWALK]: 0xd3cab8, [G.PLAZA]: 0xd9cfbd, [G.GRASS]: 0x7cc46a, [G.DIRT]: 0xae8d60,
};
const FACE = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
const SIGN_STYLES = [['#ffd23f', '#2b2140'], ['#e63946', '#ffffff'], ['#1d6fb8', '#ffffff'], ['#2a9d8f', '#ffffff'], ['#fff7e8', '#2b2140'], ['#f77f00', '#ffffff']];
const hashStr = (s) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
const signStyle = (text) => { const [bg, fg] = SIGN_STYLES[hashStr(text) % SIGN_STYLES.length]; return { bg, fg }; };
export const SIDEWALK_H = 0.15;

export function buildCityMeshes(plan) {
  const R = rng(plan.seed + 1000);
  const CB = new ChunkedBuilder(plan.SIZE, 64);
  const atlas = new SignAtlas();
  const signs = new SignBuilder(atlas);
  const at = (x, z) => CB.at(x, z);
  const gAt = (c, r) => (c >= 0 && r >= 0 && c < N && r < N ? plan.ground[r * N + c] : -1);

  // ------------------------------------------------------------------ ground
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const g = gAt(c, r), x0 = c * TILE, z0 = r * TILE, x1 = x0 + TILE, z1 = z0 + TILE;
    const b = at(x0 + 2, z0 + 2);
    const shade = 0.965 + ((c * 7 + r * 13) % 5) * 0.012;
    if (g === G.SIDEWALK) {
      const y = SIDEWALK_H;
      b.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], GROUND[g], shade);
      const curb = 0xb9b0a0;
      if (gAt(c, r + 1) !== G.SIDEWALK) b.quad([x0, 0, z1], [x1, 0, z1], [x1, y, z1], [x0, y, z1], curb);
      if (gAt(c, r - 1) !== G.SIDEWALK) b.quad([x1, 0, z0], [x0, 0, z0], [x0, y, z0], [x1, y, z0], curb);
      if (gAt(c + 1, r) !== G.SIDEWALK) b.quad([x1, 0, z1], [x1, 0, z0], [x1, y, z0], [x1, y, z1], curb, 0.9);
      if (gAt(c - 1, r) !== G.SIDEWALK) b.quad([x0, 0, z0], [x0, 0, z1], [x0, y, z1], [x0, y, z0], curb, 0.9);
    } else {
      b.quad([x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0], GROUND[g] ?? GROUND[G.LOT], shade);
    }
  }
  // Lane markings on the avenues and ring road (dashed centre line), zebra crossings at the big junction.
  const dash = (x, z, alongX, len = 2, wid = 0.16, col = 0xf4f1e8) => {
    const b = at(x, z), y = 0.012;
    const hx = alongX ? len / 2 : wid / 2, hz = alongX ? wid / 2 : len / 2;
    b.quad([x - hx, y, z + hz], [x + hx, y, z + hz], [x + hx, y, z - hz], [x - hx, y, z - hz], col);
  };
  for (let v = 6; v < 251; v += 5) {
    if (v < 118 || v > 138) { dash(v, 128, true, 2.4, 0.18, 0xf2d64b); dash(128, v, false, 2.4, 0.18, 0xf2d64b); }
    if (v > 12 && v < 244) { dash(v, 8, true); dash(v, 248, true); dash(8, v, false); dash(248, v, false); }
  }
  for (let k = 0; k < 7; k++) {
    const o = 124.6 + k * 1.15;
    dash(117.5, o, true, 3, 0.55); dash(138.5, o, true, 3, 0.55);
    dash(o, 117.5, false, 3, 0.55); dash(o, 138.5, false, 3, 0.55);
  }
  // Speed bumps (polisi tidur), yellow/black.
  for (const q of plan.bumps) {
    const len = q.axis === 'x' ? q.maxZ - q.minZ : q.maxX - q.minX, n = Math.round(len);
    for (let i = 0; i < n; i++) {
      const col = i % 2 ? 0x24242a : 0xf2c230;
      if (q.axis === 'x') at(q.minX, q.minZ).box((q.minX + q.maxX) / 2, 0, q.minZ + (i + 0.5) * (len / n), q.maxX - q.minX, 0.12, len / n, col);
      else at(q.minX, q.minZ).box(q.minX + (i + 0.5) * (len / n), 0, (q.minZ + q.maxZ) / 2, len / n, 0.12, q.maxZ - q.minZ, col);
    }
  }
  // Potholes.
  for (const p of plan.potholes) {
    const b = at(p.x, p.z), k = 9;
    const pts = Array.from({ length: k }, (_, i) => { const a = (i / k) * Math.PI * 2, rr = p.r * R.range(0.85, 1.15); return [Math.cos(a) * rr, Math.sin(a) * rr]; });
    for (const [col, s, y] of [[0x6c707a, 1.12, 0.011], [0x24262c, 0.8, 0.014]]) {
      for (let i = 0; i < k; i++) {
        const a = pts[i], c2 = pts[(i + 1) % k];
        b.tri([p.x, y, p.z], [p.x + c2[0] * s, y, p.z + c2[1] * s], [p.x + a[0] * s, y, p.z + a[1] * s], col);
      }
    }
  }
  // Perimeter wall.
  const wallCol = 0xb7ab97;
  for (const [x, z, sx, sz] of [[128, 3.8, 248, 0.5], [128, 252.2, 248, 0.5], [3.8, 128, 0.5, 248], [252.2, 128, 0.5, 248]]) {
    for (let i = 0; i < 8; i++) {
      const f = (i + 0.5) / 8;
      const cx = sx > 1 ? 4 + f * 248 : x, cz = sz > 1 ? 4 + f * 248 : z;
      at(cx, cz).box(cx, 0, cz, sx > 1 ? 31 : sx, 1.3, sz > 1 ? 31 : sz, wallCol);
    }
  }

  // ------------------------------------------------------------------ buildings
  const frontOf = (b, face) => { const [fx, fz] = FACE[face]; return { fx, fz, x: b.x + fx * (b.w / 2), z: b.z + fz * (b.d / 2), half: fx ? b.d / 2 : b.w / 2 }; };
  // Position on a front face: t = offset along the face (+ = viewer's right), y = height, out = distance outwards.
  const onFace = (f, t, out = 0) => ({ x: f.x + f.fz * t + f.fx * out, z: f.z - f.fx * t + f.fz * out });
  const faceBox = (B, f, t, y, w, h, depth, col) => { // a thin box stuck on a face
    const p = onFace(f, t, depth / 2);
    if (f.fx) B.box(p.x, y, p.z, depth, h, w, col); else B.box(p.x, y, p.z, w, h, depth, col);
  };

  for (const b of plan.buildings) {
    const B = at(b.x, b.z);
    switch (b.kind) {
      case 'house': case 'house2': {
        const w = b.w - 0.25, d = b.d - 0.25;
        B.box(b.x, 0, b.z, w, b.h, d, b.color);
        B.box(b.x, 0, b.z, w + 0.06, 0.45, d + 0.06, 0xbdb3a3); // plinth
        if (b.h > 6) B.box(b.x, b.h * 0.5 - 0.15, b.z, w + 0.25, 0.25, d + 0.25, 0xffffff); // floor ledge
        B.gable(b.x, b.h, b.z, w, d, b.roofH, b.roofColor, b.kind === 'house2' ? !!FACE[b.face][1] : w >= d);
        const f = frontOf(b, b.face || 'S');
        faceBox(B, f, b.kind === 'house2' ? -2 : -f.half * 0.35, 0, 1.0, 2.1, 0.12, 0x7a4e2d); // door
        faceBox(B, f, f.half * 0.35, 1.0, 1.1, 0.9, 0.1, 0x9cc7df);                           // window
        if (b.kind === 'house2') {
          faceBox(B, f, 1.6, 0, 3.0, 2.4, 0.1, 0xb5b8bd);                                     // garage door
          if (b.h > 6) { faceBox(B, f, -1.5, 4.2, 1.2, 1.0, 0.1, 0x9cc7df); faceBox(B, f, 1.5, 4.2, 1.2, 1.0, 0.1, 0x9cc7df); }
          faceBox(B, f, -2, 2.4, 1.8, 0.15, 1.1, 0xe9e2d4);                                   // small canopy over the door
        }
        break;
      }
      case 'warung': {
        const w = b.w - 0.2, d = b.d - 0.2;
        B.box(b.x, 0, b.z, w, b.h, d, b.color);
        B.gable(b.x, b.h, b.z, w, d, 1.0, b.roofColor);
        const f = frontOf(b, b.face || 'S');
        faceBox(B, f, 0, 0.4, f.half * 1.5, 1.5, 0.08, 0x3b2f2f);   // open front (dark)
        for (let i = 0; i < 5; i++) faceBox(B, f, -f.half * 0.6 + i * f.half * 0.3, 1.1, 0.35, 0.35, 0.18, [0xe63946, 0xffbe0b, 0x2a9d8f, 0x4cc9f0, 0xf77f00][i]); // snacks
        // Sloped awning out over the street (2.4 m high at the edge: you can ride under it).
        const a0 = onFace(f, -f.half, 0), a1 = onFace(f, f.half, 0), b0 = onFace(f, -f.half, 1.4), b1 = onFace(f, f.half, 1.4);
        B.quad2([a0.x, 3.1, a0.z], [a1.x, 3.1, a1.z], [b1.x, 2.4, b1.z], [b0.x, 2.4, b0.z], b.awning || 0x2a9d8f);
        if (b.sign) { const s = onFace(f, 0, 0.02); signs.add(b.sign.text, s.x, 3.45, s.z, f.fx, f.fz, Math.min(f.half * 1.8, 5), signStyle(b.sign.text)); }
        break;
      }
      case 'ruko': {
        B.box(b.x, 0, b.z, b.w - 0.1, b.h, b.d - 0.1, b.color);
        B.box(b.x, b.h, b.z, b.w - 0.1, 0.6, b.d - 0.1, 0xffffff, 0, { top: b.roofColor }); // parapet
        const f = frontOf(b, b.sign.face);
        faceBox(B, f, 0, 0, f.half * 1.5, 2.8, 0.1, b.door);                  // rolling door
        faceBox(B, f, 0, 3.0, f.half * 2 - 0.1, 0.3, 1.3, 0xe8e1d3);           // concrete canopy
        for (let y = 4.6; y < b.h - 1; y += 3) { faceBox(B, f, -f.half * 0.45, y, 1.4, 1.3, 0.1, 0x8fb3c9); faceBox(B, f, f.half * 0.45, y, 1.4, 1.3, 0.1, 0x8fb3c9); }
        const s = onFace(f, 0, 0.12);
        signs.add(b.sign.text, s.x, 3.75, s.z, f.fx, f.fz, f.half * 1.75, signStyle(b.sign.text));
        break;
      }
      case 'tower': {
        if (b.sign) { // the market clock tower
          B.box(b.x, 0, b.z, b.w - 1, b.h, b.d - 1, b.color);
          B.cyl(b.x, b.h, b.z, 2.3, 0, 2.2, b.roofColor, 4);
          const f = frontOf({ ...b, w: b.w - 1, d: b.d - 1 }, 'S');
          faceBox(B, f, 0, b.h - 2.2, 1.5, 1.5, 0.1, 0xffffff);
          faceBox(B, f, 0, b.h - 1.5, 0.12, 0.65, 0.16, 0x222222);
          const s = onFace(f, 0, 0.05);
          signs.add(b.sign.text, s.x, 3.2, s.z, 0, 1, 3, signStyle(b.sign.text));
          break;
        }
        B.box(b.x, 0, b.z, b.w - 0.4, b.h, b.d - 0.4, b.color);
        B.box(b.x, 0, b.z, b.w - 0.2, 3.2, b.d - 0.2, 0x5c7a96); // lobby glass
        for (let y = 4.2; y < b.h - 1.5; y += 3.4) B.box(b.x, y, b.z, b.w - 0.3, 1.5, b.d - 0.3, 0x5f84a8);
        B.box(b.x, b.h, b.z, b.w - 0.4, 0.5, b.d - 0.4, 0xd5d5d5, 0, { top: 0x9aa0a6 });
        B.cyl(b.x + b.w * 0.2, b.h + 0.5, b.z - b.d * 0.15, 0.9, 0.9, 1.6, 0x5f9ea0, 8); // water tank
        B.box(b.x - b.w * 0.2, b.h + 0.5, b.z + b.d * 0.15, 1.6, 0.9, 1.0, 0xbfc5ca);     // AC unit
        if (b.billboard) {
          B.box(b.x - 2, b.h + 0.5, b.z, 0.2, 3, 0.2, 0x555555); B.box(b.x + 2, b.h + 0.5, b.z, 0.2, 3, 0.2, 0x555555);
          B.box(b.x, b.h + 2.4, b.z, 6.6, 2.0, 0.25, 0x333333);
          signs.add(b.billboard, b.x, b.h + 3.4, b.z + 0.14, 0, 1, 6.2, { ...signStyle(b.billboard), h: 1.8 });
          signs.add(b.billboard, b.x, b.h + 3.4, b.z - 0.14, 0, -1, 6.2, { ...signStyle(b.billboard), h: 1.8 });
        }
        break;
      }
      case 'mall': {
        B.box(b.x, 0, b.z, b.w, b.h, b.d, b.color);
        B.box(b.x, 0.2, b.z, b.w + 0.1, 4.2, b.d + 0.1, 0x7fa6c4);
        B.box(b.x, 8.5, b.z, b.w + 0.1, 1.2, b.d + 0.1, 0xe76f51);
        const f = frontOf(b, 'S');
        faceBox(B, f, 0, 4.4, 12, 0.4, 3, 0xf4f1ea); // entrance canopy
        const s = onFace(f, 0, 0.1);
        signs.add(b.sign.text, s.x, 11.8, s.z, 0, 1, 18, signStyle(b.sign.text));
        break;
      }
      case 'stalls': {
        const midZ = b.z;
        b.stalls.forEach((st, i) => {
          const x0 = b.minX + i * 4, xc = x0 + 2;
          B.box(xc, 0, midZ, 3.9, 2.2, 0.15, 0xd6d0c4);
          for (const side of [-1, 1]) {
            const zc = midZ + side * 2.4;
            B.box(xc, 0, zc, 3.5, 0.85, 1.4, 0x9c6b3f);
            for (let k = 0; k < 3; k++) B.box(xc - 1.1 + k * 1.1, 0.85, zc, 0.8, 0.3, 0.9, k === 1 ? st.goods : (st.goods & 0xfefefe) >> 1 | 0x404040);
            const outer = midZ + side * 4.3;
            B.quad2([x0 + 0.05, 2.7, midZ], [x0 + 3.95, 2.7, midZ], [x0 + 3.95, 2.15, outer], [x0 + 0.05, 2.15, outer], st.tarp);
            B.box(x0 + 0.15, 0, outer - side * 0.1, 0.1, 2.15, 0.1, 0x777777); B.box(x0 + 3.85, 0, outer - side * 0.1, 0.1, 2.15, 0.1, 0x777777);
          }
        });
        break;
      }
      case 'musholla': {
        B.box(b.x, 0, b.z, b.w - 0.6, b.h, b.d - 0.6, b.color);
        B.box(b.x, b.h, b.z, b.w - 0.4, 0.3, b.d - 0.4, 0xffffff);
        B.blob(b.x, b.h + 0.3, b.z, 2.4, b.roofColor, 2.2);
        B.cyl(b.x, b.h + 2.4, b.z, 0.08, 0.08, 1.0, 0xf2c230, 4);
        break;
      }
      case 'hub': {
        B.box(b.x, 0, b.z, b.w, b.h, b.d, b.color);
        B.box(b.x, 0.6, b.z, b.w + 0.1, 0.7, b.d + 0.1, 0x6c4ab6);
        B.gable(b.x, b.h, b.z, b.w, b.d, 3, b.roofColor, true, 0.6);
        const f = frontOf(b, 'S');
        for (const t of [-10, 0, 10]) faceBox(B, f, t, 0, 5, 4.6, 0.12, 0x3d3a4a);
        for (const t of [-10, 0, 10]) faceBox(B, f, t, 4.6, 5.4, 0.3, 1.6, 0xff8c42); // bay canopies
        const s = onFace(f, 0, 0.1);
        signs.add(b.sign.text, s.x, 6.4, s.z, 0, 1, 16, { bg: '#6c4ab6', fg: '#ffffff' });
        break;
      }
      default: B.box(b.x, 0, b.z, b.w, b.h, b.d, b.color || 0xcccccc);
    }
  }

  // ------------------------------------------------------------------ props
  // A box positioned in a prop's local frame (rot = facing angle, local +z = forward).
  const rbox = (B, p, lx, y, lz, sx, sy, sz, col) => {
    const r = p.rot || 0, c = Math.cos(r), s = Math.sin(r);
    B.box(p.x + lx * c + lz * s, y, p.z - lx * s + lz * c, sx, sy, sz, col, r);
  };
  const lines = [];
  for (const p of plan.props) {
    const B = at(p.x ?? p.minX, p.z ?? p.minZ);
    switch (p.kind) {
      case 'tree': {
        const s = p.s || 1;
        B.cyl(p.x, 0, p.z, 0.2 * s, 0.15 * s, 2.4 * s, 0x7a5235, 6);
        B.blob(p.x, 3.1 * s, p.z, 1.7 * s, R.pick([0x4caf50, 0x3f9d46, 0x5cb85c]), 1.4 * s);
        B.blob(p.x + 0.6 * s, 3.9 * s, p.z - 0.3 * s, 1.0 * s, 0x6cc46a, 0.9 * s);
        break;
      }
      case 'lamp':
        B.cyl(p.x, 0, p.z, 0.09, 0.07, 5, 0x5a5f66, 6);
        B.box(p.x, 4.9, p.z, 0.15, 0.12, 1.4, 0x5a5f66);
        B.box(p.x, 4.75, p.z + 0.6, 0.35, 0.18, 0.5, 0xfff3b0);
        break;
      case 'pole':
        B.cyl(p.x, 0, p.z, 0.15, 0.1, 8, 0x9b9b95, 6);
        B.box(p.x, 7.3, p.z, 1.4, 0.12, 0.12, 0x6b6b66);
        if (R.chance(0.3)) B.cyl(p.x + 0.3, 5.6, p.z, 0.3, 0.3, 0.8, 0x8a8f94, 6); // transformer
        break;
      case 'gerobak': {
        const body = R.pick([0x2f80ed, 0x27ae60, 0xeb5757, 0xf2994a]);
        rbox(B, p, 0, 0.35, 0, 1.7, 0.8, 0.9, 0xffffff);
        rbox(B, p, 0, 0.35, 0, 1.72, 0.25, 0.92, body);
        rbox(B, p, 0, 1.15, -0.1, 1.5, 0.55, 0.55, 0xbfe6f0);
        for (const lx of [-0.55, 0.55]) rbox(B, p, lx, 0, 0.5, 0.55, 0.55, 0.12, 0x333333);
        rbox(B, p, 0.9, 0.8, 0, 0.08, 0.08, 0.9, 0x777777); // handle
        B.cyl(p.x, 1.4, p.z, 0.04, 0.04, 1.0, 0x777777, 4);
        B.cyl(p.x, 2.35, p.z, 1.35, 0, 0.45, R.pick([0xe63946, 0xf2c230, 0x2a9d8f]), 8);
        if (p.label) {
          const r = p.rot || 0, fx = Math.sin(r), fz = Math.cos(r);
          signs.add(p.label, p.x + fx * 0.47, 0.75, p.z + fz * 0.47, fx, fz, 1.4, signStyle(p.label));
          signs.add(p.label, p.x - fx * 0.47, 0.75, p.z - fz * 0.47, -fx, -fz, 1.4, signStyle(p.label));
        }
        break;
      }
      case 'parkedBike': bikeShape(B, p, rbox, p.color || 0x2f80ed, !!p.courier); break;
      case 'crates':
        for (let i = 0; i < p.n; i++) {
          const ox = R.range(-0.25, 0.25), oz = R.range(-0.25, 0.25);
          B.box(p.x + ox, i * 0.5, p.z + oz, R.range(0.7, 1.0), 0.5, R.range(0.6, 0.9), 0xc8955a, R.range(-0.3, 0.3));
        }
        break;
      case 'board': {
        rbox(B, p, -1.0, 0, 0, 0.12, 2.6, 0.12, 0x6b4423); rbox(B, p, 1.0, 0, 0, 0.12, 2.6, 0.12, 0x6b4423);
        rbox(B, p, 0, 1.1, 0, 2.4, 1.4, 0.1, 0x6b4423);
        const r = p.rot || 0, fx = Math.sin(r), fz = Math.cos(r);
        signs.add(p.label, p.x + fx * 0.06, 2.2, p.z + fz * 0.06, fx, fz, 2.2, { bg: '#ffbe0b', fg: '#2b2140' });
        signs.add('ORDER MASUK!', p.x + fx * 0.06, 1.55, p.z + fz * 0.06, fx, fz, 2.0, { bg: '#fff7e8', fg: '#2b2140' });
        break;
      }
      case 'counter': { // parcel pickup counter with a little stack of boxes and a sign
        const cx = (p.minX + p.maxX) / 2, cz = (p.minZ + p.maxZ) / 2, w = p.maxX - p.minX, d = p.maxZ - p.minZ;
        B.box(cx, 0, cz, w, 1.05, d, 0x6c4ab6);
        B.box(cx, 1.05, cz, w + 0.1, 0.08, d + 0.1, 0xfff7e8);
        B.box(cx - 1.1, 1.13, cz, 0.7, 0.5, 0.6, 0xd39a5b); B.box(cx - 1.05, 1.63, cz, 0.5, 0.35, 0.45, 0xc8955a);
        B.box(cx + 1.2, 1.13, cz, 0.5, 0.4, 0.5, 0xff4d6d);
        for (const s of [-1, 1]) B.box(cx + s * (w / 2 - 0.1), 1.13, p.minZ + 0.1, 0.1, 2.1, 0.1, 0x2b2140);
        signs.add(p.label, cx, 2.75, p.maxZ - 0.9, 0, 1, 3.4, { bg: '#ffbe0b', fg: '#2b2140' });
        break;
      }
      case 'fence': {
        const len = p.maxX - p.minX, n = Math.max(2, Math.round(len / 0.5));
        const zIn = p.face === 'S' ? -0.1 : 0.1;
        B.box((p.minX + p.maxX) / 2, 0, p.z + zIn, len, 0.45, 0.25, 0xd8d0c0);
        const gate0 = p.minX + len * 0.25, gate1 = p.minX + len * 0.65;
        for (let i = 0; i <= n; i++) {
          const x = p.minX + (i / n) * len;
          const inGate = x > gate0 && x < gate1;
          B.box(x, 0.45, p.z + zIn, 0.07, 0.95, 0.07, inGate ? p.color : p.color, 0);
        }
        B.box((p.minX + p.maxX) / 2, 1.35, p.z + zIn, len, 0.09, 0.09, p.color);
        B.box(gate0, 0, p.z + zIn, 0.4, 1.7, 0.4, 0xe6dfd2); B.box(gate1, 0, p.z + zIn, 0.4, 1.7, 0.4, 0xe6dfd2);
        break;
      }
      case 'fenceRun': {
        const cx = (p.minX + p.maxX) / 2, cz = (p.minZ + p.maxZ) / 2;
        B.box(cx, 0, cz, p.maxX - p.minX, 1.3, p.maxZ - p.minZ, p.color);
        break;
      }
      case 'bunting': {
        const y0 = 4.5, cols = [0xe63946, 0xffffff];
        lines.push([[p.x - 2, y0, p.z], [p.x, y0 - 0.3, p.z]], [[p.x, y0 - 0.3, p.z], [p.x + 2, y0, p.z]]);
        for (let i = 0; i < 8; i++) {
          const x0 = p.x - 2 + i * 0.5, x1 = x0 + 0.42, sag = (t) => y0 - 0.3 * (1 - Math.abs((t - p.x) / 2));
          B.tri([x0, sag(x0), p.z], [x1, sag(x1), p.z], [(x0 + x1) / 2, sag((x0 + x1) / 2) - 0.45, p.z], cols[i % 2]);
          B.tri([x1, sag(x1), p.z], [x0, sag(x0), p.z], [(x0 + x1) / 2, sag((x0 + x1) / 2) - 0.45, p.z], cols[i % 2], 0.85);
        }
        break;
      }
      case 'fountain':
        B.cyl(p.x, 0, p.z, 2.2, 2.2, 0.55, 0xbfb6a6, 10);
        B.cyl(p.x, 0, p.z, 1.9, 1.9, 0.5, 0x4fa3d1, 10);
        B.cyl(p.x, 0, p.z, 0.3, 0.25, 1.5, 0xbfb6a6, 6);
        B.cyl(p.x, 1.5, p.z, 0.8, 0.5, 0.25, 0xbfb6a6, 8);
        break;
      default: break;
    }
  }
  // Gapura (alley entrance arches), red-white posts.
  for (const g of plan.gapuras) {
    const B = at(g.x, g.z);
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) B.box(g.x + s * 1.75, k * 1.05, g.z, 0.36, 1.05, 0.36, k % 2 ? 0xffffff : 0xd62828);
    B.box(g.x, 4.2, g.z, 4.2, 0.7, 0.4, 0xfdfcf7);
    signs.add(g.name, g.x, 4.55, g.z + 0.21, 0, 1, 3.6, { bg: '#d62828', fg: '#ffffff' });
    signs.add(g.name, g.x, 4.55, g.z - 0.21, 0, -1, 3.6, { bg: '#d62828', fg: '#ffffff' });
  }
  // House numbers on residential gates.
  for (const l of plan.lots) {
    const fz = l.face === 'S' ? 1 : -1;
    const zFence = l.gate.z - fz * 2.2;
    signs.add(`No. ${l.number}`, l.gate.x - 2.0, 1.35, zFence + fz * 0.22, 0, fz, 0.9, { bg: '#1d3557', fg: '#ffffff', h: 0.3 });
  }
  // Power cables (sagging), as one line mesh.
  for (const [a, b] of plan.cables) {
    let prev = null;
    for (let i = 0; i <= 8; i++) {
      const t = i / 8, y = 7.25 - 0.7 * 4 * t * (1 - t);
      const p = [a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t];
      if (prev) lines.push([prev, p]);
      prev = p;
    }
  }

  // ------------------------------------------------------------------ assemble
  const group = new THREE.Group();
  group.name = 'city';
  const cityMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const chunks = CB.meshes(cityMat);
  for (const m of chunks) { m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); group.add(m); }
  const signMesh = new THREE.Mesh(signs.build(), new THREE.MeshBasicMaterial({ map: atlas.texture(), color: 0xeeeeee }));
  signMesh.name = 'signs'; signMesh.matrixAutoUpdate = false;
  group.add(signMesh);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lines.flat(2), 3));
  const lineMesh = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x2a2a2a }));
  lineMesh.matrixAutoUpdate = false;
  group.add(lineMesh);
  group.add(backdrop());
  const triangles = CB.b.reduce((s, b) => s + b.triangles, 0);
  return { group, chunks, triangles };
}

/** Shared low-poly scooter shape (parked bikes). */
export function bikeShape(B, p, rbox, color, courier = false) {
  rbox(B, p, 0, 0.12, 0.62, 0.12, 0.5, 0.5, 0x222222);   // front wheel
  rbox(B, p, 0, 0.12, -0.6, 0.14, 0.5, 0.5, 0x222222);   // rear wheel
  rbox(B, p, 0, 0.3, -0.15, 0.42, 0.35, 1.0, color);     // body / deck
  rbox(B, p, 0, 0.35, 0.5, 0.45, 0.65, 0.22, color);     // front shield
  rbox(B, p, 0, 0.62, -0.35, 0.36, 0.14, 0.62, 0x2b2b2b); // seat
  rbox(B, p, 0, 1.0, 0.52, 0.7, 0.06, 0.06, 0x333333);   // handlebar
  if (courier) rbox(B, p, 0, 0.72, -0.72, 0.55, 0.5, 0.5, 0xff8c42); // delivery box
}

/** Distant mountains (a volcano!) and a big ground plane beyond the city wall. Not fogged. */
function backdrop() {
  const B = new MeshBuilder();
  const cx = 128, cz = 128;
  const R = rng(77);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + R.range(-0.05, 0.05), d = R.range(330, 420);
    const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    const big = i === 5;
    B.cyl(x, -2, z, big ? 120 : R.range(55, 95), big ? 14 : R.range(4, 20), big ? 120 : R.range(30, 65), big ? 0x7d8fa6 : R.pick([0x8aa3b8, 0x93abbf, 0x86a0a8]), 7);
  }
  const g = new MeshBuilder();
  g.quad([-700, -0.3, 900], [900, -0.3, 900], [900, -0.3, -700], [-700, -0.3, -700], 0x83b56d);
  const grp = new THREE.Group();
  const mtn = new THREE.Mesh(B.build(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  const ground = new THREE.Mesh(g.build(), new THREE.MeshLambertMaterial({ vertexColors: true }));
  ground.receiveShadow = false;
  grp.add(mtn, ground);
  grp.name = 'backdrop';
  return grp;
}
