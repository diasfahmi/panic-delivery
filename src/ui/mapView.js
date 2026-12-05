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

export function drawMapFrame(ctx, base, plan, bike) {
  const W = ctx.canvas.width;
  ctx.clearRect(0, 0, W, W);
  ctx.drawImage(base, 0, 0, W, W);
  const s = W / plan.SIZE, x = bike.x * s, y = bike.z * s;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-bike.heading + Math.PI); // heading 0 = +z = down on the map
  ctx.fillStyle = '#ff4d6d'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, -W / 45); ctx.lineTo(W / 70, W / 70); ctx.lineTo(0, W / 140); ctx.lineTo(-W / 70, W / 70); ctx.closePath();
  ctx.stroke(); ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.arc(x, y, W / 28, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,77,109,0.6)'; ctx.lineWidth = 2; ctx.stroke();
}
