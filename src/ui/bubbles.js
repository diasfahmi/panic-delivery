// Speech bubbles over NPC heads: a small pool of DOM elements, placed every frame by projecting
// the speaker's world position. Hidden when the speaker is behind the camera or far away.
import * as THREE from 'three';

const POOL = 6, LIFE = 2.6, MAX_DIST = 55;

export function createBubbles(container) {
  const layer = document.createElement('div');
  layer.id = 'bubbles'; layer.setAttribute('aria-live', 'polite');
  container.append(layer);
  const items = [];
  for (let i = 0; i < POOL; i++) {
    const el = document.createElement('div');
    el.className = 'npc-say hidden';
    layer.append(el);
    items.push({ el, who: null, text: '', t: 0, h: 2 });
  }
  const v = new THREE.Vector3();
  return {
    layer,
    /** who: any object with live x/z (an NPC). opts: { h (head height), color (CSS border), cls } */
    say(who, text, opts = {}) {
      if (!text || !who) return;
      let it = items.find((b) => b.who === who) || items.find((b) => b.t <= 0) || items.reduce((a, b) => (a.t < b.t ? a : b));
      it.who = who; it.text = text; it.t = opts.life || LIFE; it.h = opts.h || 2.1;
      it.el.textContent = text;
      it.el.className = `npc-say hidden${opts.cls ? ` ${opts.cls}` : ''}`; // shown by update() once placed
      it.el.style.borderColor = opts.color || '';
      it.el.style.setProperty('--tail', opts.color || '#2b2140');
    },
    active() { return items.filter((b) => b.t > 0).map((b) => b.text); },
    update(dt, camera, w, h) {
      for (const b of items) {
        if (b.t <= 0) continue;
        b.t -= dt;
        v.set(b.who.x, b.h, b.who.z);
        const d = v.distanceTo(camera.position);
        v.project(camera);
        const show = b.t > 0 && v.z < 1 && d < MAX_DIST && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
        b.el.classList.toggle('hidden', !show);
        if (!show) continue;
        const sx = (v.x * 0.5 + 0.5) * w, sy = (-v.y * 0.5 + 0.5) * h;
        const scale = Math.max(0.7, Math.min(1.1, 14 / Math.max(d, 1)));
        b.el.style.transform = `translate(-50%, -100%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) scale(${scale.toFixed(2)})`;
        b.el.style.opacity = String(Math.min(1, b.t * 3));
      }
    },
    clear() { for (const b of items) { b.t = 0; b.el.classList.add('hidden'); } },
  };
}
