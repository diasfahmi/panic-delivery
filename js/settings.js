// Player preferences, saved in localStorage (works offline, nothing personal).
(function (PD) {
  const KEY = 'pd-settings';
  const SHAKE = { off: 0, low: 0.4, normal: 1, high: 1.5 };
  const ORDER = ['off', 'low', 'normal', 'high'];
  let data = { shake: 'normal' };
  try { Object.assign(data, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* corrupt or blocked storage: use defaults */ }
  if (!(data.shake in SHAKE)) data.shake = 'normal';
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* private mode */ } };

  PD.Settings = {
    get shake() { return data.shake; },
    get shakeScale() { return SHAKE[data.shake]; },
    set shake(v) { if (v in SHAKE) { data.shake = v; save(); } },
    cycleShake() { this.shake = ORDER[(ORDER.indexOf(data.shake) + 1) % ORDER.length]; return data.shake; },
    shakeLabel() { return `Screen shake: ${data.shake.toUpperCase()}`; },
  };
})(window.PD);
