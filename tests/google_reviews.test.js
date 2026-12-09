/**
 * The Google rating and reviews on the home page: shaped from Google's answer, kept for 12 hours, nothing filtered out, quiet when
 * Google is not set up or fails. Runs the service in this process with a stand-in for Google (needs apps/api/dist built).
 *   node tests/google_reviews.test.js
 */
const assert = require('assert');
const { PlacesService } = require('../apps/api/dist/places/places.service');
let failed = 0;
const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.stack || e.message}`); } };
const realFetch = global.fetch;
const sample = {
  rating: 4.76, userRatingCount: 128, googleMapsUri: 'https://maps.google.com/?cid=123',
  reviews: [
    { rating: 5, text: { text: 'Superb chauffeur.' }, authorAttribution: { displayName: 'Ann B' }, relativePublishTimeDescription: 'a week ago' },
    { rating: 2, text: { text: 'Late by ten minutes.' }, authorAttribution: { displayName: 'Carl D' }, relativePublishTimeDescription: '2 months ago' },
    { rating: 5, text: { text: '' }, authorAttribution: { displayName: 'No Text' } },
    ...Array.from({ length: 6 }, (_, i) => ({ rating: 4, text: { text: `Review ${i}` }, authorAttribution: { displayName: `U${i}` }, relativePublishTimeDescription: 'x' }))
  ]
};
(async () => {
  await check('without a place id or key it says not available and never calls Google', async () => {
    delete process.env.GOOGLE_PLACE_ID; process.env.GOOGLE_MAPS_API_KEY = 'k';
    let calls = 0; global.fetch = async () => { calls++; return { ok: true, json: async () => sample }; };
    try { const r = await new PlacesService().googleReviews(); assert.deepStrictEqual(r, { available: false }); assert.strictEqual(calls, 0); } finally { global.fetch = realFetch; }
  });
  await check('Google\'s answer becomes a rating, a count, links and at most five reviews, with the low review kept and empty ones dropped', async () => {
    process.env.GOOGLE_PLACE_ID = 'ChIJabcdefghijk'; process.env.GOOGLE_MAPS_API_KEY = 'k';
    let calls = 0, url = '', headers = {};
    global.fetch = async (u, init) => { calls++; url = u; headers = init.headers; return { ok: true, json: async () => sample }; };
    try {
      const s = new PlacesService();
      const r = await s.googleReviews();
      assert.strictEqual(r.available, true); assert.strictEqual(r.rating, 4.8); assert.strictEqual(r.total, 128);
      assert.strictEqual(r.writeReviewUrl, 'https://search.google.com/local/writereview?placeid=ChIJabcdefghijk');
      assert.strictEqual(r.mapsUrl, 'https://maps.google.com/?cid=123');
      assert.strictEqual(r.reviews.length, 5);
      assert.ok(r.reviews.some((x) => x.rating === 2 && /Late/.test(x.text)), 'the 2-star review is shown');
      assert.ok(!r.reviews.some((x) => x.author === 'No Text'));
      assert.ok(url.includes('/places/ChIJabcdefghijk') && headers['X-Goog-Api-Key'] === 'k');
      await s.googleReviews(); await s.googleReviews();
      assert.strictEqual(calls, 1, 'the second and third call come from the kept copy');
    } finally { global.fetch = realFetch; }
  });
  await check('a Google failure gives not available (not an error) and is not retried at once', async () => {
    process.env.GOOGLE_PLACE_ID = 'ChIJabcdefghijk';
    let calls = 0; global.fetch = async () => { calls++; return { ok: false, status: 403, text: async () => 'denied' }; };
    try {
      const s = new PlacesService();
      assert.deepStrictEqual(await s.googleReviews(), { available: false });
      await s.googleReviews(); assert.strictEqual(calls, 1);
      global.fetch = async () => { throw new Error('network down'); };
      const s2 = new PlacesService();
      assert.deepStrictEqual(await s2.googleReviews(), { available: false });
    } finally { global.fetch = realFetch; }
  });
  await check('an answer with no rating is treated as not available', async () => {
    process.env.GOOGLE_PLACE_ID = 'ChIJabcdefghijk';
    global.fetch = async () => ({ ok: true, json: async () => ({ reviews: [] }) });
    try { assert.deepStrictEqual(await new PlacesService().googleReviews(), { available: false }); } finally { global.fetch = realFetch; }
  });
  if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
  console.log('\nAll Google reviews checks passed');
})();
