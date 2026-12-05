// Runs every automated test: unit (Node), build + 3D end-to-end (headless Chrome), 2D classic suites.
//   node tests/run-all.cjs           everything
//   node tests/run-all.cjs classic   only the 2D classic suites
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const only = process.argv[2];
const run = (label, args) => {
  console.log(`\n=== ${label} ===`);
  const r = spawnSync(process.execPath, args, { stdio: 'inherit', cwd: root, env: process.env });
  return r.status === 0;
};
const results = [];
if (!only) {
  results.push(['unit', run('unit tests', ['--test', 'tests/unit/'])]);
  const built = run('build', ['scripts/build.mjs']);
  results.push(['build', built]);
  if (built) {
    results.push(['e2e 3D drive', run('3D end-to-end: driving', ['tests/e2e/drive.test.cjs'])]);
    results.push(['e2e 3D delivery', run('3D end-to-end: deliveries', ['tests/e2e/delivery.test.cjs'])]);
    results.push(['e2e 3D city', run('3D end-to-end: living city', ['tests/e2e/city.test.cjs'])]);
  }
}
if (!only || only === 'classic') {
  const dir = path.join(__dirname, 'classic');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.test.cjs')).sort()) results.push([`classic/${f}`, run(`classic/${f}`, [path.join(dir, f)])]);
}
const bad = results.filter(([, ok]) => !ok);
console.log('\n' + results.map(([n, ok]) => `${ok ? 'PASS' : 'FAIL'}  ${n}`).join('\n'));
console.log(bad.length ? `\n${bad.length} suite(s) failed` : `\nAll ${results.length} suites passed`);
process.exit(bad.length ? 1 : 0);
