/**
 * Repeated identical critical defect reports must not flood dispatch with duplicate open tasks.
 *   API_URL=http://localhost:4000 DATABASE_URL=... DATABASE_SSL=false node tests/defect_dedupe.test.js
 */
const assert = require('assert');
const { Client } = require('pg');

const API = process.env.API_URL || 'http://localhost:4000';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (use a NON-production database).');

async function call(method, path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
  await db.connect();
  const ch = await call('POST', '/api/v1/auth/login', null, { email: 'chauffeur1@comfortchauffeur.com', password: 'ComfortChauffeur2026!' });
  assert(ch.body.token, 'chauffeur login');
  const ops = await call('POST', '/api/v1/auth/login', null, { email: 'operations@comfortchauffeur.com', password: 'ComfortChauffeur2026!' });
  const veh = (await db.query(`SELECT id FROM physical_vehicles WHERE operating_status = 'active' ORDER BY registration_plate LIMIT 1`)).rows[0];
  assert(veh, 'an active vehicle is needed (seed phase 3 first)');

  const description = `Dedupe test: warning light ${Date.now()}`;
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } };
  const openTasks = async () => (await db.query(
    `SELECT id FROM operational_tasks WHERE task_type = 'defect_reported' AND reference_id = $1 AND description LIKE $2 AND status <> 'resolved'`,
    [veh.id, `%${description}%`])).rowCount;

  const ids = [];
  await check('five identical critical reports are all recorded but raise ONE open dispatch task', async () => {
    for (let i = 0; i < 5; i++) {
      const r = await call('POST', '/api/v1/chauffeur/defects', ch.body.token, { vehicle_id: veh.id, severity: 'critical', description });
      assert([200, 201].includes(r.status), `report ${i}: ${r.status} ${JSON.stringify(r.body)}`);
      ids.push(r.body.id);
    }
    const reports = (await db.query(`SELECT count(*)::int AS n FROM defect_reports WHERE id = ANY($1)`, [ids])).rows[0].n;
    assert.strictEqual(reports, 5, 'every report is kept for the audit trail');
    assert.strictEqual(await openTasks(), 1, 'only one open task');
    const st = (await db.query(`SELECT operating_status FROM physical_vehicles WHERE id = $1`, [veh.id])).rows[0].operating_status;
    assert.strictEqual(st, 'maintenance');
  });

  await check('a different defect on the same vehicle still raises its own task', async () => {
    const other = description + ' (second fault)';
    await call('POST', '/api/v1/chauffeur/defects', ch.body.token, { vehicle_id: veh.id, severity: 'critical', description: other });
    const n = (await db.query(`SELECT count(*)::int AS n FROM operational_tasks WHERE reference_id = $1 AND description LIKE $2 AND status <> 'resolved'`, [veh.id, `%${other}%`])).rows[0].n;
    assert.strictEqual(n, 1);
    ids.push((await db.query(`SELECT id FROM defect_reports WHERE vehicle_id = $1 AND description = $2 ORDER BY created_at DESC LIMIT 1`, [veh.id, other])).rows[0].id);
  });

  await check('resolving every critical defect restores the vehicle and closes its escalations', async () => {
    const all = (await db.query(`SELECT id FROM defect_reports WHERE vehicle_id = $1 AND severity = 'critical' AND status <> 'resolved'`, [veh.id])).rows;
    for (const d of all) {
      const r = await call('POST', `/admin/resources/defects/${d.id}/resolve`, ops.body.token, { action_taken: 'Test cleanup' });
      assert.strictEqual(r.status, 201, JSON.stringify(r.body));
    }
    const st = (await db.query(`SELECT operating_status FROM physical_vehicles WHERE id = $1`, [veh.id])).rows[0].operating_status;
    assert.strictEqual(st, 'active');
    const open = (await db.query(`SELECT count(*)::int AS n FROM operational_tasks WHERE task_type = 'defect_reported' AND reference_id = $1 AND status <> 'resolved'`, [veh.id])).rows[0].n;
    assert.strictEqual(open, 0, 'no open defect tasks may remain');
  });

  await db.end();
  console.log(failed ? `\n${failed} check(s) failed` : '\nAll defect de-duplication checks passed.');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
