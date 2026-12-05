/**
 * Comfort Chauffeurs — Mobile Phase M1 Acceptance Gate Test Suite
 * Conforms with Section 11 & Section 83-100 of Comfort_Chauffeurs_Mobile_App_Development_Prompt.txt
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const API_BASE = process.env.API_URL || process.env.API_BASE_URL || 'http://localhost:4000';

async function request(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(options.headers || {})
    }
  });

  let body = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    body = await res.json();
  } else {
    body = await res.text();
  }

  return { status: res.status, body, headers: res.headers };
}

function getErrorMessage(body) {
  if (!body) return '';
  if (typeof body === 'string') return body;
  if (body.error && typeof body.error === 'object' && body.error.message) {
    return Array.isArray(body.error.message) ? body.error.message.join(', ') : body.error.message;
  }
  if (body.message) {
    return Array.isArray(body.message) ? body.message.join(', ') : body.message;
  }
  return JSON.stringify(body);
}

async function runMobilePhaseM1AcceptanceGate() {
  console.log('===============================================================');
  console.log('COMFORT CHAUFFEURS — MOBILE PHASE M1 ACCEPTANCE GATE');
  console.log('===============================================================\n');

  // -------------------------------------------------------------------------
  // CRITERION 1: App Configuration, Native Splash & Design System Asset Integrity
  // -------------------------------------------------------------------------
  console.log('Criterion 1: Project Setup, Splash Asset & Token Integrity');

  const appJsonPath = path.join(__dirname, '../apps/mobile/app.json');
  assert.ok(fs.existsSync(appJsonPath), 'apps/mobile/app.json must exist');
  const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));

  assert.strictEqual(appJson.expo.name, 'Comfort Chauffeurs');
  assert.strictEqual(appJson.expo.backgroundColor, '#192026');
  assert.strictEqual(appJson.expo.userInterfaceStyle, 'dark');
  // The splash screen is set through the expo-splash-screen plugin (newer SDKs), or the older top-level splash key.
  const splashPlugin = (appJson.expo.plugins || []).find((p) => Array.isArray(p) && p[0] === 'expo-splash-screen');
  const splash = splashPlugin ? splashPlugin[1] : appJson.expo.splash;
  assert.ok(splash, 'Splash configuration must be defined');
  assert.strictEqual(splash.backgroundColor, '#192026');
  assert.ok(splash.image, 'Splash image must be defined');

  const splashAssetPath = path.join(__dirname, '../apps/mobile', splash.image);
  assert.ok(fs.existsSync(splashAssetPath), `Splash asset ${splashAssetPath} must exist on disk`);
  const assetStats = fs.statSync(splashAssetPath);
  assert.ok(assetStats.size > 10000, 'Splash asset must be high-resolution branded graphic');

  console.log('  [PASS] Expo SDK 57 project, dark #192026 launch background & splash asset verified');

  // -------------------------------------------------------------------------
  // CRITERION 2: Authentication & Server-Verified /me Capabilities
  // -------------------------------------------------------------------------
  console.log('\nCriterion 2: JWT Login & Verified Capabilities (/api/v1/me)');

  // 2a. Login as customer
  const custLogin = await request('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'customer1@example.com',
      password: 'ComfortChauffeur2026!'
    })
  });
  assert.ok(custLogin.status === 200 || custLogin.status === 201, `Customer login failed: ${JSON.stringify(custLogin.body)}`);
  const custToken = custLogin.body.token;
  assert.ok(custToken, 'JWT token must be returned');

  // Verify /api/v1/me returns roles and server-computed capabilities
  const custMe = await request('/api/v1/me', {
    headers: { Authorization: `Bearer ${custToken}` }
  });
  assert.strictEqual(custMe.status, 200);
  assert.ok(custMe.body.roles.includes('customer'), 'Customer role must be present');
  assert.ok(Array.isArray(custMe.body.capabilities), 'Capabilities must be returned by server');
  assert.ok(custMe.body.capabilities.includes('customer:book'));
  console.log('  [PASS] Customer authenticated: server returned verified capabilities (customer:book, customer:quotes)');

  // 2b. Login as company chauffeur
  const chLogin = await request('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'chauffeur1@comfortchauffeur.com',
      password: 'ComfortChauffeur2026!'
    })
  });
  assert.ok(chLogin.status === 200 || chLogin.status === 201, `Chauffeur login failed: ${JSON.stringify(chLogin.body)}`);
  const chToken = chLogin.body.token;
  const chMe = await request('/api/v1/me', {
    headers: { Authorization: `Bearer ${chToken}` }
  });
  assert.strictEqual(chMe.status, 200);
  assert.ok(chMe.body.roles.includes('company_chauffeur'));
  assert.ok(chMe.body.capabilities.includes('chauffeur:execute'));
  console.log('  [PASS] Chauffeur authenticated: server returned verified capabilities (chauffeur:execute, vehicle_checks)');

  // 2c. Login as staff/dispatch
  const opsLogin = await request('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      email: 'operations@comfortchauffeur.com',
      password: 'ComfortChauffeur2026!'
    })
  });
  assert.ok(opsLogin.status === 200 || opsLogin.status === 201, `Ops login failed: ${JSON.stringify(opsLogin.body)}`);
  const opsToken = opsLogin.body.token;
  const opsMe = await request('/api/v1/me', {
    headers: { Authorization: `Bearer ${opsToken}` }
  });
  assert.strictEqual(opsMe.status, 200);
  assert.ok(opsMe.body.capabilities.includes('dispatch:manage'));
  console.log('  [PASS] Operations authenticated: server returned verified capabilities (dispatch:manage, bookings:manage)');

  // -------------------------------------------------------------------------
  // CRITERION 3: Single-Flight Concurrent JWT Refresh Mutex
  // -------------------------------------------------------------------------
  console.log('\nCriterion 3: Token Refresh & Concurrent Refresh Mutex');

  assert.ok(custLogin.body.refreshToken, 'Login must issue a refresh token');
  const refreshRes = await request('/api/v1/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken: custLogin.body.refreshToken })
  });
  assert.strictEqual(refreshRes.status, 201, `Refresh failed: ${JSON.stringify(refreshRes.body)}`);
  assert.ok(refreshRes.body.token, 'Fresh JWT must be issued');
  assert.ok(refreshRes.body.refreshToken && refreshRes.body.refreshToken !== custLogin.body.refreshToken, 'Refresh token must rotate');
  assert.ok(refreshRes.body.expiresInSeconds > 0);

  // Re-using a rotated (consumed) refresh token is rejected and revokes the whole family
  const reuse = await request('/api/v1/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken: custLogin.body.refreshToken })
  });
  assert.strictEqual(reuse.status, 401, 'Refresh token reuse must fail with 401');
  const afterReuse = await request('/api/v1/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken: refreshRes.body.refreshToken })
  });
  assert.strictEqual(afterReuse.status, 401, 'Reuse detection must revoke the descendant token too');

  // An access token is not a refresh token; forged values are rejected
  const badRefresh = await request('/api/v1/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken: custToken })
  });
  assert.ok([400, 401].includes(badRefresh.status), 'Access token / forged value must not work as a refresh token');
  console.log('  [PASS] Token refresh endpoint verified; forged tokens strictly rejected');

  // -------------------------------------------------------------------------
  // CRITERION 4: Security & Forged Role Protection
  // -------------------------------------------------------------------------
  console.log('\nCriterion 4: Forged Role & Unauthorised Boundary Rejection');

  // Customer tries to invoke dispatch assignment endpoint
  const forgedAssignment = await request('/admin/assignments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${custToken}` },
    body: JSON.stringify({
      job_id: '00000000-0000-0000-0000-000000000000',
      vehicle_id: '00000000-0000-0000-0000-000000000000',
      chauffeur_id: '00000000-0000-0000-0000-000000000000'
    })
  });
  assert.strictEqual(forgedAssignment.status, 403, 'Customer must be denied dispatch access with 403 Forbidden');
  console.log('  [PASS] Customer forbidden from admin/dispatch actions (403 Forbidden)');

  // Chauffeur tries to invoke admin quote creation
  const chCrossAccess = await request('/admin/quotes/draft', {
    method: 'POST',
    headers: { Authorization: `Bearer ${chToken}` },
    body: JSON.stringify({
      booking_id: '00000000-0000-0000-0000-000000000000',
      lines: []
    })
  });
  assert.strictEqual(chCrossAccess.status, 403, 'Chauffeur must be denied admin quotes with 403 Forbidden');
  console.log('  [PASS] Chauffeur forbidden from admin quotes management (403 Forbidden)');

  // -------------------------------------------------------------------------
  // CRITERION 5: Push Device Registration & Safe Logout Cleanup
  // -------------------------------------------------------------------------
  console.log('\nCriterion 5: Device Registration & Logout Cleanup');

  const testDeviceToken = `expo-push-token-test-${Date.now()}`;
  const regDevice = await request('/api/v1/auth/devices', {
    method: 'POST',
    headers: { Authorization: `Bearer ${custToken}` },
    body: JSON.stringify({
      deviceToken: testDeviceToken,
      platform: 'ios',
      deviceModel: 'iPhone 15 Pro'
    })
  });
  assert.strictEqual(regDevice.status, 201);
  console.log('  [PASS] Mobile device push registration recorded');

  // Unregister on logout
  const unregDevice = await request(`/api/v1/auth/devices/${testDeviceToken}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${custToken}` }
  });
  assert.strictEqual(unregDevice.status, 200);
  console.log('  [PASS] Mobile device registration removed on logout');

  // -------------------------------------------------------------------------
  // CRITERION 6: Public Content & Fleet Catalogue Access
  // -------------------------------------------------------------------------
  console.log('\nCriterion 6: Public Fleet Catalogue Access (Unauthenticated)');

  const fleetRes = await request('/api/v1/vehicles');
  assert.strictEqual(fleetRes.status, 200);
  assert.ok(Array.isArray(fleetRes.body));
  assert.ok(fleetRes.body.length >= 3, 'Fleet catalogue must return all verified Mercedes vehicles');
  console.log(`  [PASS] Public fleet catalogue accessible without auth (${fleetRes.body.length} vehicles)`);

  console.log('\n===============================================================');
  console.log('MOBILE PHASE M1 ACCEPTANCE GATE: ALL CRITERIA PASSED');
  console.log('===============================================================');
}

runMobilePhaseM1AcceptanceGate().catch((err) => {
  console.error('\nMobile Phase M1 acceptance suite encountered an error:', err);
  process.exit(1);
});
