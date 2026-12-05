// Shared harness for the headless browser tests.
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');

function findChrome() {
  const c = [process.env.CHROME,
    'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return c.find((p) => p && fs.existsSync(p));
}

async function openGame({ url, viewport = { width: 1280, height: 820 }, onRoute } = {}) {
  const browser = await chromium.launch({
    executablePath: findChrome(),
    args: ['--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  });
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  if (onRoute) await onRoute(page);
  await page.goto(url || process.env.URL || require('url').pathToFileURL(path.resolve(__dirname, '..', '..', 'classic', 'index.html')).href);
  await page.waitForFunction(() => window.PD && PD.game);

  let failed = 0;
  const check = (cond, msg) => { if (!cond) { failed++; console.error('FAIL:', msg); process.exitCode = 1; } else console.log('ok -', msg); };
  const until = (fn, arg, timeout = 3000) => page.waitForFunction(fn, arg, { timeout, polling: 'raf' }).then(() => true, () => false);
  const ev = (fn, arg) => page.evaluate(fn, arg);
  // Freeze the simulation (rendering continues) so state can be driven deterministically.
  const freeze = () => ev(() => { if (!PD._update) { PD._update = PD.game.update; PD.game.update = () => {}; } });
  const unfreeze = () => ev(() => { if (PD._update) { PD.game.update = PD._update; delete PD._update; } });
  const start = async () => {
    await ev(() => PD.game.start());
    await until(() => PD.game.state === 'playing');
  };
  const done = async (name) => {
    check(errors.length === 0, `no console/page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
    console.log(failed ? `\n${name}: ${failed} check(s) FAILED` : `\n${name}: ALL CHECKS PASSED`);
    await browser.close();
  };
  return { browser, page, errors, check, until, ev, freeze, unfreeze, start, done };
}

module.exports = { openGame, findChrome };
