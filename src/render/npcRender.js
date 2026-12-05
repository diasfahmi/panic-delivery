// Draws the living city: cars, motorbikes, rival couriers, pedestrians and the rivals' roadside
// depots. Everything moving is an InstancedMesh (one draw call per part, tinted per instance), so
// ~70 NPCs cost about ten draw calls. Static depots are merged into two meshes.
import * as THREE from 'three';
import { MeshBuilder } from './meshBuilder.js';
import { SignAtlas } from './signAtlas.js';
import { COMPANIES } from '../npc/npcLines.js';

const CAR_COLORS = [0xf2f2f2, 0xb8bec6, 0x2d2f36, 0xc8423b, 0x3a6fb0, 0x2f9c8f, 0xf2c230, 0x7d5ba6];
const SHIRTS = [0xe76f51, 0x2a9d8f, 0xe9c46a, 0x8ab17d, 0x6d6875, 0xf4a261, 0x457b9d, 0xd62828];
const CLOTHES = [0xff8fa3, 0x8ecae6, 0xffd166, 0x95d5b2, 0xcdb4db, 0xf4a261, 0xbde0fe, 0xe07a5f];
const COMPANY = Object.fromEntries(COMPANIES.map((c) => [c.key, c]));
const hexCss = (h) => `#${h.toString(16).padStart(6, '0')}`;

function carGeometry() {
  const T = new MeshBuilder(), F = new MeshBuilder();
  T.box(0, 0.32, 0, 1.76, 0.62, 4.1, 0xffffff);           // body
  T.box(0, 0.94, -0.25, 1.52, 0.5, 2.1, 0xffffff);        // cabin
  F.box(0, 0.96, 0.82, 1.42, 0.42, 0.06, 0x2a3442);       // windscreen
  F.box(0, 0.96, -1.32, 1.42, 0.4, 0.06, 0x2a3442);       // rear window
  for (const s of [-1, 1]) {
    F.box(s * 0.77, 0.98, -0.25, 0.04, 0.36, 1.9, 0x2a3442); // side windows
    for (const z of [-1.3, 1.3]) F.box(s * 0.8, 0, z, 0.26, 0.6, 0.66, 0x1f1f22); // wheels
    F.box(s * 0.6, 0.62, 2.06, 0.38, 0.16, 0.04, 0xfff2b3);  // headlights
    F.box(s * 0.62, 0.62, -2.06, 0.34, 0.14, 0.04, 0xd94141); // tail lights
  }
  F.box(0, 0.28, 2.06, 1.8, 0.18, 0.1, 0x55595f);          // bumpers
  F.box(0, 0.28, -2.06, 1.8, 0.18, 0.1, 0x55595f);
  return [T.build(), F.build()];
}

function motoGeometry(withBox) {
  const T = new MeshBuilder(), F = new MeshBuilder();
  // scooter (fixed colours)
  F.box(0, 0.25, -0.15, 0.42, 0.22, 1.0, 0x3a3d44);
  F.box(0, 0.42, -0.45, 0.46, 0.36, 0.6, 0x3a3d44);
  F.box(0, 0.8, -0.35, 0.36, 0.12, 0.66, 0x222222);
  F.box(0, 0.25, 0.45, 0.48, 0.85, 0.16, 0x3a3d44);
  F.box(0, 1.05, 0.55, 0.68, 0.06, 0.06, 0x4b4f57);
  F.box(0, 0.95, 0.62, 0.22, 0.12, 0.06, 0xfff2b3);
  for (const z of [-0.55, 0.62]) F.box(0, 0, z, 0.14, 0.52, 0.52, 0x1f1f22);
  for (const s of [-1, 1]) {
    F.box(s * 0.15, 0.5, 0.05, 0.16, 0.42, 0.18, 0x34405a); // shins
    F.box(s * 0.15, 0.84, -0.16, 0.18, 0.16, 0.42, 0x34405a); // thighs
    F.box(s * 0.27, 1.1, 0.2, 0.12, 0.12, 0.46, 0xc68c5a);    // forearms
  }
  F.box(0, 1.36, -0.18, 0.14, 0.12, 0.14, 0xc68c5a);          // neck
  F.box(0, 1.53, 0.04, 0.3, 0.12, 0.08, 0x1b1b2a);            // visor
  if (withBox) F.box(0, 0.95, -0.85, 0.7, 0.07, 0.4, 0x4b4f57); // rear rack
  // tinted: jacket + helmet
  T.box(0, 0.92, -0.22, 0.46, 0.58, 0.3, 0xffffff);
  T.box(0, 1.24, -0.2, 0.48, 0.12, 0.32, 0xe0e0e0);
  for (const s of [-1, 1]) T.box(s * 0.25, 1.1, -0.08, 0.13, 0.28, 0.16, 0xffffff);
  T.blob(0, 1.6, -0.15, 0.24, 0xffffff, 0.25);
  return [T.build(), F.build()];
}

function pedGeometry() {
  const T = new MeshBuilder(), F = new MeshBuilder();
  for (const s of [-1, 1]) {
    F.box(s * 0.11, 0, 0, 0.15, 0.78, 0.17, 0x34405a);       // legs
    F.box(s * 0.11, 0, 0.03, 0.16, 0.08, 0.24, 0x222222);    // shoes
    T.box(s * 0.32, 0.82, 0, 0.12, 0.52, 0.14, 0xf0f0f0);    // sleeves/arms
    F.box(s * 0.32, 0.72, 0, 0.1, 0.12, 0.1, 0xc68c5a);      // hands
  }
  T.box(0, 0.78, 0, 0.48, 0.62, 0.26, 0xffffff);              // shirt
  F.box(0, 1.4, 0, 0.12, 0.1, 0.12, 0xc68c5a);
  F.blob(0, 1.65, 0, 0.19, 0xc68c5a, 0.21);                   // head
  F.blob(0, 1.75, -0.03, 0.2, 0x2b2420, 0.13);                // hair
  return [T.build(), F.build()];
}

/** A box whose four sides show the company label and whose top is plain (UV-mapped from the atlas). */
function labelBoxGeometry(w, h, d, side, plain) {
  const pos = [], nor = [], uv = [];
  const hx = w / 2, hz = d / 2;
  const quad = (a, b, c, e, n, r) => {
    for (const [p, u] of [[a, [r.u0, r.v0]], [b, [r.u1, r.v0]], [c, [r.u1, r.v1]], [a, [r.u0, r.v0]], [c, [r.u1, r.v1]], [e, [r.u0, r.v1]]]) { pos.push(...p); nor.push(...n); uv.push(...u); }
  };
  quad([hx, 0, -hz], [hx, 0, hz], [hx, h, hz], [hx, h, -hz], [1, 0, 0], side);
  quad([-hx, 0, hz], [-hx, 0, -hz], [-hx, h, -hz], [-hx, h, hz], [-1, 0, 0], side);
  quad([-hx, 0, -hz], [hx, 0, -hz], [hx, h, -hz], [-hx, h, -hz], [0, 0, -1], side); // back
  quad([hx, 0, hz], [-hx, 0, hz], [-hx, h, hz], [hx, h, hz], [0, 0, 1], plain);
  quad([-hx, h, hz], [-hx, h, -hz], [hx, h, -hz], [hx, h, hz], [0, 1, 0], plain);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

export function createNpcRenderer(scene, traffic, peds) {
  const root = new THREE.Group(); root.name = 'npcs';
  scene.add(root);
  const vmat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const atlas = new SignAtlas();
  const label = {};
  for (const c of COMPANIES) {
    label[c.key] = { side: atlas.get(c.short, c.css, hexCss(c.accent)), plain: atlas.get(' ', c.css, c.css), sign: atlas.get(c.name, c.css, hexCss(c.accent)) };
  }
  const tex = atlas.texture();
  const tmat = new THREE.MeshLambertMaterial({ map: tex });

  const inst = (geo, count, mat = vmat, shadow = true) => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
    m.count = 0; m.frustumCulled = false; m.castShadow = shadow;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(m);
    return m;
  };
  const V = traffic.vehicles, P = peds.peds;
  const cars = V.filter((v) => v.kind === 'car'), motos = V.filter((v) => v.kind !== 'car');
  const [carT, carF] = carGeometry();
  const carTint = inst(carT, cars.length), carFixed = inst(carF, cars.length);
  const [mT, mF] = motoGeometry(true);
  const motoTint = inst(mT, motos.length), motoFixed = inst(mF, motos.length);
  const boxes = {};
  for (const c of COMPANIES) boxes[c.key] = inst(labelBoxGeometry(0.66, 0.6, 0.56, label[c.key].side, label[c.key].plain), V.filter((v) => v.company === c.key).length, tmat);
  const [pT, pF] = pedGeometry();
  const pedTint = inst(pT, P.length, vmat, true), pedFixed = inst(pF, P.length, vmat, true);

  // Instance colours (set once: each NPC keeps its look).
  const col = new THREE.Color();
  cars.forEach((v, i) => carTint.setColorAt(i, col.setHex(CAR_COLORS[v.colorIndex % CAR_COLORS.length])));
  motos.forEach((v, i) => motoTint.setColorAt(i, col.setHex(v.company ? COMPANY[v.company].color : SHIRTS[v.colorIndex % SHIRTS.length])));
  P.forEach((p, i) => pedTint.setColorAt(i, col.setHex(CLOTHES[p.look % CLOTHES.length])));
  for (const m of [carTint, motoTint, pedTint]) if (m.instanceColor) m.instanceColor.needsUpdate = true;

  // ---- depots: kiosk + canopy + parcels, and a sign facing the road
  const DB = new MeshBuilder();
  const signPos = [], signUv = [], signNor = [];
  for (const c of COMPANIES) {
    const d = traffic.depots[c.key];
    if (!d || !d.booth) continue;
    const { x, z, face } = d.booth, cs = Math.cos(face), sn = Math.sin(face);
    const L = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs]; // booth frame: +z faces the road
    const kbox = (lx, lz, y0, sx, sy, sz, color) => { const [px, pz] = L(lx, lz); DB.box(px, y0, pz, sx, sy, sz, color, face); };
    kbox(0, -0.4, 0, 2.4, 1.0, 1.0, c.color);                                   // counter
    kbox(0, -0.4, 1.0, 2.5, 0.06, 1.1, c.accent);                               // counter top
    for (const k of [-1, 1]) kbox(k * 1.15, -0.4, 1.06, 0.08, 1.4, 0.08, 0x4b4f57); // posts
    kbox(0, -0.3, 2.46, 2.9, 0.12, 1.6, c.color);                               // canopy
    kbox(-0.6, -0.4, 1.06, 0.5, 0.4, 0.4, 0xc9a26b);                            // parcels waiting
    kbox(-0.15, -0.45, 1.06, 0.36, 0.3, 0.34, 0xb08850);
    kbox(0.5, -0.35, 1.06, 0.42, 0.52, 0.3, 0xd8b27a);
    // sign board above the canopy (both sides)
    const r = label[c.key].sign, w = 3.6, h = w / r.aspect, y0 = 2.56;
    const [ax, az] = L(-w / 2, 0.45), [bx, bz] = L(w / 2, 0.45);
    for (const [p0, p1, u0, u1, n] of [[[ax, az], [bx, bz], r.u0, r.u1, 1], [[bx, bz], [ax, az], r.u0, r.u1, -1]]) {
      const v = [[p0[0], y0, p0[1], u0, r.v0], [p1[0], y0, p1[1], u1, r.v0], [p1[0], y0 + h, p1[1], u1, r.v1], [p0[0], y0 + h, p0[1], u0, r.v1]];
      for (const k of [0, 1, 2, 0, 2, 3]) { signPos.push(v[k][0], v[k][1], v[k][2]); signUv.push(v[k][3], v[k][4]); signNor.push(sn * n, 0, cs * n); }
    }
  }
  if (DB.triangles) { const m = new THREE.Mesh(DB.build(), vmat); m.castShadow = true; m.receiveShadow = true; root.add(m); }
  if (signPos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(signPos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(signNor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(signUv, 2));
    g.computeBoundingSphere();
    root.add(new THREE.Mesh(g, tmat));
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), s = new THREE.Vector3(), base = new THREE.Vector3();
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerpAng = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
  let t = 0;
  return {
    root,
    update(dt, alpha = 1) {
      t += dt;
      let ci = 0, mi = 0;
      const bi = Object.fromEntries(COMPANIES.map((c) => [c.key, 0]));
      for (const v of V) {
        const x = lerp(v.px ?? v.x, v.x, alpha), z = lerp(v.pz ?? v.z, v.z, alpha), h = lerpAng(v.ph ?? v.heading, v.heading, alpha);
        const wobble = v.stun > 0 ? Math.sin(t * 22) * 0.12 * v.stun : 0;
        if (v.kind === 'car') {
          const van = v.id % 4 === 0;
          e.set(0, h + wobble * 0.3, wobble * 0.3); q.setFromEuler(e);
          p.set(x, 0.05, z); s.set(1, van ? 1.28 : 1, van ? 1.06 : 1); // every 4th car is a taller van
          m4.compose(p, q, s);
          carTint.setMatrixAt(ci, m4); carFixed.setMatrixAt(ci, m4); ci++;
        } else {
          const lean = Math.max(-0.45, Math.min(0.45, -v.yaw * v.speed * 0.06)) + wobble;
          e.set(0, h, lean); q.setFromEuler(e);
          p.set(x, 0.3, z); s.set(1, 1, 1);
          m4.compose(p, q, s);
          motoTint.setMatrixAt(mi, m4); motoFixed.setMatrixAt(mi, m4); mi++;
          if (v.company) {
            // the box rides on the rack: offset in the bike's frame (leaning with it)
            p.set(0, 0.98, -0.85).applyQuaternion(q).add(base.set(x, 0.3, z));
            m4.compose(p, q, s);
            boxes[v.company].setMatrixAt(bi[v.company]++, m4);
          }
        }
      }
      carTint.count = carFixed.count = ci; motoTint.count = motoFixed.count = mi;
      for (const c of COMPANIES) { boxes[c.key].count = bi[c.key]; boxes[c.key].instanceMatrix.needsUpdate = true; }
      for (const m of [carTint, carFixed, motoTint, motoFixed]) m.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < P.length; i++) {
        const d = P[i];
        const x = lerp(d.px ?? d.x, d.x, alpha), z = lerp(d.pz ?? d.z, d.z, alpha);
        const sc = d.kid ? 0.68 : 1;
        if (d.down) {
          const k = Math.min(1, (2.8 - d.timer) * 6); // falls fast, lies there
          e.set(Math.PI / 2 * k * 0.95, d.fallDir, 0);
          p.set(x, 0.12 * k, z);
        } else {
          const bob = d.moving ? Math.abs(Math.sin(d.step * Math.PI)) * 0.06 : 0;
          const sway = d.moving ? Math.sin(d.step * Math.PI) * 0.06 : Math.sin(t * 1.3 + d.id) * 0.03;
          e.set(d.state === 'dodge' ? -0.3 : 0, d.heading, sway);
          p.set(x, bob + (d.state === 'dodge' ? 0.15 : 0), z);
        }
        q.setFromEuler(e); s.set(sc, sc, sc);
        m4.compose(p, q, s);
        pedTint.setMatrixAt(i, m4); pedFixed.setMatrixAt(i, m4);
      }
      pedTint.count = pedFixed.count = P.length;
      pedTint.instanceMatrix.needsUpdate = true; pedFixed.instanceMatrix.needsUpdate = true;
    },
  };
}
