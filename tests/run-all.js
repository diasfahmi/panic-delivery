// Runs every *.test.js file in sequence; exits non-zero if any fails.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js')).sort();
let bad = 0;
for (const f of files) {
  console.log(`\n=== ${f} ===`);
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) bad++;
}
console.log(bad ? `\n${bad} test file(s) failed` : `\nAll ${files.length} test files passed`);
process.exit(bad ? 1 : 0);
