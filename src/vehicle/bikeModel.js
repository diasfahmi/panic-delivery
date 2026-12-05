// Player scooter + courier rider, built from low-poly boxes. Local frame: facing +z, y up.
import * as THREE from 'three';
import { MeshBuilder } from '../render/meshBuilder.js';

const C = {
  body: 0xff8c42, trim: 0x6c4ab6, seat: 0x2b2b2b, metal: 0x4b4f57, tyre: 0x1f1f22, light: 0xfff2b3,
  jacket: 0xff8c42, jacketDark: 0xd96f2a, pants: 0x34405a, skin: 0xc68c5a, helmet: 0x6c4ab6, visor: 0x1b1b2a, shoe: 0x222222,
  box: 0x6c4ab6, boxStripe: 0xffbe0b,
};

export function createBikeModel() {
  const root = new THREE.Group(); root.name = 'player';
  const lean = new THREE.Group(); root.add(lean);
  const pitch = new THREE.Group(); pitch.position.y = 0.35; lean.add(pitch);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });

  const B = new MeshBuilder();
  const y = -0.35; // pitch pivot offset
  // Scooter
  B.box(0, y + 0.25, -0.2, 0.44, 0.22, 1.05, C.body);            // floor deck
  B.box(0, y + 0.42, -0.5, 0.48, 0.38, 0.62, C.body);            // rear body
  B.box(0, y + 0.42, -0.5, 0.5, 0.08, 0.64, C.trim);             // trim stripe
  B.box(0, y + 0.8, -0.38, 0.38, 0.14, 0.7, C.seat);             // seat
  B.box(0, y + 0.95, -0.86, 0.7, 0.07, 0.42, C.metal);           // rear rack
  B.box(0, y + 1.02, -0.86, 0.66, 0.6, 0.56, C.box);             // delivery box
  B.box(0, y + 1.22, -0.86, 0.67, 0.12, 0.57, C.boxStripe);
  B.box(0, y + 0.3, -0.92, 0.3, 0.12, 0.12, 0xd94141);           // tail light
  B.box(0, y + 0.25, 0.42, 0.5, 0.9, 0.18, C.body);              // leg shield
  // Rider
  for (const s of [-1, 1]) {
    B.box(s * 0.16, y + 0.4, 0.12, 0.14, 0.1, 0.32, C.shoe);      // feet on the deck
    B.box(s * 0.15, y + 0.5, 0.0, 0.16, 0.42, 0.18, C.pants);     // shins
    B.box(s * 0.15, y + 0.85, -0.18, 0.18, 0.16, 0.42, C.pants);  // thighs
    B.box(s * 0.27, y + 1.12, 0.12, 0.12, 0.12, 0.5, C.jacketDark); // forearms towards the bars
    B.box(s * 0.25, y + 1.35, -0.12, 0.13, 0.26, 0.14, C.jacket); // upper arms
  }
  B.box(0, y + 0.92, -0.25, 0.46, 0.58, 0.3, C.jacket);           // torso
  B.box(0, y + 1.25, -0.22, 0.48, 0.12, 0.32, C.jacketDark);      // shoulders
  B.box(0, y + 1.36, -0.2, 0.14, 0.12, 0.14, C.skin);             // neck
  B.blob(0, y + 1.62, -0.17, 0.24, C.helmet, 0.25);               // helmet
  B.box(0, y + 1.55, 0.02, 0.32, 0.13, 0.08, C.visor);            // visor
  const body = new THREE.Mesh(B.build(), mat);
  pitch.add(body);

  // Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.16, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  const tyre = new THREE.MeshLambertMaterial({ color: C.tyre });
  const rear = new THREE.Mesh(wheelGeo, tyre); rear.position.set(0, -0.08, -0.55); pitch.add(rear);
  // Steering: fork + handlebar + headlight + front wheel
  const fork = new THREE.Group(); fork.position.set(0, 0, 0.55); pitch.add(fork);
  const F = new MeshBuilder();
  F.box(0, -0.08, 0.04, 0.08, 0.95, 0.08, C.metal);
  F.box(0, 0.78, -0.02, 0.72, 0.06, 0.06, C.metal);
  F.box(0, 0.62, 0.06, 0.3, 0.22, 0.16, C.body);
  F.box(0, 0.66, 0.13, 0.18, 0.1, 0.04, C.light);
  for (const s of [-1, 1]) F.box(s * 0.36, 0.76, -0.02, 0.1, 0.1, 0.1, C.tyre); // grips
  fork.add(new THREE.Mesh(F.build(), mat));
  const front = new THREE.Mesh(wheelGeo, tyre); front.position.set(0, -0.08, 0.05); fork.add(front);

  for (const m of [body, rear, front, fork.children[0]]) m.castShadow = true;

  // Soft blob shadow (used when real shadows are off).
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d'), grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.3), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.02; blob.renderOrder = 1;
  root.add(blob);

  // Cargo stacked on top of the courier box (rebuilt only when the load changes).
  const cargo = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  cargo.castShadow = true;
  pitch.add(cargo);
  const CARGO_SIZE = {
    regular: [0.5, 0.34, 0.45], fragile: [0.44, 0.34, 0.4], heavy: [0.62, 0.38, 0.5], oversized: [0.95, 0.8, 0.85], cod: [0.44, 0.3, 0.4], special: [0.5, 0.42, 0.5],
  };

  return {
    root, blob, cargo,
    /** Show the packages on board: [{ type, hex }]. */
    setCargo(items) {
      const M = new MeshBuilder();
      let top = y + 1.32;
      items.forEach((it, i) => {
        const [sx, sy, sz] = CARGO_SIZE[it.type] || CARGO_SIZE.regular;
        const ox = (i % 2 ? 0.04 : -0.04), rot = (i % 2 ? 0.12 : -0.08);
        M.box(ox, top, -0.86, sx, sy, sz, it.hex, rot);
        M.box(ox, top + sy * 0.45, -0.86, sx + 0.02, sy * 0.12, sz * 0.25, it.type === 'fragile' ? 0xffffff : 0xc8955a, rot); // tape
        top += sy;
      });
      cargo.geometry.dispose();
      cargo.geometry = items.length ? M.build() : new THREE.BufferGeometry();
    },
    /** Copy simulation state (already interpolated) onto the model. */
    sync(s, groundY = 0) {
      root.position.set(s.x, groundY + s.y, s.z);
      root.rotation.y = s.heading;
      lean.rotation.z = s.lean;
      pitch.rotation.x = s.pitch;
      fork.rotation.y = -s.steer * 0.42; // steer right = towards -x
      rear.rotation.x = s.wheelAngle; front.rotation.x = s.wheelAngle;
      blob.position.y = 0.02 - s.y;
      blob.material.opacity = Math.max(0.2, 1 - s.y * 0.8);
    },
  };
}
