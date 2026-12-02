/**
 * Home page reviews and headline figures: staff management, the consent rule, and what the public sees.
 *
 *   ENV_FILE=.env.capture PORT=4012 node apps/api/dist/main
 *   API_URL=http://localhost:4012 node tests/site_content.test.js
 */
const assert = require('assert');
const crypto = require('crypto');

const API = process.env.API_URL || 'http://localhost:4000';

async function call(method, path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

(async () => {
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  assert.strictEqual((await call('GET', '/api/v1/health')).status, 200, 'API reachable');
  const ops = await call('POST', '/api/v1/auth/login', null, { email: 'operations@comfortchauffeur.com', password: 'ComfortChauffeur2026!' });
  assert(ops.body.token, 'operations login (seed users required)');
  const T = ops.body.token;
  const stamp = crypto.randomBytes(4).toString('hex');
  const cust = await call('POST', '/api/v1/auth/register', null, { email: `site.${stamp}@example.test`, password: 'SiteTest-Pass-99', fullName: 'Site Tester' });
  const C = cust.body.token;

  const created = [];
  const mine = `Reviewer ${stamp}`;

  await check('only staff can manage reviews and figures', async () => {
    assert.strictEqual((await call('GET', '/admin/site/testimonials')).status, 401);
    assert.strictEqual((await call('GET', '/admin/site/testimonials', C)).status, 403);
    assert.strictEqual((await call('POST', '/admin/site/stats', C, { label: 'x', value: '1' })).status, 403);
  });

  await check('the six reviews from the old website exist as unpublished drafts and are not public', async () => {
    const list = await call('GET', '/admin/site/testimonials', T);
    assert.strictEqual(list.status, 200);
    const drafts = list.body.filter((t) => t.source === 'previous_website');
    assert(drafts.length >= 6, `drafts: ${drafts.length}`);
    assert(drafts.every((t) => t.isPublished === false && t.consentConfirmed === false));
    const pub = await call('GET', '/api/v1/testimonials');
    assert.strictEqual(pub.status, 200);
    assert(!pub.body.some((t) => t.source === 'previous_website'), 'drafts must not be public');
  });

  await check('a review cannot be published until consent is confirmed', async () => {
    const r = await call('POST', '/admin/site/testimonials', T, { authorName: mine, authorDetail: 'Airport transfer', body: 'Smooth journey from Heathrow.', rating: 5, source: 'direct', isPublished: true });
    assert.strictEqual(r.status, 400, JSON.stringify(r.body));
    const ok = await call('POST', '/admin/site/testimonials', T, { authorName: mine, authorDetail: 'Airport transfer', body: 'Smooth journey from Heathrow.', rating: 5, source: 'direct', consentConfirmed: true, isPublished: true, sortOrder: 1 });
    assert.strictEqual(ok.status, 201, JSON.stringify(ok.body));
    created.push(ok.body.id);
    assert.strictEqual(ok.body.isPublished, true);
    const draft = await call('POST', '/admin/site/testimonials', T, { authorName: `${mine} draft`, body: 'Draft text.' });
    assert.strictEqual(draft.status, 201);
    created.push(draft.body.id);
    assert.strictEqual(draft.body.isPublished, false);
    assert.strictEqual((await call('PUT', `/admin/site/testimonials/${draft.body.id}`, T, { isPublished: true })).status, 400, 'publish without consent');
  });

  await check('public API shows only published reviews, in the chosen order, without staff fields', async () => {
    const pub = (await call('GET', '/api/v1/testimonials')).body;
    const mineRow = pub.find((t) => t.authorName === mine);
    assert(mineRow, 'published review is public');
    assert.strictEqual(mineRow.rating, 5);
    assert(!('isPublished' in mineRow) && !('consentConfirmed' in mineRow), 'no staff fields');
    assert(!pub.some((t) => t.authorName === `${mine} draft`), 'draft hidden');
    assert.strictEqual(pub[0].authorName, mine, 'sortOrder 1 comes first');
  });

  await check('withdrawing consent takes a review off the site', async () => {
    const r = await call('PUT', `/admin/site/testimonials/${created[0]}`, T, { consentConfirmed: false });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.isPublished, false);
    assert(!(await call('GET', '/api/v1/testimonials')).body.some((t) => t.authorName === mine));
  });

  await check('input is validated', async () => {
    assert.strictEqual((await call('POST', '/admin/site/testimonials', T, { authorName: 'A' })).status, 400, 'body required');
    assert.strictEqual((await call('POST', '/admin/site/testimonials', T, { authorName: 'A', body: 'x', rating: 9 })).status, 400, 'rating 1-5');
    assert.strictEqual((await call('POST', '/admin/site/testimonials', T, { authorName: 'A', body: 'x', source: 'carrier-pigeon' })).status, 400, 'source list');
    assert.strictEqual((await call('POST', '/admin/site/testimonials', T, { authorName: 'A', body: 'x', sourceUrl: 'javascript:alert(1)' })).status, 400, 'https link only');
    assert.strictEqual((await call('POST', '/admin/site/testimonials', T, { authorName: 'A', body: 'x', isAdmin: true })).status, 400, 'unknown field');
    assert.strictEqual((await call('PUT', '/admin/site/testimonials/not-an-id', T, { body: 'x' })).status, 400);
  });

  let statId;
  await check('figures: create, publish, and public listing', async () => {
    const draft = await call('POST', '/admin/site/stats', T, { label: `Figure ${stamp}`, value: '12', note: 'years trading', sortOrder: 1 });
    assert.strictEqual(draft.status, 201, JSON.stringify(draft.body));
    statId = draft.body.id;
    assert.strictEqual(draft.body.isPublished, false);
    assert(!(await call('GET', '/api/v1/site-stats')).body.some((s) => s.id === statId), 'draft figure hidden');
    const pub = await call('PUT', `/admin/site/stats/${statId}`, T, { isPublished: true });
    assert.strictEqual(pub.status, 200);
    const list = (await call('GET', '/api/v1/site-stats')).body;
    const row = list.find((s) => s.id === statId);
    assert(row && row.value === '12' && row.label === `Figure ${stamp}` && row.note === 'years trading');
    assert(!('isPublished' in row));
    assert.strictEqual((await call('POST', '/admin/site/stats', T, { label: 'No value' })).status, 400);
    assert.strictEqual((await call('PUT', `/admin/site/stats/${crypto.randomUUID()}`, T, { value: '1' })).status, 404);
  });

  const png = (tag) => Buffer.concat([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'), Buffer.from(tag)]);
  let memberId;
  await check('team members: draft stays private, photo upload is validated, published member is public', async () => {
    const m = await call('POST', '/admin/site/team', T, { name: `Member ${stamp}`, roleTitle: 'Operations', bio: 'Test biography.', sortOrder: 1 });
    assert.strictEqual(m.status, 201, JSON.stringify(m.body));
    memberId = m.body.id;
    assert.strictEqual(m.body.isPublished, false);
    assert(!(await call('GET', '/api/v1/team')).body.some((t) => t.id === memberId), 'draft hidden');

    const up = await fetch(`${API}/admin/site/team/${memberId}/photo`, { method: 'POST', headers: { 'Content-Type': 'image/png', Authorization: `Bearer ${T}` }, body: png('a') });
    assert.strictEqual(up.status, 201, await up.text());
    const bad = await fetch(`${API}/admin/site/team/${memberId}/photo`, { method: 'POST', headers: { 'Content-Type': 'image/png', Authorization: `Bearer ${T}` }, body: Buffer.from('definitely not an image') });
    assert.strictEqual(bad.status, 400, 'wrong bytes refused');
    const svg = await fetch(`${API}/admin/site/team/${memberId}/photo`, { method: 'POST', headers: { 'Content-Type': 'image/svg+xml', Authorization: `Bearer ${T}` }, body: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') });
    assert.strictEqual(svg.status, 400, 'svg refused');
    const asCustomer = await fetch(`${API}/admin/site/team/${memberId}/photo`, { method: 'POST', headers: { 'Content-Type': 'image/png', Authorization: `Bearer ${C}` }, body: png('b') });
    assert.strictEqual(asCustomer.status, 403);

    assert.strictEqual((await fetch(`${API}/api/v1/team/${memberId}/photo`)).status, 404, 'photo of a draft is not public');
    assert.strictEqual((await call('PUT', `/admin/site/team/${memberId}`, T, { isPublished: true })).status, 200);
    const pub = (await call('GET', '/api/v1/team')).body.find((t) => t.id === memberId);
    assert(pub && pub.name === `Member ${stamp}` && pub.photoUrl === `/team-media/${memberId}`, JSON.stringify(pub));
    assert(!('isPublished' in pub));
    const photo = await fetch(`${API}/api/v1/team/${memberId}/photo`);
    assert.strictEqual(photo.status, 200);
    assert.strictEqual(photo.headers.get('content-type'), 'image/png');
    assert.strictEqual((await call('POST', '/admin/site/team', T, { roleTitle: 'No name' })).status, 400);
    const removed = await call('DELETE', `/admin/site/team/${memberId}/photo`, T);
    assert.strictEqual(removed.status, 200);
    assert.strictEqual(removed.body.photoUrl, null);
  });

  let valueId;
  await check('company values: managed by staff, only published ones are public', async () => {
    const v = await call('POST', '/admin/site/values', T, { title: `Value ${stamp}`, body: 'We keep every promise we make.' });
    assert.strictEqual(v.status, 201, JSON.stringify(v.body));
    valueId = v.body.id;
    assert(!(await call('GET', '/api/v1/site-values')).body.some((x) => x.id === valueId));
    assert.strictEqual((await call('PUT', `/admin/site/values/${valueId}`, T, { isPublished: true })).status, 200);
    assert((await call('GET', '/api/v1/site-values')).body.some((x) => x.id === valueId && x.title === `Value ${stamp}`));
    assert.strictEqual((await call('POST', '/admin/site/values', T, { title: 'Only a title' })).status, 400);
    assert.strictEqual((await call('POST', '/admin/site/values', C, { title: 'x', body: 'y' })).status, 403);
  });

  await check('team members and values can be deleted', async () => {
    assert.strictEqual((await call('DELETE', `/admin/site/team/${memberId}`, T)).status, 200);
    assert.strictEqual((await call('DELETE', `/admin/site/team/${memberId}`, T)).status, 404);
    assert.strictEqual((await call('DELETE', `/admin/site/values/${valueId}`, T)).status, 200);
  });

  await check('items can be deleted', async () => {
    for (const id of created) assert.strictEqual((await call('DELETE', `/admin/site/testimonials/${id}`, T)).status, 200);
    assert.strictEqual((await call('DELETE', `/admin/site/stats/${statId}`, T)).status, 200);
    assert.strictEqual((await call('DELETE', `/admin/site/stats/${statId}`, T)).status, 404);
  });

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll site content checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
