/**
 * Fleet management: website listing CRUD, image gallery (upload, primary, reorder, delete), public API output,
 * and the admin-only vehicle records (MOT, tax, insurance, servicing, finance).
 *
 *   ENV_FILE=.env.capture PORT=4012 node apps/api/dist/main
 *   API_URL=http://localhost:4012 node tests/fleet_admin.test.js
 */
const assert = require('assert');
const crypto = require('crypto');

const API = process.env.API_URL || 'http://localhost:4000';

async function call(method, path, token, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...(body && !isBuf ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body ? (isBuf ? body : JSON.stringify(body)) : undefined
  });
  const ct = res.headers.get('content-type') || '';
  return { status: res.status, headers: res.headers, body: ct.includes('json') ? await res.json().catch(() => ({})) : Buffer.from(await res.arrayBuffer()) };
}

// A valid 1x1 PNG, made unique per call so every upload is a distinct object.
function png(tag) {
  const base = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  return Buffer.concat([base, Buffer.from(tag)]);
}

(async () => {
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

  const health = await call('GET', '/api/v1/health');
  assert.strictEqual(health.status, 200, 'API reachable');
  const ops = await call('POST', '/api/v1/auth/login', null, { email: 'operations@comfortchauffeur.com', password: 'ComfortChauffeur2026!' });
  assert(ops.body.token, 'operations login (seed users required)');
  const T = ops.body.token;
  const adm = await call('POST', '/api/v1/auth/login', null, { email: 'admin@comfortchauffeur.com', password: 'ComfortChauffeur2026!' });
  assert(adm.body.token, 'admin login');
  const A = adm.body.token;
  const stamp = crypto.randomBytes(4).toString('hex');
  const cust = await call('POST', '/api/v1/auth/register', null, { email: `fleet.${stamp}@example.test`, password: 'FleetTest-Pass-99', fullName: 'Fleet Tester' });
  const C = cust.body.token;

  const listing = {
    slug: `test-model-${stamp}`, displayName: `Test Model ${stamp}`, category: 'Executive Saloon',
    shortDescription: 'Short text', fullDescription: 'Full description text',
    features: ['Leather seats', 'Wi-Fi'], bestFor: ['Business trips'],
    featureGroups: [{ title: 'Interior', items: ['Leather seats', 'Ambient lighting'] }, { title: 'Safety', items: ['Active Brake Assist'] }],
    fuelType: 'diesel', transmission: 'automatic',
    publishedHourlyRatePence: 6500, publishedMinHours: 4, publishedSeatLabel: '3 Seats', publishedBagLabel: '2 Bags',
    verifiedPassengerCapacity: 3, verifiedLuggageRules: 'Two large cases', operationalReviewRequired: true, active: true, displayOrder: 50,
    seoTitle: 'SEO title', seoDescription: 'SEO description',
    priceSchedule: { tenHourDayPence: 60000, excessHourPence: 6500, outsideLondonPerMilePence: 350, airportTransfersToMayfair: { lhrPence: 12000, gatwickPence: 18000, stanstedPence: 19000, lutonPence: 17000 } }
  };
  let id;
  const imgs = [];

  await check('only staff can use fleet admin endpoints', async () => {
    assert.strictEqual((await call('GET', '/admin/fleet/listings')).status, 401);
    assert.strictEqual((await call('GET', '/admin/fleet/listings', C)).status, 403);
    assert.strictEqual((await call('POST', '/admin/fleet/listings', C, listing)).status, 403);
  });

  await check('staff can create a listing with every website field', async () => {
    const r = await call('POST', '/admin/fleet/listings', T, listing);
    assert.strictEqual(r.status, 201, JSON.stringify(r.body));
    id = r.body.id;
    for (const k of ['slug', 'displayName', 'category', 'shortDescription', 'fullDescription', 'publishedMinHours', 'publishedSeatLabel', 'publishedBagLabel', 'verifiedLuggageRules', 'displayOrder', 'seoTitle', 'seoDescription']) {
      assert.deepStrictEqual(r.body[k], listing[k], k);
    }
    assert.deepStrictEqual(r.body.features, listing.features);
    assert.deepStrictEqual(r.body.bestFor, listing.bestFor);
    assert.deepStrictEqual(r.body.featureGroups, listing.featureGroups);
    assert.strictEqual(r.body.fuelType, 'diesel');
    assert.strictEqual(r.body.transmission, 'automatic');
    assert.deepStrictEqual(r.body.priceSchedule, listing.priceSchedule);
    assert.deepStrictEqual(r.body.images, []);
  });

  await check('duplicate slug, bad slug, missing and unknown fields are rejected', async () => {
    assert.strictEqual((await call('POST', '/admin/fleet/listings', T, listing)).status, 409);
    assert.strictEqual((await call('POST', '/admin/fleet/listings', T, { ...listing, slug: 'Bad Slug!' })).status, 400);
    assert.strictEqual((await call('POST', '/admin/fleet/listings', T, { slug: `x-${stamp}` })).status, 400);
    assert.strictEqual((await call('PUT', `/admin/fleet/listings/${id}`, T, { notAField: 1 })).status, 400);
  });

  await check('feature groups, fuel and transmission are validated and can be edited or cleared', async () => {
    assert.strictEqual((await call('PUT', `/admin/fleet/listings/${id}`, T, { fuelType: 'steam' })).status, 400, 'fuel list');
    assert.strictEqual((await call('PUT', `/admin/fleet/listings/${id}`, T, { transmission: 'cvt' })).status, 400, 'transmission list');
    assert.strictEqual((await call('PUT', `/admin/fleet/listings/${id}`, T, { featureGroups: [{ title: 'No items' }] })).status, 400, 'group needs items');
    assert.strictEqual((await call('PUT', `/admin/fleet/listings/${id}`, T, { featureGroups: Array.from({ length: 13 }, (_, i) => ({ title: `G${i}`, items: ['x'] })) })).status, 400, 'at most 12 groups');
    const ok = await call('PUT', `/admin/fleet/listings/${id}`, T, { featureGroups: [{ title: 'Technology', items: ['MBUX', 'Voice control'] }], fuelType: 'plug_in_hybrid', transmission: null });
    assert.strictEqual(ok.status, 200, JSON.stringify(ok.body));
    assert.deepStrictEqual(ok.body.featureGroups, [{ title: 'Technology', items: ['MBUX', 'Voice control'] }]);
    assert.strictEqual(ok.body.fuelType, 'plug_in_hybrid');
    assert.strictEqual(ok.body.transmission, null);
    const back = await call('PUT', `/admin/fleet/listings/${id}`, T, listing && { featureGroups: listing.featureGroups, fuelType: 'diesel', transmission: 'automatic' });
    assert.strictEqual(back.status, 200);
  });

  await check('a listing can be edited (partial update)', async () => {
    const r = await call('PUT', `/admin/fleet/listings/${id}`, T, { shortDescription: 'Edited', publishedHourlyRatePence: 7000, features: ['A', 'B', 'C'] });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.shortDescription, 'Edited');
    assert.strictEqual(r.body.publishedHourlyRatePence, 7000);
    assert.deepStrictEqual(r.body.features, ['A', 'B', 'C']);
    assert.strictEqual(r.body.displayName, listing.displayName, 'untouched fields keep their value');
  });

  await check('image upload: first image becomes primary, files are validated', async () => {
    const a = await call('POST', `/admin/fleet/listings/${id}/images?alt=Front%20view`, T, png('a'), { 'Content-Type': 'image/png' });
    assert.strictEqual(a.status, 201, JSON.stringify(a.body));
    assert.strictEqual(a.body.isPrimary, true);
    assert.strictEqual(a.body.altText, 'Front view');
    imgs.push(a.body);
    const b = await call('POST', `/admin/fleet/listings/${id}/images`, T, png('b'), { 'Content-Type': 'image/png' });
    assert.strictEqual(b.status, 201);
    assert.strictEqual(b.body.isPrimary, false);
    imgs.push(b.body);
    const c = await call('POST', `/admin/fleet/listings/${id}/images`, T, png('c'), { 'Content-Type': 'image/png' });
    imgs.push(c.body);

    assert.strictEqual((await call('POST', `/admin/fleet/listings/${id}/images`, T, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), { 'Content-Type': 'image/svg+xml' })).status, 400, 'svg refused');
    assert.strictEqual((await call('POST', `/admin/fleet/listings/${id}/images`, T, Buffer.from('this is not an image at all'), { 'Content-Type': 'image/png' })).status, 400, 'wrong bytes refused');
    assert.strictEqual((await call('POST', `/admin/fleet/listings/${id}/images`, T, Buffer.alloc(9 * 1024 * 1024, 1), { 'Content-Type': 'image/png' })).status >= 400, true, 'oversize refused');
    assert.strictEqual((await call('POST', `/admin/fleet/listings/${id}/images`, C, png('x'), { 'Content-Type': 'image/png' })).status, 403);
  });

  await check('public API lists the gallery with the primary image first, and serves the files', async () => {
    const r = await call('GET', `/api/v1/vehicles/${listing.slug}`);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.images.length, 3);
    assert.strictEqual(r.body.images[0].id, imgs[0].id);
    assert.strictEqual(r.body.images[0].isPrimary, true);
    assert.strictEqual(r.body.publicImagePath, r.body.images[0].url, 'card image = primary image');
    assert.deepStrictEqual(r.body.bestFor, ['Business trips']);
    assert.deepStrictEqual(r.body.featureGroups, listing.featureGroups, 'public page gets the feature groups');
    assert.strictEqual(r.body.fuelType, 'diesel');
    assert.strictEqual(r.body.transmission, 'automatic');
    const file = await call('GET', `/api/v1/vehicles/media/${imgs[0].id}`);
    assert.strictEqual(file.status, 200);
    assert.strictEqual(file.headers.get('content-type'), 'image/png');
    assert(/immutable/.test(file.headers.get('cache-control')));
    assert.strictEqual((await call('GET', `/api/v1/vehicles/media/${crypto.randomUUID()}`)).status, 404);
  });

  await check('choosing another primary image changes the card image', async () => {
    const r = await call('POST', `/admin/fleet/listings/${id}/images/${imgs[2].id}/primary`, T);
    assert.strictEqual(r.status, 201, JSON.stringify(r.body));
    const pub = (await call('GET', `/api/v1/vehicles/${listing.slug}`)).body;
    assert.strictEqual(pub.images[0].id, imgs[2].id);
    assert.strictEqual(pub.publicImagePath, pub.images[0].url);
    assert.strictEqual(pub.images.filter((i) => i.isPrimary).length, 1, 'exactly one primary');
    const list = (await call('GET', '/api/v1/vehicles')).body.find((v) => v.slug === listing.slug);
    assert.strictEqual(list.publicImagePath, pub.images[0].url, 'fleet cards use the primary image');
  });

  await check('images can be reordered and captioned', async () => {
    const order = [imgs[1].id, imgs[0].id, imgs[2].id];
    const r = await call('PUT', `/admin/fleet/listings/${id}/images-order`, T, { imageIds: order });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    const secondary = r.body.images.filter((i) => !i.isPrimary).map((i) => i.id);
    assert.deepStrictEqual(secondary, [imgs[1].id, imgs[0].id], 'non-primary images follow the chosen order');
    assert.strictEqual((await call('PUT', `/admin/fleet/listings/${id}/images-order`, T, { imageIds: [imgs[0].id] })).status, 400, 'must list every image');
    const alt = await call('PUT', `/admin/fleet/listings/${id}/images/${imgs[1].id}`, T, { altText: 'Rear seats' });
    assert.strictEqual(alt.body.altText, 'Rear seats');
  });

  await check('deleting the primary image promotes another; the file is gone', async () => {
    const r = await call('DELETE', `/admin/fleet/listings/${id}/images/${imgs[2].id}`, T);
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.images.length, 2);
    assert.strictEqual(r.body.images.filter((i) => i.isPrimary).length, 1, 'a new primary exists');
    assert.strictEqual((await call('GET', `/api/v1/vehicles/media/${imgs[2].id}`)).status, 404);
  });

  await check('an inactive listing disappears from the public site', async () => {
    assert.strictEqual((await call('PUT', `/admin/fleet/listings/${id}`, T, { active: false })).status, 200);
    assert.strictEqual((await call('GET', `/api/v1/vehicles/${listing.slug}`)).status, 404);
    assert(!(await call('GET', '/api/v1/vehicles')).body.some((v) => v.slug === listing.slug));
    assert((await call('GET', '/admin/fleet/listings', T)).body.some((v) => v.id === id), 'still visible to staff');
  });

  let vid;
  const plate = `T${stamp.toUpperCase()}`.slice(0, 8);
  await check('admin-only vehicle records hold every compliance field', async () => {
    const body = {
      marketing_vehicle_id: id, registration_plate: plate, make: 'Mercedes-Benz', model: 'Test', year: 2024, colour: 'Black', seating_capacity: 3,
      large_luggage_capacity: 2, cabin_luggage_capacity: 2, operating_status: 'active', ownership_type: 'financed', amenities: ['Wi-Fi'],
      mot_expiry_date: '2027-03-01', insurance_expiry_date: '2027-04-01', phv_licence_expiry_date: '2027-05-01', phv_licence_number: 'PHV-1',
      notes: 'Internal note', vin: 'WDD2222221A123456', fuel_type: 'hybrid', transmission: 'automatic', odometer_miles: 12345, ulez_compliant: true,
      mot_last_test_date: '2026-03-01', mot_certificate_number: 'MOT-998', road_tax_expiry_date: '2027-02-01', insurance_provider: 'Test Insurer',
      insurance_policy_number: 'POL-1', last_service_date: '2026-06-01', next_service_due_date: '2027-06-01', next_service_due_miles: 20000,
      purchase_date: '2024-05-01', purchase_price_pence: 6500000, finance_provider: 'Test Finance', finance_monthly_pence: 90000, finance_end_date: '2028-05-01'
    };
    const r = await call('POST', '/admin/fleet/vehicles', T, body);
    assert.strictEqual(r.status, 201, JSON.stringify(r.body));
    vid = r.body.id;
    assert.strictEqual(r.body.marketing_vehicle_id, id);
    assert.strictEqual(r.body.vin, body.vin);
    assert.strictEqual(r.body.mot_certificate_number, 'MOT-998');
    assert.strictEqual(r.body.purchase_price_pence, 6500000);
    assert.strictEqual(r.body.marketing_vehicle_name, listing.displayName);
    assert.strictEqual((await call('POST', '/admin/fleet/vehicles', T, body)).status, 409, 'duplicate plate');
    assert.strictEqual((await call('POST', '/admin/fleet/vehicles', C, body)).status, 403);
    assert.strictEqual((await call('POST', '/admin/fleet/vehicles', T, { ...body, registration_plate: 'ZZ99 ZZZ', mot_expiry_date: 'not-a-date' })).status, 400);
  });

  await check('vehicle records can be edited, and optional values cleared', async () => {
    const r = await call('PUT', `/admin/fleet/vehicles/${vid}`, T, { mot_expiry_date: '2028-01-01', odometer_miles: 13000, finance_end_date: null, notes: null, operating_status: 'maintenance' });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.mot_expiry_date, '2028-01-01', 'calendar dates are plain YYYY-MM-DD');
    assert.strictEqual(r.body.odometer_miles, 13000);
    assert.strictEqual(r.body.finance_end_date, null);
    assert.strictEqual(r.body.notes, null);
    assert.strictEqual(r.body.operating_status, 'maintenance');
    assert.strictEqual((await call('PUT', `/admin/fleet/vehicles/${vid}`, T, { mot_expiry_date: null })).status, 400, 'MOT date is mandatory');
    assert.strictEqual((await call('PUT', `/admin/fleet/vehicles/${vid}`, T, { operating_status: 'flying' })).status, 400);
  });

  await check('seeded listings with non-RFC ids can be opened and linked (regression)', async () => {
    const seeded = 'd12a6789-4c5d-6e7f-0a1b-223344556677';
    const g = await call('GET', `/admin/fleet/listings/${seeded}`, T);
    assert.strictEqual(g.status, 200, JSON.stringify(g.body));
    const r = await call('PUT', `/admin/fleet/vehicles/${vid}`, T, { marketing_vehicle_id: seeded });
    assert.strictEqual(r.status, 200, JSON.stringify(r.body));
    assert.strictEqual((await call('PUT', `/admin/fleet/vehicles/${vid}`, T, { marketing_vehicle_id: id })).status, 200);
    assert.strictEqual((await call('PUT', `/admin/fleet/vehicles/${vid}`, T, { marketing_vehicle_id: 'nope' })).status, 400);
  });

  await check('admin resources list still returns the new fields', async () => {
    const r = await call('GET', '/admin/resources/vehicles', T);
    const row = r.body.find((v) => v.id === vid);
    assert(row && row.vin && row.mot_certificate_number, 'list carries admin-only fields');
  });

  await check('a listing in use by a fleet vehicle cannot be deleted; an unused one can', async () => {
    assert.strictEqual((await call('DELETE', `/admin/fleet/listings/${id}`, T)).status, 403, 'only admins may delete');
    assert.strictEqual((await call('DELETE', `/admin/fleet/listings/${id}`, A)).status, 409);
    const spare = await call('POST', '/admin/fleet/listings', T, { ...listing, slug: `spare-${stamp}`, displayName: `Spare ${stamp}` });
    await call('POST', `/admin/fleet/listings/${spare.body.id}/images`, T, png('s'), { 'Content-Type': 'image/png' });
    assert.strictEqual((await call('DELETE', `/admin/fleet/listings/${spare.body.id}`, A)).status, 200);
    assert.strictEqual((await call('GET', `/admin/fleet/listings/${spare.body.id}`, T)).status, 404);
  });

  console.log(failed ? `\n${failed} check(s) failed` : '\nAll fleet admin checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
