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

    // Random chaos events: one at a time, always announced `warn` seconds ahead.
    chaos: {
      enabled: true,
      firstDelay: 20,       // seconds into the shift before the first event
      gap: [14, 22],        // quiet time between events (random in range)
      warn: 2.0,            // "INCOMING" warning before the effect starts
      minTimeLeft: 14,      // no new events in the final seconds
      events: {
        banana:  { weight: 1, duration: 13, bananas: 8, slicks: 3, slickGrip: 0.22, radius: 420 },
        angry:   { weight: 1, duration: 11 },
        wind:    { weight: 1, duration: 13, strength: 70 },
        traffic: { weight: 1, duration: 14, cars: 5, speed: [165, 205] },
      },
    },
    // Package types. fragility multiplies crash damage; bonus is added to the delivery score.
    packages: {
      weights: { standard: 40, fragile: 20, heavy: 20, oversized: 20 },
      standard: { fragility: 1.0, bonus: 0 },
      fragile: { fragility: 1.7, bonus: 0, pristineBonus: 90, pristineAt: 85, chipImpact: 60, chipDamage: 4 },
      heavy: { fragility: 0.35, bonus: 60, slow: 28, control: 0.72, dashLoss: 0.15, minDash: 0.7 },
      oversized: { fragility: 0.8, bonus: 60, radius: 4, control: 0.7, sail: 1.8 },
    },
    scoring: { threeStars: 4500 }, // a won shift at or above this score earns 3 stars
    npc: {
      noticeSpeed: 170,     // courier speed that makes pedestrians jump
      angrySpeed: 150,      // chasers are slower than you (walk ~195-225, dash 440)
      slapPower: 230,       // crash power when an angry customer catches you
      maxAngry: 2,
      grumpyAngerChance: 0.6,
      grumpyAngerTime: 4.5,
    },
  };
})(window.PD);
