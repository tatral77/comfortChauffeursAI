/**
 * Fare rules from the Booking Fare Guide: per-mile and hourly rates per vehicle, empty return at half rate, return journeys at the
 * full rate, VAT shown separately, and the charges worked out after the trip. Pure calculation, no database or API needed.
 * Needs apps/api/dist built (npx nest build).
 */
const assert = require('assert');
const c = require('../apps/api/dist/places/fare-calculator');

let failed = 0;
const check = (name, fn) => { try { fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

// S-Class figures from the guide: £3.50 a mile, £75 an hour, £50 an hour waiting (45 minutes free, then 15-minute steps).
const S = { perMilePence: 350, emptyReturnPercent: 50, hourlyRatePence: 7500, waitingRatePerHourPence: 5000, waitingFreeMinutes: 45, waitingIncrementMinutes: 15, includedMilesPerHour: 10, minimumHours: 3 };

check('17-mile one-way: £59.50 + £29.75 empty return = £89.25, VAT £17.85, total £107.10', () => {
  const f = c.withVat(c.distanceLines(S, [17], false));
  assert.deepStrictEqual(f.lines.map((l) => l.amountPence), [5950, 2975]);
  assert.strictEqual(f.netPence, 8925);
  assert.strictEqual(f.vatPence, 1785);
  assert.strictEqual(f.totalPence, 10710);
});

check('100-mile one-way with empty return: £350 + £175 = £525, VAT £105, total £630', () => {
  const f = c.withVat(c.distanceLines(S, [100], false));
  assert.strictEqual(f.netPence, 52500);
  assert.strictEqual(f.vatPence, 10500);
  assert.strictEqual(f.totalPence, 63000);
});

check('return journey: 110 passenger miles at the full rate, no empty return: £385, VAT £77, total £462', () => {
  const f = c.withVat(c.distanceLines(S, [55, 55], true));
  assert.strictEqual(f.lines.length, 1);
  assert.strictEqual(f.netPence, 38500);
  assert.strictEqual(f.vatPence, 7700);
  assert.strictEqual(f.totalPence, 46200);
});

check('a return leg to a different place is charged on its own miles', () => {
  const f = c.withVat(c.distanceLines(S, [20, 12.5], true));
  assert.strictEqual(f.netPence, Math.round(32.5 * 350));
});

check('hourly: 3 hours = £225, VAT £45, total £270; two hours is lifted to the 3-hour minimum', () => {
  const h = c.hourlyLines(S, 3);
  const f = c.withVat(h.lines);
  assert.strictEqual(f.netPence, 22500);
  assert.strictEqual(f.totalPence, 27000);
  assert.strictEqual(h.includedMiles, 30);
  assert.strictEqual(c.hourlyLines(S, 2).billableHours, 3);
});

check('waiting: 45 minutes free, 60 = £12.50, 75 = £25, 90 = £37.50', () => {
  assert.strictEqual(c.waitingCharge(S, 45), null);
  assert.strictEqual(c.waitingCharge(S, 60).netPence, 1250);
  assert.strictEqual(c.waitingCharge(S, 75).netPence, 2500);
  assert.strictEqual(c.waitingCharge(S, 90).netPence, 3750);
  assert.strictEqual(c.waitingCharge(S, 61).netPence, 2500, 'each started 15 minutes is charged');
});

const at = (h, m = 0) => new Date(Date.UTC(2026, 10, 30, h, m));
const hourly = (over) => ({ kind: 'hourly', bookedHours: 3, startMileage: 1000, endMileage: 1030, startedAt: at(9), endedAt: at(12), waitingMinutes: 0, parkingPence: 0, tollPence: 0, ...over });

check('hourly: 3 hours and 30 miles is within the booking, nothing extra', () => {
  assert.deepStrictEqual(c.postTripCharges(S, hourly()).charges, []);
});

check('hourly: 36 miles in 3 hours = 6 extra miles = £21', () => {
  const r = c.postTripCharges(S, hourly({ endMileage: 1036 }));
  assert.strictEqual(r.charges.length, 1);
  assert.strictEqual(r.charges[0].type, 'extra_miles');
  assert.strictEqual(r.charges[0].netPence, 2100);
});

check('hourly: runs to 5 hours with 48 miles = 2 extra hours (£150), no extra miles', () => {
  const r = c.postTripCharges(S, hourly({ endedAt: at(14), endMileage: 1048 }));
  assert.deepStrictEqual(r.charges.map((x) => [x.type, x.netPence]), [['extra_time', 15000]]);
});

check('hourly: runs to 5 hours with 60 miles = £150 for the time plus 10 extra miles = £35', () => {
  const r = c.postTripCharges(S, hourly({ endedAt: at(14), endMileage: 1060 }));
  assert.deepStrictEqual(r.charges.map((x) => [x.type, x.netPence]), [['extra_time', 15000], ['extra_miles', 3500]]);
});

check('hourly: extra time is charged per started 15 minutes', () => {
  const r = c.postTripCharges(S, hourly({ endedAt: at(12, 10) }));
  assert.strictEqual(r.charges[0].netPence, 1875);
});

check('distance: waiting, parking and tolls follow the trip; parking and tolls carry no VAT by default', () => {
  const r = c.postTripCharges(S, { kind: 'distance', quotedMiles: 17, startMileage: 500, endMileage: 517, startedAt: at(9), endedAt: at(10), waitingMinutes: 90, parkingPence: 1500, tollPence: 700 });
  assert.deepStrictEqual(r.charges.map((x) => [x.type, x.netPence]), [['waiting', 3750], ['parking', 1500], ['toll', 700]]);
  assert.strictEqual(c.vatOn(3750, 'waiting'), 750);
  assert.strictEqual(c.vatOn(1500, 'parking'), 0);
  assert.strictEqual(r.varianceFlag, null);
});

check('distance: far more miles than quoted is flagged for the office', () => {
  const r = c.postTripCharges(S, { kind: 'distance', quotedMiles: 17, startMileage: 500, endMileage: 530, startedAt: null, endedAt: null, waitingMinutes: 0, parkingPence: 0, tollPence: 0 });
  assert.ok(r.varianceFlag);
});

check('optional extras are before VAT and taxed with the fare', () => {
  const rules = [{ code: 'child_seat', name: 'Child seat', chargeType: 'per_unit', amountPence: 800, percent: 0, serviceTypes: [], mandatory: false, windowStart: null, windowEnd: null }];
  const lines = [...c.distanceLines(S, [17], false), ...c.extraLines(8925, rules, 'point-to-point', null, { childSeats: 2 })];
  const f = c.withVat(lines);
  assert.strictEqual(f.netPence, 8925 + 1600);
  assert.strictEqual(f.vatPence, Math.round((8925 + 1600) * 0.2));
});

if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
console.log('\nAll per-vehicle fare checks passed');
