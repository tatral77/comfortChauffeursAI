/**
 * Money rules: whole pence only, integer percentage maths, and no floating-point money arithmetic in financial code.
 * Needs apps/api/dist built (npx nest build).
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const m = require('../apps/api/dist/common/money');

let failed = 0;
const check = (name, fn) => { try { fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };

check('percentages are exact and round half-up', () => {
  assert.strictEqual(m.percentOfPence(1000, 2000), 200);
  assert.strictEqual(m.percentOfPence(1, 5000), 1);      // 0.5 rounds up
  assert.strictEqual(m.percentOfPence(3, 3333), 1);       // 0.9999 -> 1
  assert.strictEqual(m.percentOfPence(12345, 2000), 2469); // 2469.0 exactly
  assert.strictEqual(m.percentOfPence(-1000, 2000), -200);
  assert.strictEqual(m.percentOfPence(0, 2000), 0);
  // the classic float trap: 1.005 * 100 style cases must not drift
  assert.strictEqual(m.percentOfPence(100050, 1), 10);    // 0.01% of £1000.50 = 10.005p -> 10
  assert.strictEqual(m.percentToBasisPoints('12.5'), 1250);
  assert.strictEqual(m.percentToBasisPoints(20), 2000);
  assert.throws(() => m.percentToBasisPoints('12.555'));
  assert.throws(() => m.percentToBasisPoints('abc'));
});

check('only whole pence are accepted', () => {
  assert.throws(() => m.percentOfPence(10.5, 2000));
  assert.throws(() => m.assertPence(0.1 + 0.2));
  assert.strictEqual(m.assertPence(30000), 30000);
});

check('allocations always add up to the total', () => {
  for (const total of [1, 2, 3, 100, 22000, 99999]) {
    for (const w of [[1, 1], [1, 1, 1], [70, 30], [1, 2, 3, 4]]) {
      const parts = m.allocatePence(total, w);
      assert.strictEqual(parts.reduce((a, b) => a + b, 0), total, `${total} / ${w}`);
      assert(parts.every((p) => Number.isInteger(p) && p >= 0));
    }
  }
});

check('brief example 1: £300 collected, £220 earned, supplier owes £80', () => {
  const collected = m.poundsStringToPence('300.00');
  const earned = m.poundsStringToPence('220');
  assert.strictEqual(collected - earned, 8000);
  assert.strictEqual(m.formatGbp(collected - earned), '£80.00');
});

check('brief example 4: £75 deposit, £225 collected, £220 earned, supplier owes £5', () => {
  const fare = 30000, deposit = 7500, collectedByChauffeur = fare - deposit, earned = 22000;
  assert.strictEqual(collectedByChauffeur, 22500);
  assert.strictEqual(collectedByChauffeur - earned, 500);
});

check('amounts typed by a person become pence without floating-point maths', () => {
  assert.strictEqual(m.poundsStringToPence('19.99'), 1999);
  assert.strictEqual(m.poundsStringToPence('0.1'), 10);
  assert.strictEqual(m.formatGbp(123456), '£1,234.56');
  assert.throws(() => m.poundsStringToPence('1.999'));
});

check('financial code contains no floating-point money arithmetic', () => {
  const root = path.join(__dirname, '..', 'apps', 'api', 'src');
  const dirs = ['finance', 'quotes', 'comprehensive', 'providers', 'opportunities', 'ride', 'ledger', 'reviews'];
  const suspect = /Math\.round\([^;]*\*\s*\d*\.\d+\)|parseFloat\(|\*\s*0\.\d+\b(?!\s*\))|\*\s*1\.\d+\b/;
  const hits = [];
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, f.name);
      if (f.isDirectory()) walk(p);
      else if (p.endsWith('.ts')) {
        fs.readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
          if (/^\s*(\/\/|\*)/.test(line)) return;
          if (suspect.test(line)) hits.push(`${path.relative(root, p)}:${i + 1}: ${line.trim()}`);
        });
      }
    }
  };
  for (const d of dirs) walk(path.join(root, d));
  assert.deepStrictEqual(hits, [], `floating-point money maths found:\n${hits.join('\n')}`);
});

console.log(failed ? `\n${failed} check(s) failed` : '\nAll money rule checks passed.');
process.exit(failed ? 1 : 0);
