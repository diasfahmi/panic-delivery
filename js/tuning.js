// Gameplay tuning in one place. Tweak numbers here; no other file needs to change.
(function (PD) {
  PD.TUNE = {
    dash: {
      cooldown: 2.0,      // seconds between dashes
      duration: 0.22,     // seconds of dash burst
      speed: 440,         // px/s during the burst
      buffer: 0.15,       // a press this close to "ready" is remembered and fires on time
    },
    nearMiss: {
      // Gap (px) between the courier's edge and the thing you almost hit.
      carPad: 26, pedPad: 16, obstaclePad: 14,
      carMinSpeed: 150,   // cars count at any brisk speed; peds/obstacles only while dashing
      points: { car: 60, ped: 30, obstacle: 20 },
      dashMult: 2,        // near misses during a dash are worth double
      perTargetCooldown: 1.5, // the same car/ped can't be farmed back-to-back
    },
    cleanDash: { pointsPerMiss: 25 }, // dash ended with near misses and no crash
    combo: {
      window: 4.0,        // seconds before the combo drains away
      step: 0.1,          // multiplier added per combo point
      maxMult: 2.0,       // cap on the combo multiplier
      deliveryGain: 2,    // combo points from a delivery
    },
    streak: { step: 0.25, max: 4 }, // consecutive deliveries without crashing (x2.0 max)
  };
})(window.PD);
