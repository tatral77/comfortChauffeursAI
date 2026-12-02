#!/usr/bin/env node
/**
 * Starts the API from apps/api, building first when the sources are newer than dist/.
 *
 *   npm run api:local              # uses apps/api/.env (your local database and REAL email if configured)
 *   npm run api:local -- --capture # uses apps/api/.env.capture: separate test database, email captured not sent
 *
 * Prints which database and email mode are active before starting.
 */
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const apiDir = path.join(__dirname, '..', 'apps', 'api');
const capture = process.argv.includes('--capture');
const envFile = capture ? '.env.capture' : '.env';
const envPath = path.join(apiDir, envFile);
if (!fs.existsSync(envPath)) {
  console.error(`apps/api/${envFile} not found.`);
  process.exit(1);
}

// Show the effective target (the explicit file wins, then .env fills the gaps) without printing secrets.
const parse = (f) => (fs.existsSync(f) ? require('dotenv').parse(fs.readFileSync(f)) : {});
const eff = { ...parse(path.join(apiDir, '.env')), ...parse(envPath), ...process.env };
let dbTarget = '(unknown)';
try {
  const u = new URL(eff.DATABASE_URL);
  dbTarget = `${u.host}${u.pathname}`;
} catch { /* ignore */ }
console.log(`Database : ${dbTarget}`);
console.log(`Email    : ${eff.EMAIL_TEST_MODE === 'true' ? 'CAPTURE (nothing is sent)' : `LIVE via ${eff.SMTP_HOST || 'NO SMTP_HOST'} as ${eff.EMAIL_FROM}`}`);

const main = path.join(apiDir, 'dist', 'main.js');
const newestSrc = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).reduce((t, e) => {
    const p = path.join(dir, e.name);
    return Math.max(t, e.isDirectory() ? newestSrc(p) : fs.statSync(p).mtimeMs);
  }, 0);
if (!fs.existsSync(main) || fs.statSync(main).mtimeMs < newestSrc(path.join(apiDir, 'src'))) {
  console.log('Building the API...');
  const b = spawnSync('npx', ['nest', 'build'], { cwd: apiDir, stdio: 'inherit', shell: true });
  if (b.status !== 0) process.exit(b.status || 1);
}

const child = spawn(process.execPath, ['--enable-source-maps', main], {
  cwd: apiDir,
  stdio: 'inherit',
  env: { ...process.env, ...(capture ? { ENV_FILE: '.env.capture' } : {}) }
});
child.on('exit', (code) => process.exit(code ?? 0));
