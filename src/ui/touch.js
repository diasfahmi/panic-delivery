// On-screen controls for phones/tablets: a steering pad on the left (drag left/right), pedals and
// buttons on the right. Multi-touch: every finger is tracked by pointerId.
import { ID } from '../core/i18n.js';

export function createTouchControls(root, input, audio) {
  const el = document.createElement('div');
  el.id = 'touch';
  el.innerHTML = `
    <div class="t-steer" data-steer><div class="t-track"><div class="t-knob"></div></div><span>◀ BELOK ▶</span></div>
    <div class="t-right">
      <button class="t-btn t-small" data-hold="handbrake">${ID.touchBtn.drift}</button>
      <button class="t-btn t-small" data-act="horn">${ID.touchBtn.horn}</button>
      <button class="t-btn t-boost" data-hold="boost">${ID.touchBtn.boost}</button>
      <button class="t-btn t-brake" data-hold="brake">${ID.touchBtn.rem}</button>
      <button class="t-btn t-gas" data-hold="throttle">${ID.touchBtn.gas}</button>
    </div>
    <div class="t-top">
      <button class="t-btn t-mini" data-act="interact">${ID.touchBtn.act}</button>
      <button class="t-btn t-mini" data-act="map">${ID.touchBtn.map}</button>
      <button class="t-btn t-mini" data-act="pause">II</button>
    </div>`;
  root.appendChild(el);

  const t = input.touch;
  const capture = (node, id) => { try { node.setPointerCapture(id); } catch (err) { /* some browsers refuse capture; holding still works */ } };
  const holds = new Map(); // pointerId -> name
  const setHold = (name, on) => {
    if (name === 'throttle') t.throttle = on ? 1 : 0;
    else if (name === 'brake') t.brake = on ? 1 : 0;
    else t[name] = on;
  };
  el.querySelectorAll('[data-hold]').forEach((b) => {
    const name = b.dataset.hold;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); audio.unlock(); input.lastDevice = 'touch';
      capture(b, e.pointerId); holds.set(e.pointerId, name); setHold(name, true); b.classList.add('on');
    });
    const up = (e) => { if (holds.get(e.pointerId) === name) { holds.delete(e.pointerId); if (![...holds.values()].includes(name)) { setHold(name, false); b.classList.remove('on'); } } };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
  });
  el.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('pointerdown', (e) => {
    e.preventDefault(); audio.unlock(); input.lastDevice = 'touch'; input.fire(b.dataset.act); b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 120);
  }));

  // Steering pad: horizontal offset from where the finger landed.
  const pad = el.querySelector('[data-steer]'), knob = el.querySelector('.t-knob');
  let steerId = null, x0 = 0;
  const range = () => Math.max(45, pad.clientWidth * 0.22);
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault(); audio.unlock(); input.lastDevice = 'touch';
    if (steerId !== null) return;
    steerId = e.pointerId; x0 = e.clientX; capture(pad, e.pointerId); pad.classList.add('on');
  });
  pad.addEventListener('pointermove', (e) => {
    if (e.pointerId !== steerId) return;
    const v = Math.max(-1, Math.min(1, (e.clientX - x0) / range()));
    t.steer = Math.sign(v) * Math.min(1, Math.abs(v) * 1.15); // a bit of extra sensitivity near full lock
    knob.style.transform = `translateX(${v * 100}%)`;
  });
  const release = (e) => { if (e.pointerId !== steerId) return; steerId = null; t.steer = 0; knob.style.transform = ''; pad.classList.remove('on'); };
  pad.addEventListener('pointerup', release); pad.addEventListener('pointercancel', release); pad.addEventListener('lostpointercapture', release);
  // No long-press menus / scrolling on the controls.
  el.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    el,
    setVisible(v) { el.classList.toggle('hidden', !v); if (!v) { holds.clear(); steerId = null; input.clear(); } },
  };
}

export const isTouchDevice = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
