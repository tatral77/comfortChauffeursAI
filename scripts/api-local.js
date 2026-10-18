#!/usr/bin/env node
/**
 * Starts the API against the LOCAL PostgreSQL test database described in apps/api/.env.test
 * (local database, EMAIL_TEST_MODE=true so no real email is sent, local file storage).
 *
 *   npm run api:local            # builds if needed, then starts on the port from .env.test (4000)
 *
 * A normally started API (npm run dev / node dist/main) still reads apps/api/.env only.
 */
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const apiDir = path.join(__dirname, '..', 'apps', 'api');
const envFile = path.join(apiDir, '.env.test');
if (!fs.existsSync(envFile)) {
  console.error('apps/api/.env.test not found. It holds the local database settings (it is git-ignored).');
  process.exit(1);
}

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

console.log('Starting the API on the LOCAL database (apps/api/.env.test). Emails are captured, not sent.');
const child = spawn(process.execPath, ['--enable-source-maps', main], {
  cwd: apiDir,
  stdio: 'inherit',
  env: { ...process.env, ENV_FILE: '.env.test' }
});
child.on('exit', (code) => process.exit(code ?? 0));
