// Navigation and delivery markers: a light-pillar beacon at the current target, a floating arrow
// above the rider pointing at it, and the customer standing at the door. A handful of meshes,
// all reused (never re-created per frame).
import * as THREE from 'three';
import { MeshBuilder } from './meshBuilder.js';

const KIND_COLOR = { board: 0x06d6a0, pickup: 0xffbe0b, drop: 0xff4d6d };

export function createMarkers(scene) {
  const root = new THREE.Group(); root.name = 'markers';
  scene.add(root);

  // ---- beacon: glowing pillar + ground ring + spinning diamond
  const beacon = new THREE.Group();
  const pillarMat = new THREE.MeshBasicMaterial({ color: 0xff4d6d, transparent: true, opacity: 0.32, depthWrite: false, fog: false });
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.4, 60, 12, 1, true), pillarMat);
  pillar.position.y = 30; pillar.renderOrder = 2;
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xff4d6d, transparent: true, opacity: 0.65, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.5, 2.8, 40), ringMat);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; ring.renderOrder = 2;
  const gemMat = new THREE.MeshLambertMaterial({ color: 0xff4d6d, emissive: 0x551122 });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.7), gemMat);
  gem.position.y = 4;
  beacon.add(pillar, ring, gem);
  root.add(beacon);

  // ---- arrow over the rider: a solid (extruded) chevron, so it reads from the low chase camera
  const AB = new MeshBuilder();
  const outline = [[0, 1.15], [0.8, 0.05], [0.3, 0.05], [0.3, -0.75], [-0.3, -0.75], [-0.3, 0.05], [-0.8, 0.05]];
  const H = 0.28, top = (p) => [p[0], H, p[1]], bot = (p) => [p[0], 0, p[1]];
  const head = [outline[0], outline[1], outline[6]], shaft = [outline[2], outline[3], outline[4], outline[5]];
  for (const [f, col] of [[top, 0xffffff], [bot, 0xbbbbbb]]) { // both windings: always visible, cheap
    AB.tri(f(head[0]), f(head[1]), f(head[2]), col); AB.tri(f(head[0]), f(head[2]), f(head[1]), col);
    AB.quad(f(shaft[0]), f(shaft[1]), f(shaft[2]), f(shaft[3]), col); AB.quad(f(shaft[3]), f(shaft[2]), f(shaft[1]), f(shaft[0]), col);
  }
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    AB.quad(bot(a), bot(b), top(b), top(a), 0xd8d8d8);
    AB.quad(top(a), top(b), bot(b), bot(a), 0xd8d8d8);
  }
  const arrowMat = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xff4d6d, emissive: 0x330a14 });
  const arrowMesh = new THREE.Mesh(AB.build(), arrowMat);
  arrowMesh.rotation.x = -0.32; // a little nose-up, facing the camera behind
  const arrow = new THREE.Group();
  arrow.add(arrowMesh);
  root.add(arrow);

  // ---- customer at the door
  const CB = new MeshBuilder();
  CB.box(-0.12, 0, 0, 0.16, 0.8, 0.18, 0x34405a); CB.box(0.12, 0, 0, 0.16, 0.8, 0.18, 0x34405a); // legs
  CB.box(0, 0.8, 0, 0.5, 0.62, 0.28, 0xffffff);                                                 // shirt (tinted)
  CB.box(-0.33, 0.85, 0, 0.13, 0.55, 0.15, 0xffffff); CB.box(0.33, 0.85, 0, 0.13, 0.55, 0.15, 0xffffff);
  CB.box(0, 1.42, 0, 0.12, 0.1, 0.12, 0xc68c5a);
  CB.blob(0, 1.68, 0, 0.2, 0xc68c5a, 0.22);
  CB.blob(0, 1.78, -0.03, 0.21, 0x2b2420, 0.14);                                                 // hair
  const custMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const customer = new THREE.Mesh(CB.build(), custMat);
  customer.castShadow = true;
  // Shirt colour: tint via a per-instance colour on a second material would cost a draw call;
  // instead the whole figure is multiplied by a light tint (skin stays readable).
  root.add(customer);
  customer.visible = false;

  let t = 0, customerKey = null;
  return {
    root,
    /**
     * target: { kind, x, z, color? } or null. bike: interpolated view state. custAt: { x, z, faceX, faceZ, key, tint } or null.
     */
    update(dt, target, bike, custAt, gy = 0) {
      t += dt;
      beacon.visible = !!target;
      arrow.visible = !!target;
      if (target) {
        const col = target.color ?? KIND_COLOR[target.kind] ?? 0xff4d6d;
        pillarMat.color.setHex(col); ringMat.color.setHex(col); gemMat.color.setHex(col);
        arrowMat.color.setHex(KIND_COLOR[target.kind] ?? 0xff4d6d); // fixed bright colour: readable on any ground
        beacon.position.set(target.x, 0, target.z);
        gem.rotation.y = t * 2; gem.position.y = 4 + Math.sin(t * 3) * 0.3;
        const s = 1 + Math.sin(t * 4) * 0.06; ring.scale.set(s, s, s);
        // Close to the target: the pillar fades so it doesn't block the view.
        const d = Math.hypot(target.x - bike.x, target.z - bike.z);
        pillarMat.opacity = Math.min(0.32, 0.06 + d / 120);
        pillar.visible = gem.visible = d > 12; // up close only the ground ring stays (no wall of light in your face)
        // Arrow: hovers over the rider, points at the target, hides when you're there.
        arrow.visible = d > 9;
        // Hover just ahead of the rider so the chase camera looks down onto it.
        arrow.position.set(bike.x + Math.sin(bike.heading) * 1.6, gy + 2.35 + Math.sin(t * 4) * 0.08, bike.z + Math.cos(bike.heading) * 1.6);
        arrow.rotation.y = Math.atan2(target.x - bike.x, target.z - bike.z);
      }
      customer.visible = !!custAt;
      if (custAt) {
        if (custAt.key !== customerKey) { customerKey = custAt.key; custMat.color.setHex(custAt.tint || 0xffffff); }
        customer.position.set(custAt.x, Math.abs(Math.sin(t * 5)) * 0.06, custAt.z);
        customer.rotation.y = Math.atan2(bike.x - custAt.x, bike.z - custAt.z);
      }
    },
    get arrow() { return arrow; },
    get beacon() { return beacon; },
    get customer() { return customer; },
  };
}
