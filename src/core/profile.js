// The courier's wallet and delivery record, saved on this device (localStorage). Online sync
// comes with progression in Phase 5. Never throws (private mode / blocked storage).
const KEY = 'pd3-profile';
export const NEW_PROFILE = { money: 0, delivered: 0, refused: 0, ratingSum: 0, ratingN: 0, bestPay: 0 };

export function loadProfile() {
  try {
    const p = { ...NEW_PROFILE, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
    for (const k of Object.keys(NEW_PROFILE)) if (!Number.isFinite(p[k])) p[k] = 0;
    return p;
  } catch (e) { return { ...NEW_PROFILE }; }
}
export function saveProfile(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* keep in memory */ }
}
/** Record one finished delivery result (from JobSystem.complete). */
export function recordResult(p, res) {
  p.money = Math.max(0, p.money + res.total);
  if (res.ok) p.delivered++; else p.refused++;
  p.ratingSum += res.rating; p.ratingN++;
  p.bestPay = Math.max(p.bestPay, res.total);
  return p;
}
export const avgRating = (p) => (p.ratingN ? p.ratingSum / p.ratingN : 0);
