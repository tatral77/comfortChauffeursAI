/**
 * Push notifications. Starts a MOCK Expo push service and a private API instance that sends to it, so nothing
 * real is ever pushed.
 *
 *   DATABASE_URL=... DATABASE_SSL=false node tests/push_notifications.test.js     (needs apps/api/dist built)
 */
const assert = require('assert');
const crypto = require('crypto');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');

const API_PORT = Number(process.env.PUSH_TEST_API_PORT || 4013);
const MOCK_PORT = Number(process.env.PUSH_TEST_MOCK_PORT || 4099);
const API = `http://localhost:${API_PORT}`;

const received = []; // every message the mock Expo service was asked to deliver
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const msgs = JSON.parse(body || '[]');
    received.push(...msgs);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({
      data: msgs.map((m) => (String(m.to).includes('dead')
        ? { status: 'error', message: 'not registered', details: { error: 'DeviceNotRegistered' } }
        : { status: 'ok', id: crypto.randomUUID() }))
    }));
  });
});

async function call(method, p, token, body) {
  const res = await fetch(`${API}${p}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return true; await wait(150); }
  return false;
}

(async () => {
  await new Promise((r) => mock.listen(MOCK_PORT, r));
  const apiDir = path.join(__dirname, '..', 'apps', 'api');
  const env = {
    ...process.env,
    PORT: String(API_PORT),
    PUSH_DISABLED: 'false',
    EXPO_PUSH_URL: `http://localhost:${MOCK_PORT}/push`,
    COMPLIANCE_ALERTS: 'false',
    EMAIL_TEST_MODE: 'true',
    THROTTLE_DISABLED: 'true'
  };
  if (fs.existsSync(path.join(apiDir, '.env.capture'))) env.ENV_FILE = '.env.capture';
  const child = spawn(process.execPath, [path.join(apiDir, 'dist', 'main.js')], { cwd: apiDir, env, stdio: 'ignore' });
  const stop = () => { try { child.kill(); } catch {} mock.close(); };
  process.on('exit', stop);

  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  assert(await until(async () => (await fetch(`${API}/api/v1/health`).then((r) => r.ok).catch(() => false)), 30000), 'private API started');

  const ops = await call('POST', '/api/v1/auth/login', null, { email: 'operations@comfortchauffeur.com', password: 'ComfortChauffeur2026!' });
  assert(ops.body.token, 'operations login (seed users required)');
  const T = ops.body.token;
  const stamp = crypto.randomBytes(4).toString('hex');
  const good = `ExponentPushToken[test${stamp}]`;
  const dead = `ExponentPushToken[dead${stamp}]`;

  await check('only real Expo tokens are used; placeholder tokens are ignored', async () => {
    for (const t of [good, `device-token-android-${stamp}`, `web-token-${stamp}`]) {
      const r = await call('POST', '/api/v1/auth/devices', T, { deviceToken: t, platform: 'android' });
      assert([200, 201].includes(r.status), JSON.stringify(r.body));
    }
    const pref = await call('GET', '/api/v1/notifications/preferences', T);
    assert.strictEqual(pref.status, 200);
    assert.strictEqual(pref.body.registeredDevices >= 1, true);
    received.length = 0;
    const r = await call('POST', '/api/v1/notifications/test', T);
    assert([200, 201].includes(r.status), JSON.stringify(r.body));
    assert(await until(() => received.length >= 1), 'push reached the mock Expo service');
    const mine = received.filter((m) => m.to === good);
    assert.strictEqual(mine.length, 1);
    assert(!received.some((m) => String(m.to).startsWith('device-token') || String(m.to).startsWith('web-token')), 'placeholder tokens never sent');
    assert.strictEqual(mine[0].sound, 'default');
    assert.strictEqual(mine[0].priority, 'high');
    assert(/test notification/i.test(mine[0].title));
  });

  await check('a user can switch push off (and on again); in-app notifications are still stored', async () => {
    const off = await call('PUT', '/api/v1/notifications/preferences', T, { pushEnabled: false });
    assert.strictEqual(off.body.pushEnabled, false);
    received.length = 0;
    await call('POST', '/api/v1/notifications/test', T);
    await wait(800);
    assert.strictEqual(received.filter((m) => m.to === good).length, 0, 'nothing pushed while off');
    const list = await call('GET', '/api/v1/notifications?limit=5', T);
    assert(list.body.notifications.length >= 1, 'in-app copy kept');
    assert.strictEqual((await call('PUT', '/api/v1/notifications/preferences', T, { pushEnabled: 'yes' })).status, 400);
    const on = await call('PUT', '/api/v1/notifications/preferences', T, { pushEnabled: true });
    assert.strictEqual(on.body.pushEnabled, true);
  });

  await check('a new booking request pushes to the operations team with a deep link', async () => {
    received.length = 0;
    const day = new Date(Date.now() + 6 * 86400000);
    const pickup = new Date(day.setHours(9, 0, 0, 0)).toISOString();
    const drop = new Date(day.setHours(11, 0, 0, 0)).toISOString();
    const b = await call('POST', '/api/v1/booking-requests', null, {
      vehicleSlug: 'mercedes-benz-e-class', serviceType: 'point-to-point', pickupDateTime: pickup, requestedDropoffDateTime: drop,
      pickupAddress: '1 Push Test Street, London', dropoffAddress: 'Heathrow Terminal 5', passengers: 1, largeSuitcases: 0, cabinBags: 1,
      bookerName: 'Push Tester', bookerEmail: `push.${stamp}@example.test`, bookerPhone: '+44 7700 900111', isPassengerBooker: true, termsAccepted: true
    });
    assert.strictEqual(b.status, 201, JSON.stringify(b.body));
    assert(await until(() => received.some((m) => m.to === good && /New booking request/.test(m.title))), 'staff push received');
    const m = received.find((x) => x.to === good && /New booking request/.test(x.title));
    assert(m.body.includes(b.body.reference), 'body names the reference');
    assert(/^\/\(admin\)\/booking\/[0-9a-f-]{36}$/.test(m.data.route), `route: ${m.data.route}`);
  });

  await check('a token Expo reports as no longer registered is removed', async () => {
    assert([200, 201].includes((await call('POST', '/api/v1/auth/devices', T, { deviceToken: dead, platform: 'ios' })).status));
    const before = (await call('GET', '/api/v1/notifications/preferences', T)).body.registeredDevices;
    await call('POST', '/api/v1/notifications/test', T);
    const gone = await until(async () => (await call('GET', '/api/v1/notifications/preferences', T)).body.registeredDevices < before, 8000);
    assert(gone, 'dead token deleted after the DeviceNotRegistered ticket');
  });

  await check('expiring vehicle documents trigger one alert each, then not again', async () => {
    const adm = await call('POST', '/api/v1/auth/login', null, { email: 'admin@comfortchauffeur.com', password: 'ComfortChauffeur2026!' });
    const soon = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    const far = new Date(Date.now() + 300 * 86400000).toISOString().slice(0, 10);
    const plate = `PUSH${stamp.slice(0, 4).toUpperCase()}`;
    const v = await call('POST', '/admin/fleet/vehicles', T, {
      registration_plate: plate, make: 'Test', model: 'Push', year: 2024, colour: 'Black', seating_capacity: 3,
      mot_expiry_date: soon, insurance_expiry_date: far, phv_licence_expiry_date: far, phv_licence_number: 'PHV-PUSH'
    });
    assert.strictEqual(v.status, 201, JSON.stringify(v.body));
    received.length = 0;
    const first = await call('POST', '/api/v1/notifications/compliance-check', adm.body.token);
    assert([200, 201].includes(first.status), JSON.stringify(first.body));
    assert(first.body.sent >= 1);
    assert(await until(() => received.some((m) => m.to === good && m.title.includes(plate) && /MOT expiring/.test(m.title))), 'MOT alert pushed');
    const again = await call('POST', '/api/v1/notifications/compliance-check', adm.body.token);
    assert.strictEqual(again.body.sent, 0, 'already announced');
    assert.strictEqual((await call('POST', '/api/v1/notifications/compliance-check', null)).status, 401);
    const cust = await call('POST', '/api/v1/auth/register', null, { email: `pc.${stamp}@example.test`, password: 'PushTest-Pass-99', fullName: 'Push C' });
    assert.strictEqual((await call('POST', '/api/v1/notifications/compliance-check', cust.body.token)).status, 403);
  });

  stop();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll push notification checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
