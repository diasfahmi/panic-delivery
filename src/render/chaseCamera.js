// Third-person chase camera: trails behind the bike, swings with the heading, widens FOV with speed,
// pulls in (and up) when a building gets in the way, and shakes on impacts.
import * as THREE from 'three';
import { clamp, damp, lerpAngle } from '../core/math.js';

export class ChaseCamera {
  constructor(camera, collision) {
    this.cam = camera;
    this.col = collision;
    this.yaw = 0;
    this.shake = 0;
    this.shakeScale = 1;
    this.fov = 64;
    this.t = 0;
    this.look = new THREE.Vector3();
    this.want = new THREE.Vector3();
  }

  addShake(v) { this.shake = Math.min(1.5, this.shake + v); }

  snap(s) {
    this.yaw = s.heading;
    this.update(s, 1, true);
  }

  update(s, dt, snap = false) {
    this.t += dt;
    const speed = s.speed || 0;
    const sp = clamp(speed / 16, 0, 1.4);
    // Follow the heading; slower swing at low speed so wiggling in place doesn't spin the view.
    const rate = snap ? 1 : damp(1.5 + 3 * Math.min(1, sp), dt);
    this.yaw = lerpAngle(this.yaw, s.heading, rate);
    const dist = 5.4 + 1.8 * Math.min(1, sp);
    const height = 2.85 + 0.5 * Math.min(1, sp);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    // Keep out of buildings: try the normal arm, then shorter + higher ones (over the rooftops in
    // narrow kampung alleys); if all are blocked, stop just before the wall.
    let wx = 0, wy = 0, wz = 0, found = false;
    for (const [dk, hk] of [[1, 0], [0.8, 1.6], [0.62, 3.6], [0.5, 6.2]]) {
      const d = dist * dk;
      wx = s.x - fx * d; wz = s.z - fz * d; wy = (s.gy || 0) + height + hk;
      // Both the rider's head and the bike body must be visible, or a roof edge can hide the bike.
      if (this.col.segmentClear(s.x, 1.7, s.z, wx, wy, wz) >= 1 && this.col.segmentClear(s.x, 0.5, s.z, wx, wy, wz) >= 1) { found = true; break; }
    }
    if (!found) {
      const clear = this.col.segmentClear(s.x, 1.7, s.z, s.x - fx * dist, (s.gy || 0) + height, s.z - fz * dist);
      const d = Math.max(0.7, dist * clear - 0.4);
      wx = s.x - fx * d; wz = s.z - fz * d; wy = (s.gy || 0) + height + 0.6;
    }
    this.want.set(wx, wy, wz);
    if (snap) this.cam.position.copy(this.want); else this.cam.position.lerp(this.want, damp(9, dt));
    // Look a little ahead of the bike.
    const ahead = 2.2 + 2.5 * Math.min(1, sp);
    this.look.set(s.x + Math.sin(s.heading) * ahead, (s.gy || 0) + 1.2 + s.y * 0.5, s.z + Math.cos(s.heading) * ahead);
    // Impact shake.
    if (this.shake > 0.001) {
      const k = this.shake * this.shakeScale * 0.35;
      this.cam.position.x += Math.sin(this.t * 53) * k; this.cam.position.y += Math.sin(this.t * 61 + 1) * k * 0.7; this.cam.position.z += Math.cos(this.t * 47) * k;
      this.shake *= Math.exp(-7 * dt);
    }
    this.cam.lookAt(this.look);
    const fov = 62 + 9 * Math.min(1, sp) + (s.boosting ? 7 : 0);
    this.fov += (fov - this.fov) * (snap ? 1 : damp(4, dt));
    if (Math.abs(this.cam.fov - this.fov) > 0.05) { this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); }
  }
}
