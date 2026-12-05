// Renderer, scene, lights and graphics-quality presets.
import * as THREE from 'three';

export const QUALITY = {
  low: { pixelRatio: 0.8, shadows: false, fog: [45, 125] },
  medium: { pixelRatio: 1.25, shadows: false, fog: [60, 165] },
  high: { pixelRatio: 2, shadows: true, shadowSize: 2048, fog: [70, 195] },
};
const SKY = 0xaedcf2;

export function createScene(canvas, { antialias = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias, powerPreference: 'high-performance', stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = true;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 70, 195);

  const camera = new THREE.PerspectiveCamera(64, 16 / 9, 0.1, 700);
  const hemi = new THREE.HemisphereLight(0xe3f3ff, 0x9c8a66, 1.7);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.1);
  sun.position.set(40, 80, 25);
  const S = sun.shadow;
  S.camera.left = -42; S.camera.right = 42; S.camera.top = 42; S.camera.bottom = -42;
  S.camera.near = 1; S.camera.far = 220;
  S.bias = -0.0006; S.normalBias = 0.04;
  scene.add(sun, sun.target);

  const ctx = {
    renderer, scene, camera, sun, hemi, quality: null,
    setQuality(name) {
      const q = QUALITY[name] || QUALITY.medium;
      this.quality = name;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
      const wasShadows = renderer.shadowMap.enabled;
      renderer.shadowMap.enabled = q.shadows;
      sun.castShadow = q.shadows;
      if (q.shadows) { S.mapSize.set(q.shadowSize, q.shadowSize); if (S.map) { S.map.dispose(); S.map = null; } }
      scene.fog.near = q.fog[0]; scene.fog.far = q.fog[1];
      if (wasShadows !== q.shadows) scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
      this.resize();
    },
    resize() {
      const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
    /** Keep the shadow camera around the player. */
    follow(x, z) {
      sun.target.position.set(x, 0, z);
      sun.position.set(x + 40, 80, z + 25);
    },
  };
  return ctx;
}
