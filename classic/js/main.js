// Boot + main loop.
(function (PD) {
  PD.Input.init();
  const game = new PD.Game(document.getElementById('game'));
  PD.game = game; // handy for debugging from the console
  game.ui.show('start');

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(1 / 30, (now - last) / 1000);
    last = now;
    game.update(dt);
    game.render();
    PD.Input.endFrame();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})(window.PD);
