// Full-screen city map (M): the plan drawn once to an offscreen canvas, plus the player arrow.
import { G, N, AREA_INFO, AREA } from '../world/cityPlan.js';

const COLORS = {
  [G.LOT]: '#d8c7a3', [G.ROAD]: '#4a4f5b', [G.STREET]: '#6b707c', [G.ALLEY]: '#9e978a',
  [G.SIDEWALK]: '#cfc6b5', [G.PLAZA]: '#e3d9c6', [G.GRASS]: '#8fcf7c', [G.DIRT]: '#b89a6e',
};
const BUILDING = { hub: '#6c4ab6', stalls: '#e76f51', ruko: '#c9a27e', tower: '#8aa1b8', mall: '#e9c46a', house: '#c98a6b', house2: '#b97a5b', warung: '#2a9d8f', musholla: '#2e9e6a' };

export function drawCityMap(plan, px = 640) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = px;
  const g = cv.getContext('2d');
  const s = px / plan.SIZE;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    g.fillStyle = COLORS[plan.ground[r * N + c]] || '#ccc';
    g.fillRect(c * plan.TILE * s, r * plan.TILE * s, plan.TILE * s + 0.5, plan.TILE * s + 0.5);
  }
  for (const b of plan.buildings) {
    g.fillStyle = BUILDING[b.kind] || '#999';
    g.fillRect(b.minX * s + 0.6, b.minZ * s + 0.6, b.w * s - 1.2, b.d * s - 1.2);
  }
  g.fillStyle = '#f2c230';
  for (const q of plan.bumps) g.fillRect(q.minX * s, q.minZ * s, Math.max(2, (q.maxX - q.minX) * s), Math.max(2, (q.maxZ - q.minZ) * s));
  // Area labels.
  const labels = [[AREA.MARKET, 64, 34], [AREA.DOWNTOWN, 190, 66], [AREA.KAMPUNG, 64, 206], [AREA.HUB, 160, 150], [AREA.RESIDENTIAL, 210, 236]];
  g.font = `900 ${Math.round(px / 36)}px "Trebuchet MS", sans-serif`;
  g.textAlign = 'center';
  for (const [a, x, z] of labels) {
    const t = AREA_INFO[a].name.toUpperCase();
    g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.strokeText(t, x * s, z * s);
    g.fillStyle = '#2b2140'; g.fillText(t, x * s, z * s);
  }
  return cv;
}

export function drawMapFrame(ctx, base, plan, bike, marks = []) {
  const W = ctx.canvas.width;
  ctx.clearRect(0, 0, W, W);
  ctx.drawImage(base, 0, 0, W, W);
  const s = W / plan.SIZE, x = bike.x * s, y = bike.z * s;
  for (const m of marks) pin(ctx, m.x * s, m.z * s, m.color, m.label, W / 64, m.tracked);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-bike.heading + Math.PI); // heading 0 = +z = down on the map
  ctx.fillStyle = '#ff4d6d'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, -W / 45); ctx.lineTo(W / 70, W / 70); ctx.lineTo(0, W / 140); ctx.lineTo(-W / 70, W / 70); ctx.closePath();
  ctx.stroke(); ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.arc(x, y, W / 28, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,77,109,0.6)'; ctx.lineWidth = 2; ctx.stroke();
}

/** A map pin: coloured circle with a 1-2 character label. */
function pin(ctx, x, y, color, label, r, big) {
  const R = big ? r * 1.35 : r;
  ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2);
  ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = Math.max(2, R / 4); ctx.strokeStyle = '#2b2140'; ctx.stroke();
  if (label) {
    ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.round(R * 1.1)}px "Trebuchet MS", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + 1);
  }
}

/**
 * Round, heading-up minimap around the bike. marks: [{ x, z, color, label, tracked }]. Marks outside
 * the view are pinned to the rim, pointing the way.
 */
export function drawMinimap(ctx, base, plan, bike, marks = [], metres = 70) {
  const W = ctx.canvas.width, C = W / 2, R = C - 3, s = R / metres, ms = base.width / plan.SIZE;
  ctx.clearRect(0, 0, W, W);
  ctx.save();
  ctx.beginPath(); ctx.arc(C, C, R, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#83b56d'; ctx.fillRect(0, 0, W, W);
  ctx.translate(C, C);
  ctx.rotate(bike.heading - Math.PI);
  ctx.drawImage(base, -bike.x * s, -bike.z * s, plan.SIZE * s, plan.SIZE * s);
  ctx.restore();
  const cos = Math.cos(bike.heading - Math.PI), sin = Math.sin(bike.heading - Math.PI);
  for (const m of marks) {
    const dx = (m.x - bike.x) * s, dz = (m.z - bike.z) * s;
    let px = dx * cos - dz * sin, py = dx * sin + dz * cos;
    const d = Math.hypot(px, py), edge = R - W * 0.07;
    if (d > edge) { px *= edge / d; py *= edge / d; }
    pin(ctx, C + px, C + py, m.color, m.label, W * (m.tracked ? 0.055 : 0.042), false);
  }
  // Player arrow (always up).
  ctx.save(); ctx.translate(C, C);
  ctx.fillStyle = '#ff4d6d'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -W * 0.07); ctx.lineTo(W * 0.05, W * 0.05); ctx.lineTo(0, W * 0.025); ctx.lineTo(-W * 0.05, W * 0.05); ctx.closePath();
  ctx.stroke(); ctx.fill(); ctx.restore();
  ctx.beginPath(); ctx.arc(C, C, R, 0, Math.PI * 2); ctx.lineWidth = 3; ctx.strokeStyle = '#2b2140'; ctx.stroke();
  // North ("U" for utara) on the rim: world -z through the same rotation.
  const nX = C + sin * (R - W * 0.06), nY = C - cos * (R - W * 0.06);
  ctx.fillStyle = '#2b2140'; ctx.font = `900 ${Math.round(W * 0.08)}px "Trebuchet MS", sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('U', nX, nY);
}
