// Checks the service worker (apps/web/public/sw.js) in a simulated browser: pages go to the network, the offline page
// appears only when the network fails, and nothing private (API, accounts, payments) is ever stored or intercepted.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const src = fs.readFileSync(path.join(__dirname, '..', 'apps/web/public/sw.js'), 'utf8');
const stores = {};
const listeners = {};
const fetched = [];
let online = true;
const mkCache = (name) => (stores[name] ||= new Map());
const caches = {
  open: async (n) => { const m = mkCache(n); return { addAll: async (u) => u.forEach((x) => m.set(x, 'cached:' + x)), put: async (r, res) => m.set(new URL(r.url).pathname, res), match: async (r) => m.get(typeof r === 'string' ? r : new URL(r.url).pathname), keys: async () => [...m.keys()] }; },
  match: async (u) => { for (const m of Object.values(stores)) if (m.has(u)) return m.get(u); },
  keys: async () => Object.keys(stores),
  delete: async (k) => delete stores[k]
};
const sandbox = {
  self: { location: { origin: 'https://site.test' }, addEventListener: (t, f) => (listeners[t] = f), skipWaiting: async () => {}, clients: { claim: async () => {} } },
  caches, URL, Promise,
  fetch: async (req) => { fetched.push(req.url); if (!online) throw new Error('offline'); return { ok: true, clone() { return this; }, body: 'live:' + req.url }; }
};
vm.runInNewContext(src, sandbox);

async function fire(type, ev) { let p; ev.waitUntil = (x) => (p = x); ev.respondWith = (x) => { ev.__resp = x; }; listeners[type](ev); if (p) await p; return ev.__resp ? await ev.__resp : undefined; }
const req = (url, mode = 'cors', method = 'GET') => ({ url: 'https://site.test' + url, mode, method });

(async () => {
  await fire('install', {});
  assert(stores['cc-static-cc-v2'].has('/offline.html'), 'offline page is kept on install');

  // A page while online goes to the network.
  let res = await fire('fetch', { request: req('/book', 'navigate') });
  assert.strictEqual(res.body, 'live:https://site.test/book');
  // A page while offline shows the offline page.
  online = false;
  res = await fire('fetch', { request: req('/customer', 'navigate') });
  assert.strictEqual(res, 'cached:/offline.html');
  online = true;

  // Private or changing things are not intercepted at all, so nothing is stored.
  for (const u of ['/api/proxy/bookings', '/api/v1/finance/payments/webhooks', '/pay/abc', '/admin/bookings', '/auth/login', '/customer/bookings']) {
    const ev = { request: req(u) }; await fire('fetch', ev);
    assert.strictEqual(ev.__resp, undefined, u + ' must be left to the browser');
  }
  // Non-GET and other sites are left alone.
  let ev = { request: req('/images/logo-small.png', 'cors', 'POST') }; await fire('fetch', ev); assert.strictEqual(ev.__resp, undefined);
  ev = { request: { url: 'https://js.stripe.com/v3', mode: 'cors', method: 'GET' } }; await fire('fetch', ev); assert.strictEqual(ev.__resp, undefined);

  // Logo is served from the device when already kept; fonts get kept after first load.
  online = false;
  res = await fire('fetch', { request: req('/images/logo-small.png') });
  assert.strictEqual(res, 'cached:/images/logo-small.png');
  online = true;
  await fire('fetch', { request: req('/fonts/a.woff2') });
  assert(stores['cc-static-cc-v2'].has('/fonts/a.woff2'), 'fonts are kept');
  const kept = [...stores['cc-static-cc-v2'].keys()];
  assert(kept.every((k) => ['/offline.html', '/images/logo-small.png', '/icon-192.png', '/fonts/a.woff2'].includes(k)), 'only static files stored: ' + kept);

  // Old versions are cleared on activate.
  stores['cc-static-old'] = new Map(); stores['other'] = new Map();
  await fire('activate', {});
  assert(!stores['cc-static-old'] && stores['other'] && stores['cc-static-cc-v2']);
  console.log('PASS service worker: pages online/offline, private paths untouched, only static files stored, old caches cleared');
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
