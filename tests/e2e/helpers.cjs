// Harness for the 3D browser tests: serves dist/, launches Chrome with software WebGL, exposes
// check/until helpers. Requires `npm run build` first (npm run test:e2e does that).
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const { findChrome } = require('../classic/helpers.cjs');

const ROOT = path.join(__dirname, '..', '..');

function serve(port) {
  const p = spawn(process.execPath, [path.join(ROOT, 'scripts', 'serve.mjs'), path.join(ROOT, 'dist'), String(port)], { stdio: 'ignore' });
  return new Promise((r) => setTimeout(() => r(p), 700));
}

async function launch() {
  return chromium.launch({
    executablePath: findChrome(),
    args: [
      '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist',
    ],
  });
}

async function openPage(browser, url, { viewport = { width: 1280, height: 720 }, mobile = false, init } = {}) {
  const ctx = await browser.newContext({ viewport, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: mobile ? 2 : 1 });
  const page = await ctx.newPage();
  // Software WebGL is CPU-heavy: under load (e.g. right after a build) a load can take a while.
  page.setDefaultNavigationTimeout(60000);
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  if (init) await page.addInitScript(init);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.PD3 && PD3.game && PD3.game.ready, null, { timeout: 60000 });
  return { ctx, page, errors };
}

function checker(name) {
  let failed = 0;
  return {
    check(cond, msg) { if (!cond) { failed++; process.exitCode = 1; console.error('FAIL:', msg); } else console.log('ok -', msg); },
    summary() { console.log(failed ? `\n${name}: ${failed} check(s) FAILED` : `\n${name}: ALL CHECKS PASSED`); return failed; },
  };
}

const until = (page, fn, arg, timeout = 5000) => page.waitForFunction(fn, arg, { timeout, polling: 100 }).then(() => true, () => false);

module.exports = { serve, launch, openPage, checker, until, ROOT };
