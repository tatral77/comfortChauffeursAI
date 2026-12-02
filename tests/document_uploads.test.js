/**
 * Secure compliance document upload suite (WP-1.6).
 * Needs an API using the LOCAL storage driver (STORAGE_DRIVER=local) on a NON-production database.
 *
 *   API_URL=http://localhost:4000 node tests/document_uploads.test.js
 */
const assert = require('assert');
const crypto = require('crypto');

const API = process.env.API_URL || 'http://localhost:4000';
const PASSWORD = 'Password123!';
const stamp = Date.now();

async function call(method, path, { token, body, raw, type } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (raw !== undefined) { headers['Content-Type'] = type; payload = raw; }
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(`${API}${path}`, { method, headers, body: payload });
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, body: data, headers: res.headers };
}

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), crypto.randomBytes(64)]);
const EICAR = Buffer.from('%PDF-1.4\n% X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*\n%%EOF');
const PDF_JS = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/OpenAction<</S/JavaScript/JS(app.alert(1))>>>>endobj\n%%EOF\n');

async function upload(token, bytes, mime, extra = {}) {
  const init = await call('POST', '/api/v1/providers/documents/uploads', {
    token,
    body: { documentType: 'tfl_operator_licence', documentName: 'licence.pdf', mimeType: mime, sizeBytes: bytes.length, expiryDate: '2029-01-31', ...extra }
  });
  if (init.status !== 201) return { init };
  const put = await call('PUT', init.body.upload.path, { token, raw: bytes, type: mime });
  return { init, put };
}

async function actor(label, apply) {
  const email = `${label}_${stamp}_${crypto.randomBytes(3).toString('hex')}@example.com`;
  const reg = await call('POST', '/api/v1/auth/register', { body: { email, password: PASSWORD, fullName: `Doc ${label}` } });
  assert.strictEqual(reg.status, 201, `register ${label}`);
  let token = reg.body.token;
  let app = null;
  if (apply) {
    app = await call('POST', '/api/v1/work-with-us/apply', {
      token,
      body: { applicantType: 'independent_chauffeur', contactName: `Doc ${label}`, contactEmail: email, contactPhone: '07700900111',
              addressLine1: '1 Test St', city: 'London', postcode: 'W1J 6BL', phvDriverLicenceNumber: `PHV-${label}`, phvDriverLicenceExpiry: '2029-12-31' }
    });
    assert(app.status < 300, `apply ${label}: ${JSON.stringify(app.body)}`);
  }
  return { email, token, userId: reg.body.user.id, app: app && app.body };
}

const results = [];
async function check(name, fn) {
  try { await fn(); results.push(true); console.log(`PASS  ${name}`); }
  catch (e) { results.push(false); console.log(`FAIL  ${name}\n      ${e.message}`); }
}

(async () => {
  const admin = await call('POST', '/api/v1/auth/login', { body: { email: 'admin@comfortchauffeur.com', password: 'ComfortChauffeur2026!' } });
  const adminToken = admin.body.token;

  const A = await actor('provA', true);
  const B = await actor('provB', true);
  const applicant = await actor('applicant', true);   // stays unapproved
  const outsider = await actor('outsider', false);    // no application, no provider
  for (const x of [A, B]) {
    const r = await call('POST', `/api/v1/admin/providers/applications/${x.app.id}/review`, { token: adminToken, body: { action: 'approve' } });
    assert(r.status < 300, 'approve');
    x.providerId = r.body.providerId;
    x.token = (await call('POST', '/api/v1/auth/login', { body: { email: x.email, password: PASSWORD } })).body.token;
  }

  let docA;

  await check('legacy endpoint that accepted a client-supplied fileUrl is gone', async () => {
    const r = await call('POST', '/api/v1/providers/documents', { token: A.token, body: { documentType: 'tfl_operator_licence', documentName: 'x', fileUrl: 'https://evil.example/x.pdf' } });
    assert.ok([404, 405].includes(r.status), `got ${r.status}`);
  });

  await check('valid PDF: initiate -> upload -> scanned clean -> awaits staff review (key never exposed)', async () => {
    const { init, put } = await upload(A.token, PDF, 'application/pdf', { expiryDate: '2029-01-31' });
    assert.strictEqual(init.status, 201, JSON.stringify(init.body));
    assert.strictEqual(init.body.document.status, 'upload_pending');
    assert.strictEqual(put.status, 200, JSON.stringify(put.body));
    assert.strictEqual(put.body.status, 'pending_review');
    assert.strictEqual(put.body.scan_status, 'clean');
    assert.strictEqual(put.body.sha256, crypto.createHash('sha256').update(PDF).digest('hex'));
    assert.ok(!('storage_key' in put.body) && !('file_url' in put.body), 'storage details must not leak');
    docA = put.body;
  });

  await check('valid PNG is accepted', async () => {
    const { put } = await upload(A.token, PNG, 'image/png');
    assert.strictEqual(put.status, 200, JSON.stringify(put.body));
  });

  await check('EICAR test virus is rejected and never stored', async () => {
    const { init, put } = await upload(A.token, EICAR, 'application/pdf');
    assert.strictEqual(put.status, 400, JSON.stringify(put.body));
    const list = await call('GET', '/api/v1/providers/documents', { token: A.token });
    const row = list.body.find((d) => d.id === init.body.document.id);
    assert.strictEqual(row.status, 'rejected_unsafe');
    assert.strictEqual(row.scan_status, 'infected');
    const dl = await call('GET', `/api/v1/providers/documents/${row.id}/download`, { token: A.token });
    assert.ok([409, 403].includes(dl.status), 'no file may be downloadable');
  });

  await check('PDF with embedded JavaScript is rejected', async () => {
    const { put } = await upload(A.token, PDF_JS, 'application/pdf');
    assert.strictEqual(put.status, 400);
  });

  await check('type spoofing: executable bytes declared as PDF are rejected', async () => {
    const exe = Buffer.concat([Buffer.from('MZ'), crypto.randomBytes(200)]);
    const { put } = await upload(A.token, exe, 'application/pdf');
    assert.strictEqual(put.status, 400);
  });

  await check('Content-Type header must match the declared type', async () => {
    const init = await call('POST', '/api/v1/providers/documents/uploads', { token: A.token, body: { documentType: 'dbs_certificate', documentName: 'dbs', mimeType: 'application/pdf', sizeBytes: PDF.length } });
    const put = await call('PUT', init.body.upload.path, { token: A.token, raw: PDF, type: 'image/png' });
    assert.strictEqual(put.status, 400);
  });

  await check('size must match the declaration; oversize and disallowed types fail at initiation', async () => {
    const init = await call('POST', '/api/v1/providers/documents/uploads', { token: A.token, body: { documentType: 'dbs_certificate', documentName: 'dbs', mimeType: 'application/pdf', sizeBytes: PDF.length + 5 } });
    const put = await call('PUT', init.body.upload.path, { token: A.token, raw: PDF, type: 'application/pdf' });
    assert.strictEqual(put.status, 400);
    const big = await call('POST', '/api/v1/providers/documents/uploads', { token: A.token, body: { documentType: 'dbs_certificate', documentName: 'big', mimeType: 'application/pdf', sizeBytes: 11 * 1024 * 1024 } });
    assert.strictEqual(big.status, 400);
    const svg = await call('POST', '/api/v1/providers/documents/uploads', { token: A.token, body: { documentType: 'dbs_certificate', documentName: 'x', mimeType: 'image/svg+xml', sizeBytes: 100 } });
    assert.strictEqual(svg.status, 400);
    const badType = await call('POST', '/api/v1/providers/documents/uploads', { token: A.token, body: { documentType: 'passport', documentName: 'x', mimeType: 'application/pdf', sizeBytes: 100 } });
    assert.strictEqual(badType.status, 400);
  });

  await check('a client cannot choose the storage path or URL (unknown fields rejected)', async () => {
    const r = await call('POST', '/api/v1/providers/documents/uploads', { token: A.token, body: { documentType: 'dbs_certificate', documentName: 'x', mimeType: 'application/pdf', sizeBytes: 100, storageKey: '../../etc/passwd', fileUrl: 'https://evil.example/x' } });
    assert.strictEqual(r.status, 400);
  });

  await check('upload is single-use: a second PUT cannot overwrite', async () => {
    const { init, put } = await upload(A.token, PDF, 'application/pdf');
    assert.strictEqual(put.status, 200);
    const again = await call('PUT', init.body.upload.path, { token: A.token, raw: PDF, type: 'application/pdf' });
    assert.strictEqual(again.status, 409);
  });

  await check("another user cannot upload into someone else's document slot", async () => {
    const init = await call('POST', '/api/v1/providers/documents/uploads', { token: A.token, body: { documentType: 'dbs_certificate', documentName: 'x', mimeType: 'application/pdf', sizeBytes: PDF.length } });
    const put = await call('PUT', init.body.upload.path, { token: B.token, raw: PDF, type: 'application/pdf' });
    assert.strictEqual(put.status, 404);
  });

  await check('provider cannot attach documents to another provider\'s chauffeur/vehicle', async () => {
    const r = await call('POST', '/api/v1/providers/documents/uploads', { token: A.token, body: { documentType: 'mot_certificate', documentName: 'x', expiryDate: '2029-01-31', mimeType: 'application/pdf', sizeBytes: 100, vehicleId: crypto.randomUUID() } });
    assert.strictEqual(r.status, 403);
  });

  await check('Provider B cannot download or list Provider A documents; owner can, via short-lived signed URL', async () => {
    const cross = await call('GET', `/api/v1/providers/documents/${docA.id}/download`, { token: B.token });
    assert.strictEqual(cross.status, 403);
    const listB = await call('GET', '/api/v1/providers/documents', { token: B.token });
    assert.ok(!listB.body.some((d) => d.id === docA.id));
    const own = await call('GET', `/api/v1/providers/documents/${docA.id}/download`, { token: A.token });
    assert.strictEqual(own.status, 200, JSON.stringify(own.body));
    assert.ok(new Date(own.body.expiresAt) - Date.now() <= 61000, 'URL lifetime <= 60s');
    const file = await fetch(own.body.downloadUrl);
    assert.strictEqual(file.status, 200);
    assert.ok(Buffer.from(await file.arrayBuffer()).equals(PDF), 'bytes round-trip intact');
    assert.strictEqual(file.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(/attachment/.test(file.headers.get('content-disposition') || ''));
  });

  await check('signed URLs cannot be forged or altered; anonymous and unrelated users are refused', async () => {
    const own = await call('GET', `/api/v1/providers/documents/${docA.id}/download`, { token: A.token });
    const url = own.body.downloadUrl;
    assert.strictEqual((await fetch(url.slice(0, -3) + 'abc')).status, 404);
    assert.strictEqual((await fetch(url.replace(/\/local\/[^.]+\./, '/local/e30.'))).status, 404);
    assert.strictEqual((await call('GET', `/api/v1/providers/documents/${docA.id}/download`)).status, 401);
    assert.strictEqual((await call('GET', `/api/v1/providers/documents/${docA.id}/download`, { token: outsider.token })).status, 403);
  });

  await check('unapproved applicant can upload only to their OWN application; users with nothing cannot upload', async () => {
    const r = await upload(applicant.token, PDF, 'application/pdf');
    assert.strictEqual(r.put.status, 200, JSON.stringify(r.put && r.put.body));
    assert.strictEqual(r.put.body.application_id, applicant.app.id);
    assert.strictEqual(r.put.body.provider_id, null);
    const none = await call('POST', '/api/v1/providers/documents/uploads', { token: outsider.token, body: { documentType: 'dbs_certificate', documentName: 'x', mimeType: 'application/pdf', sizeBytes: PDF.length } });
    assert.strictEqual(none.status, 403);
    const foreign = await call('POST', '/api/v1/providers/documents/uploads', { token: applicant.token, body: { documentType: 'dbs_certificate', documentName: 'x', mimeType: 'application/pdf', sizeBytes: PDF.length, applicationId: A.app.id } });
    assert.strictEqual(foreign.status, 403, 'cannot target another user\'s application');
  });

  await check('customers without any provider relation cannot reach staff review or rescan', async () => {
    assert.strictEqual((await call('GET', '/api/v1/admin/providers/documents', { token: A.token })).status, 403);
    assert.strictEqual((await call('POST', `/api/v1/admin/providers/documents/${docA.id}/review`, { token: A.token, body: { action: 'approved' } })).status, 403);
    assert.strictEqual((await call('POST', `/api/v1/admin/providers/documents/${docA.id}/rescan`, { token: A.token })).status, 403);
  });

  await check('staff review: approve clean doc; cannot approve twice; rejected/unsafe/legacy cannot be approved', async () => {
    const ok = await call('POST', `/api/v1/admin/providers/documents/${docA.id}/review`, { token: adminToken, body: { action: 'approved', notes: 'checked' } });
    assert.strictEqual(ok.status, 201, JSON.stringify(ok.body));
    assert.strictEqual(ok.body.status, 'approved');
    const twice = await call('POST', `/api/v1/admin/providers/documents/${docA.id}/review`, { token: adminToken, body: { action: 'approved' } });
    assert.strictEqual(twice.status, 409);
    const { init } = await upload(A.token, EICAR, 'application/pdf');
    const unsafe = await call('POST', `/api/v1/admin/providers/documents/${init.body.document.id}/review`, { token: adminToken, body: { action: 'approved' } });
    assert.strictEqual(unsafe.status, 409);
    const pending = await call('POST', '/api/v1/providers/documents/uploads', { token: A.token, body: { documentType: 'dbs_certificate', documentName: 'x', mimeType: 'application/pdf', sizeBytes: PDF.length } });
    const early = await call('POST', `/api/v1/admin/providers/documents/${pending.body.document.id}/review`, { token: adminToken, body: { action: 'approved' } });
    assert.strictEqual(early.status, 409, 'a document with no file cannot be approved');
  });

  await check('"flagged" keeps the document in review (not silently approved or rejected)', async () => {
    const { put } = await upload(A.token, PDF, 'application/pdf');
    const f = await call('POST', `/api/v1/admin/providers/documents/${put.body.id}/review`, { token: adminToken, body: { action: 'flagged', notes: 'blurry' } });
    assert.strictEqual(f.body.status, 'pending_review');
  });

  await check('staff can download for review; every download URL issuance is audited', async () => {
    const r = await call('GET', `/api/v1/providers/documents/${docA.id}/download`, { token: adminToken });
    assert.strictEqual(r.status, 200);
    const aud = await call('GET', '/admin/audit?limit=50', { token: adminToken });
    const list = Array.isArray(aud.body) ? aud.body : aud.body.events || [];
    assert.ok(list.some((e) => (e.action || '').startsWith('document_')), 'document actions appear in the audit log');
  });

  await check('application documents move to the provider when the application is approved', async () => {
    const r = await call('POST', `/api/v1/admin/providers/applications/${applicant.app.id}/review`, { token: adminToken, body: { action: 'approve' } });
    assert.ok(r.status < 300);
    const token = (await call('POST', '/api/v1/auth/login', { body: { email: applicant.email, password: PASSWORD } })).body.token;
    const mine = await call('GET', '/api/v1/providers/documents', { token });
    assert.ok(mine.body.length >= 1 && mine.body.every((d) => d.provider_id === r.body.providerId));
  });

  const failed = results.filter((x) => !x).length;
  console.log(`\n${results.length - failed}/${results.length} document-upload checks passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
