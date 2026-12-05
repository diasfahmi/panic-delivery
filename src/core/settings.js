// Player preferences, saved in localStorage. Never throws (private mode / blocked storage).
const KEY = 'pd3-settings';
export const DEFAULTS = {
  master: 0.8, music: 0.5, sfx: 0.9, env: 0.7, muted: false,
  quality: 'auto',      // auto | low | medium | high
  touch: 'auto',        // auto | on | off
  shake: 1,             // 0..1.5
  showStats: false,
};

export function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { return { ...DEFAULTS }; }
}
export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage blocked: keep in memory */ }
}
