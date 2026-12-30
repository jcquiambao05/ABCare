/** Starts the real server in an empty folder, so it cannot read .env or write to uploads/. */
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createTcpServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import speakeasy from 'speakeasy';
import { freePlaces, googleAccount, GoogleSignInError, prepareAccounts } from '../src/auth/accounts.js';
import { startTestDb } from './testDb.js';

const JWT_SECRET = 'test-secret-that-is-longer-than-32-characters';
const tokenOf = (id: string, role: string) => jwt.sign({ userId: id, email: `${role}@test.local`, role }, JWT_SECRET);
const STAFF = tokenOf('staff-001', 'staff');
const DOCTOR = tokenOf('doctor-001', 'admin');
const SUPERADMIN = tokenOf('superadmin-001', 'superadmin');

let db: Awaited<ReturnType<typeof startTestDb>>;
let server: ChildProcess;
let base = '';
const folder = mkdtempSync(path.join(tmpdir(), 'abccare-test-'));
const prompts: string[] = [];

const ollama = createServer((req, res) => {
  let body = '';
  req.on('data', chunk => { body += chunk; }).on('end', () => {
    if (req.url === '/api/chat') prompts.push(body);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(req.url === '/api/tags' ? { models: [{ name: 'llama3.2:latest' }] } : { message: { content: 'ok' } }));
  });
});

// Accepts every email and keeps its text
const emails: string[] = [];
const smtp = createTcpServer(socket => {
  let buffer = '';
  let inMessage = false;
  socket.on('error', () => { /* the app closed the connection */ });
  socket.write('220 test ESMTP\r\n');
  socket.on('data', chunk => {
    buffer += chunk;
    for (;;) {
      const end = buffer.indexOf(inMessage ? '\r\n.\r\n' : '\r\n');
      if (end < 0) return;
      const text = buffer.slice(0, end);
      buffer = buffer.slice(end + (inMessage ? 5 : 2));
      if (inMessage) { emails.push(text); inMessage = false; socket.write('250 OK\r\n'); }
      else if (/^EHLO/i.test(text)) socket.write('250-test\r\n250 AUTH PLAIN\r\n');
      else if (/^AUTH/i.test(text)) socket.write('235 OK\r\n');
      else if (/^DATA/i.test(text)) { inMessage = true; socket.write('354 Go\r\n'); }
      else if (/^QUIT/i.test(text)) socket.end('221 Bye\r\n');
      else socket.write('250 OK\r\n');
    }
  });
});

const freePort = () => new Promise<number>(resolve => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => resolve(port)); });
});

async function call(token: string, method: string, url: string, body?: unknown) {
  const form = body instanceof FormData;
  const res = await fetch(base + url, {
    method,
    headers: { Cookie: `abccare_session=${token}`, ...(form ? {} : { 'Content-Type': 'application/json' }) },
    body: form ? body : body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() as any };
}

before(async () => {
  db = await startTestDb();
  await db.pool.query(`INSERT INTO patients (id, full_name) VALUES ('p1', 'Test One'), ('p2', 'Test Two')`);
  await db.pool.query(`INSERT INTO consultation_records (id, patient_id, assessment_plan, doctor_notes) VALUES ('c1', 'p1', 'Rest', 'PRIVATE-NOTE')`);
  await new Promise<void>(resolve => ollama.listen(0, '127.0.0.1', resolve));
  await new Promise<void>(resolve => smtp.listen(0, '127.0.0.1', resolve));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  let output = '';
  server = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), path.resolve('server.ts')], {
    cwd: folder,
    env: {
      PATH: process.env.PATH, NODE_ENV: 'production', TZ: 'Asia/Manila', PORT: String(port), DATABASE_URL: db.url, JWT_SECRET,
      SESSION_SECRET: JWT_SECRET, CLINIC_ADDRESS: 'Test address', DOCTOR_PRC_NUMBER: 'TEST-1', GOOGLE_ALLOWED_EMAILS: ' Old@Test.local,,old@test.local', TRUST_PROXY: 'loopback',
      EMAIL_HOST: '127.0.0.1', EMAIL_PORT: String((smtp.address() as AddressInfo).port), EMAIL_USER: 'test', EMAIL_PASS: 'test',
      OLLAMA_HOST: `http://127.0.0.1:${(ollama.address() as AddressInfo).port}`,
    },
  });
  server.stdout!.on('data', d => { output += d; });
  server.stderr!.on('data', d => { output += d; });
  for (let tries = 0; ; tries++) {
    try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* still starting */ }
    if (tries > 60 || server.exitCode !== null) throw new Error(`Server did not start:\n${output}`);
    await new Promise(r => setTimeout(r, 500));
  }
});
after(async () => {
  if (server && server.exitCode === null) { server.kill(); await new Promise(r => server.once('exit', r)); }
  ollama.close();
  smtp.close();
  await db?.stop();
  rmSync(folder, { recursive: true, force: true });
});

test('doctor notes are sent to the doctor and superadmin, never to staff', async () => {
  for (const url of ['/api/patients/p1', '/api/consultation-records/p1']) {
    const staff = await call(STAFF, 'GET', url);
    assert.equal(staff.status, 200);
    assert.match(JSON.stringify(staff.data), /Rest/);
    assert.doesNotMatch(JSON.stringify(staff.data), /PRIVATE-NOTE|doctor_notes/);
    for (const token of [DOCTOR, SUPERADMIN]) assert.match(JSON.stringify((await call(token, 'GET', url)).data), /PRIVATE-NOTE/);
  }
});

test('the AI summary for staff does not use doctor notes', async () => {
  prompts.length = 0;
  await call(STAFF, 'POST', '/api/ai/summarize-patient', { patient_id: 'p1' });
  await call(DOCTOR, 'POST', '/api/ai/summarize-patient', { patient_id: 'p1' });
  assert.equal(prompts.length, 2);
  assert.doesNotMatch(prompts[0], /PRIVATE-NOTE/);
  assert.match(prompts[1], /PRIVATE-NOTE/);
});

test('files uploaded in the same second are all kept', async () => {
  const uploads = await Promise.all(Array.from({ length: 8 }, (_, i) => {
    const form = new FormData();
    form.append('file', new Blob([Buffer.from(PNG.split(',')[1], 'base64'), `file ${i}`], { type: 'image/png' }), 'chart.png');
    return call(STAFF, 'POST', `/api/patients/${i % 2 ? 'p1' : 'p2'}/chart-image`, form);
  }));
  assert.equal(new Set(uploads.map(u => u.data.path)).size, 8);
  assert.equal(readdirSync(path.join(folder, 'uploads/charts')).length, 8);
});

test('the assistant gets queue counts for the whole month', async () => {
  await db.pool.query(`INSERT INTO queue (patient_id, position, queued_date)
    SELECT 'p1', 1, d::date FROM generate_series(CURRENT_DATE - 40, CURRENT_DATE, '1 day') d`);
  const { rows: [real] } = await db.pool.query(`SELECT
    COUNT(*) FILTER (WHERE queued_date >= date_trunc('week', CURRENT_DATE)) AS week,
    COUNT(*) FILTER (WHERE queued_date >= date_trunc('month', CURRENT_DATE)) AS month FROM queue`);
  prompts.length = 0;
  await call(STAFF, 'POST', '/api/chat', { message: 'How busy is the clinic?' });
  assert.match(prompts[0], /Today's queue: 1 total/);
  assert.ok(prompts[0].includes(`This week's queue entries: ${real.week}\\n`));
  assert.ok(prompts[0].includes(`This month's queue entries: ${real.month}\\n`));
});

test('double booking is refused with a clear message', async () => {
  await db.pool.query(`INSERT INTO doctor_schedules (doctor_id, day_of_week, start_time, end_time) VALUES ('doctor-001', 1, '09:00', '10:00')`);
  const booking = { patient_id: 'p1', doctor_id: 'doctor-001', appointment_date: '2030-01-07', appointment_time: '09:00' };
  assert.equal((await call(STAFF, 'POST', '/api/appointments', booking)).status, 200);
  const second = await call(STAFF, 'POST', '/api/appointments', { ...booking, patient_id: 'p2' });
  assert.equal(second.status, 409);
  assert.match(second.data.error, /already booked/);
});

test('a medicine that matches a recorded allergy needs a confirmation, which is logged', async () => {
  await db.pool.query(`INSERT INTO patient_medical_history (patient_id, past_medical) VALUES ('p2', '{"allergies":{"checked":true,"notes":"Penicillin"}}')`);
  const rx = { patient_id: 'p2', type: 'typed', medication_name: 'Amoxicillin 500mg' };
  const refused = await call(DOCTOR, 'POST', '/api/prescriptions', rx);
  assert.equal(refused.status, 409);
  assert.equal(refused.data.error, 'Amoxicillin 500mg is in the penicillin family. Recorded allergy: Penicillin');
  const safe = await call(DOCTOR, 'POST', '/api/prescriptions', { ...rx, medication_name: 'Cetirizine' });
  assert.equal(safe.status, 200);
  assert.equal((await call(DOCTOR, 'PUT', `/api/prescriptions/${safe.data.id}`, { medication_name: 'Amoxicillin' })).status, 409);
  assert.equal((await call(DOCTOR, 'GET', '/api/prescriptions/p2')).data.length, 1);

  const saved = await call(DOCTOR, 'POST', '/api/prescriptions', { ...rx, allergy_confirmed: true });
  assert.equal(saved.status, 200);
  const { rows } = await db.pool.query("SELECT description FROM audit_logs WHERE entity_id = $1", [saved.data.id]);
  assert.match(rows[0].description, /Doctor confirmed it after the allergy warning: Amoxicillin 500mg is in the penicillin family/);
  // The same medicine with new remarks does not ask again
  assert.equal((await call(DOCTOR, 'PUT', `/api/prescriptions/${saved.data.id}`, { medication_name: 'Amoxicillin 500mg', instructions: 'After meals' })).status, 200);
});

test('doctor details for printing are blank when there are several doctors', async () => {
  const one = (await call(STAFF, 'GET', '/api/clinic-details')).data;
  assert.deepEqual([one.address, one.prcNumber, one.ptrNumber], ['Test address', 'TEST-1', '']);
  await db.pool.query(`INSERT INTO admin_users (id, email, name, password_hash, role) VALUES ('doctor-002', 'd2@test.local', 'Second', 'x', 'admin')`);
  const two = (await call(STAFF, 'GET', '/api/clinic-details')).data;
  await db.pool.query("DELETE FROM admin_users WHERE id = 'doctor-002'");
  assert.deepEqual([two.address, two.prcNumber], ['Test address', '']);
});

test('a patient can cancel with the confirmation link', async () => {
  const { data: a } = await call(STAFF, 'POST', '/api/appointments', { patient_id: 'p2', appointment_date: '2030-01-08' });
  await db.pool.query("UPDATE appointments SET status = 'pending' WHERE id = $1", [a.id]);
  const { data } = await call(STAFF, 'POST', `/api/appointments/${a.id}/resend-token`);
  const token = new URL(data.confirm_link).searchParams.get('token')!;
  assert.match(await (await fetch(`${base}/confirm?token=${token}`)).text(), /Clinic Doctor/);
  const send = async () => (await fetch(`${base}/api/appointments/confirm`, { method: 'POST', body: new URLSearchParams({ token, action: 'cancelled' }) })).text();
  assert.match(await send(), /has been cancelled/);
  assert.match(await send(), /already been processed/);
  const { rows } = await db.pool.query('SELECT status, cancelled_by FROM appointments WHERE id = $1', [a.id]);
  assert.deepEqual(rows[0], { status: 'cancelled', cancelled_by: 'patient' });
});

test('a patient with logged appointments can be permanently deleted', async () => {
  const { rows: [a] } = await db.pool.query("SELECT id FROM appointments WHERE patient_id = 'p1' LIMIT 1");
  await db.pool.query("INSERT INTO sms_log (appointment_id, phone_number, message_type) VALUES ($1, '0', 'test')", [a.id]);
  assert.equal((await call(STAFF, 'DELETE', '/api/patients/p1/permanent')).status, 403);
  assert.equal((await call(SUPERADMIN, 'DELETE', '/api/patients/p1/permanent')).status, 200);
  const { rows } = await db.pool.query("SELECT (SELECT COUNT(*) FROM patients WHERE id = 'p1')::int AS p1, (SELECT COUNT(*) FROM patients WHERE id = 'p2')::int AS p2");
  assert.deepEqual(rows[0], { p1: 0, p2: 1 });
});

test('a deleted account loses access at once', async () => {
  await db.pool.query(`INSERT INTO admin_users (id, email, name, password_hash, role) VALUES ('temp-1', 'temp1@test.local', 'Temp', 'x', 'staff')`);
  const token = tokenOf('temp-1', 'staff');
  const openFile = async () => (await fetch(`${base}/uploads/none.png`, { headers: { Cookie: `abccare_session=${token}` } })).status;
  assert.equal((await call(token, 'GET', '/api/patients')).status, 200);
  assert.notEqual(await openFile(), 403);

  assert.equal((await call(SUPERADMIN, 'DELETE', '/api/auth/users/temp-1')).status, 200);

  const refused = await call(token, 'GET', '/api/patients');
  assert.equal(refused.status, 403);
  assert.match(refused.data.error, /expired/); // the browser signs out on this text
  assert.equal((await call(token, 'GET', '/api/auth/me')).status, 403);
  assert.equal(await openFile(), 403);
});

test('access follows the current role, not the role at sign in', async () => {
  await db.pool.query(`INSERT INTO admin_users (id, email, name, password_hash, role) VALUES ('temp-2', 'temp2@test.local', 'Temp', 'x', 'staff')`);
  assert.equal((await call(tokenOf('temp-2', 'superadmin'), 'GET', '/api/auth/users')).status, 403);
  await db.pool.query(`UPDATE admin_users SET approved = FALSE WHERE id = 'temp-2'`);
  assert.equal((await call(tokenOf('temp-2', 'staff'), 'GET', '/api/patients')).status, 403);
});

const forgot = (email: string, address: string) => fetch(`${base}/api/auth/forgot-password`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': address }, body: JSON.stringify({ email }),
});

test('behind Nginx, each address has its own request limit', async () => {
  for (let i = 0; i < 5; i++) assert.notEqual((await forgot('nobody@test.local', '203.0.113.1')).status, 429);
  assert.equal((await forgot('nobody@test.local', '203.0.113.1')).status, 429);
  assert.notEqual((await forgot('nobody@test.local', '203.0.113.2')).status, 429);
});

test('a password reset code arrives by email', async () => {
  await db.pool.query(`INSERT INTO admin_users (id, email, name, password_hash, role) VALUES ('temp-3', 'temp3@test.local', 'Temp', 'x', 'staff')`);
  assert.equal((await forgot('temp3@test.local', '203.0.113.3')).status, 200);
  for (let i = 0; i < 40 && !emails.length; i++) await new Promise(r => setTimeout(r, 50));
  assert.equal(emails.length, 1);
  assert.match(emails[0], /^To: temp3@test\.local/m);
  assert.match(emails[0], /\b\d{6}\b/);
});

const post = (url: string, body: unknown, headers: Record<string, string> = {}) => fetch(base + url, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
});

test('sign in gives the session only as a cookie that scripts cannot read', async () => {
  const secret = speakeasy.generateSecret().base32;
  await db.pool.query(`INSERT INTO admin_users (id, email, name, password_hash, role, mfa_enabled, mfa_secret) VALUES ('temp-4', 'temp4@test.local', 'Temp', $1, 'staff', TRUE, $2)`,
    [await bcrypt.hash('Test-Password-1!', 4), secret]);
  const first = await post('/api/auth/login', { email: 'temp4@test.local', password: 'Test-Password-1!' });
  assert.equal(first.headers.get('set-cookie'), null);
  const { tempToken } = await first.json() as any;
  assert.equal((await call(tempToken, 'GET', '/api/patients')).status, 403); // the password alone opens nothing

  const done = await post('/api/auth/verify-mfa', { tempToken, mfaCode: speakeasy.totp({ secret, encoding: 'base32' }) });
  const cookie = done.headers.get('set-cookie')!;
  assert.match(cookie, /^abccare_session=.*HttpOnly.*SameSite=Strict/);
  assert.doesNotMatch(cookie, /Secure/);
  const body = await done.json() as any;
  assert.equal(body.token, undefined);
  assert.equal(body.user.id, 'temp-4');

  const session = cookie.split(';')[0];
  assert.equal((await fetch(`${base}/api/patients`, { headers: { Cookie: session } })).status, 200);
  assert.equal((await fetch(`${base}/api/patients`, { headers: { Authorization: `Bearer ${session.split('=')[1]}` } })).status, 401);
  assert.equal((await fetch(`${base}/api/patients`)).status, 401);
  assert.equal((await fetch(`${base}/uploads/none.png`)).status, 401);

  const out = await post('/api/auth/logout', {}, { Cookie: session });
  assert.match(out.headers.get('set-cookie')!, /^abccare_session=;/);

  const https = await post('/api/auth/verify-mfa', { tempToken, mfaCode: speakeasy.totp({ secret, encoding: 'base32' }) }, { 'X-Forwarded-Proto': 'https' });
  assert.match(https.headers.get('set-cookie')!, /Secure/);
});

test('another website cannot send changes as the signed in user', async () => {
  const send = (origin: string) => post('/api/patients', { full_name: 'Test Origin' }, { Cookie: `abccare_session=${STAFF}`, Origin: origin });
  assert.equal((await send('http://127.0.0.1:1')).status, 403);
  assert.equal((await send('null')).status, 403);
  assert.equal((await send(base)).status, 200);
});

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('the consent signature is saved with the new patient', async () => {
  const signed = await call(STAFF, 'POST', '/api/patients', { full_name: 'Test Signed', signature_data_url: PNG });
  assert.equal(signed.status, 200);
  assert.ok(signed.data.privacy_consent_at);
  const image = await fetch(`${base}/${signed.data.privacy_consent_signature_path}`, { headers: { Cookie: `abccare_session=${STAFF}` } });
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('content-type'), 'image/png');
  const { rows } = await db.pool.query(`SELECT 1 FROM audit_logs WHERE action = 'CONSENT_SIGNED' AND entity_id = $1`, [signed.data.id]);
  assert.equal(rows.length, 1);

  const unsigned = await call(STAFF, 'POST', '/api/patients', { full_name: 'Test Unsigned' });
  assert.equal(unsigned.status, 200);
  assert.equal(unsigned.data.privacy_consent_at, null);
});

test('a signature that is not an image is refused, and nothing is saved', async () => {
  for (const signature_data_url of ['hello', 'data:image/png;base64,aGVsbG8=', 5]) {
    assert.equal((await call(STAFF, 'POST', '/api/patients', { full_name: 'Test Refused', signature_data_url })).status, 400);
    assert.equal((await call(STAFF, 'POST', '/api/procedures', { patient_id: 'p1', procedure_type: 'counseling', signature_data_url })).status, 400);
  }
  assert.equal((await db.pool.query(`SELECT 1 FROM patients WHERE full_name = 'Test Refused'`)).rows.length, 0);
  assert.equal((await call(STAFF, 'POST', '/api/procedures', { patient_id: 'p2', procedure_type: 'counseling', signature_data_url: PNG })).status, 200);
});

test('the authenticator is optional, and is never skipped once it is on', async () => {
  const password = 'Test-Password-1!';
  await db.pool.query(`INSERT INTO admin_users (id, email, name, password_hash, role) VALUES ('temp-5', 'temp5@test.local', 'Temp', $1, 'staff')`, [await bcrypt.hash(password, 4)]);
  const login = () => post('/api/auth/login', { email: 'temp5@test.local', password });
  const cookieOf = (res: Response) => ({ Cookie: res.headers.get('set-cookie')!.split(';')[0] });

  // The first sign in asks. The password token opens nothing by itself.
  const first = await login();
  assert.equal(first.headers.get('set-cookie'), null);
  const { requiresMFASetup, setupToken } = await first.json() as any;
  assert.equal(requiresMFASetup, true);
  assert.equal((await call(setupToken, 'GET', '/api/patients')).status, 403);
  assert.equal((await post('/api/auth/skip-mfa', { setupToken: 'wrong' })).status, 401);
  const skipped = await post('/api/auth/skip-mfa', { setupToken });
  assert.equal(skipped.status, 200);
  assert.ok(skipped.headers.get('set-cookie'));

  // Later sign ins do not ask again
  const session = cookieOf(await login());
  assert.equal((await fetch(`${base}/api/patients`, { headers: session })).status, 200);

  // Turned on in Settings: the code is needed, and an old setup token cannot skip it
  const { secret } = await (await fetch(`${base}/api/auth/setup-mfa`, { headers: session })).json() as any;
  assert.equal((await post('/api/auth/enable-mfa', { mfaCode: speakeasy.totp({ secret, encoding: 'base32' }) }, session)).status, 200);
  const withCode = await login();
  assert.equal(withCode.headers.get('set-cookie'), null);
  assert.equal((await withCode.json() as any).requiresMFA, true);
  assert.equal((await post('/api/auth/skip-mfa', { setupToken })).status, 400);
  assert.equal((await fetch(`${base}/api/auth/setup-mfa`, { headers: session })).status, 400);

  // Turning it off needs the password
  assert.equal((await post('/api/auth/disable-mfa', { password: 'wrong' }, session)).status, 401);
  assert.equal((await post('/api/auth/disable-mfa', { password }, session)).status, 200);
  assert.ok((await login()).headers.get('set-cookie'));

  // After a reset by the Super Admin, the next sign in asks again
  assert.equal((await call(SUPERADMIN, 'PATCH', '/api/auth/users/temp-5/reset-mfa')).status, 200);
  assert.equal((await (await login()).json() as any).requiresMFASetup, true);
});

test('skipping the authenticator does not skip approval or the forced password change', async () => {
  const hash = await bcrypt.hash('Test-Password-1!', 4);
  await db.pool.query(`INSERT INTO admin_users (id, email, name, password_hash, role, password_must_change) VALUES ('temp-6', 'temp6@test.local', 'Temp', $1, 'staff', TRUE)`, [hash]);
  const { setupToken } = await (await post('/api/auth/login', { email: 'temp6@test.local', password: 'Test-Password-1!' })).json() as any;
  const forced = await post('/api/auth/skip-mfa', { setupToken });
  assert.equal(forced.headers.get('set-cookie'), null);
  assert.equal((await forced.json() as any).mustChangePassword, true);

  await db.pool.query(`UPDATE admin_users SET approved = FALSE WHERE id = 'temp-6'`);
  const waiting = await post('/api/auth/skip-mfa', { setupToken });
  assert.equal(waiting.headers.get('set-cookie'), null);
  assert.equal((await waiting.json() as any).pendingApproval, true);
});

test('an account locked after 5 wrong passwords can be unlocked by the Super Admin only', async () => {
  const password = 'Test-Password-1!';
  await db.pool.query(`INSERT INTO admin_users (id, email, name, password_hash, role, mfa_skipped) VALUES ('temp-7', 'temp7@test.local', 'Temp', $1, 'staff', TRUE)`, [await bcrypt.hash(password, 4)]);
  // Its own address, so the request limit of the other tests is not used up
  let address = 1;
  const login = (pass: string) => post('/api/auth/login', { email: 'temp7@test.local', password: pass }, { 'X-Forwarded-For': `203.0.113.${100 + address++}` });
  const lock = async () => { for (let i = 0; i < 5; i++) assert.equal((await login('wrong')).status, 401); };
  const lockOf = async () => (await call(SUPERADMIN, 'GET', '/api/auth/users')).data.find((u: any) => u.id === 'temp-7').locked_until;

  await lock();
  const refused = await login(password);
  assert.equal(refused.status, 423);
  assert.match((await refused.json() as any).error, /ask the Super Admin to unlock/);
  assert.ok(await lockOf());

  for (const token of [STAFF, DOCTOR]) assert.equal((await call(token, 'PATCH', '/api/auth/users/temp-7/unlock')).status, 403);
  assert.equal((await call(SUPERADMIN, 'PATCH', '/api/auth/users/temp-7/unlock')).status, 200);
  assert.equal(await lockOf(), null);
  assert.equal((await login(password)).status, 200);
  // Both show on the Audit log page
  const { data: logs } = await call(SUPERADMIN, 'GET', '/api/audit-logs');
  assert.deepEqual(logs.filter((l: any) => l.entity_id === 'temp-7').map((l: any) => l.action).sort(), ['ACCOUNT_LOCKED', 'UNLOCK_ACCOUNT']);

  // One mistake after the lock has ended does not lock the account again
  await lock();
  await db.pool.query(`UPDATE admin_users SET locked_until = locked_until - interval '1 hour' WHERE id = 'temp-7'`);
  assert.equal((await login('wrong')).status, 401);
  assert.equal((await login(password)).status, 200);

  // A new password from the Super Admin also ends the lock
  await lock();
  assert.equal((await call(SUPERADMIN, 'PATCH', '/api/auth/users/temp-7/reset-password', { newPassword: 'Test-Password-2!' })).status, 200);
  assert.equal((await login('Test-Password-2!')).status, 200);
});

test('the Super Admin views clinical records but cannot change them', async () => {
  await db.pool.query(`INSERT INTO patients (id, full_name) VALUES ('view-1', 'Test View')`);
  await db.pool.query(`INSERT INTO consultation_records (id, patient_id) VALUES ('view-c', 'view-1')`);
  for (const url of ['patients/view-1', 'patients/view-1/medical-history', 'consultation-records/view-1', 'procedures/view-1', 'prescriptions/view-1', 'queue', 'dashboard/stats']) {
    assert.equal((await call(SUPERADMIN, 'GET', `/api/${url}`)).status, 200, url);
  }
  const changes: [string, string, unknown?][] = [
    ['POST', 'patients', { full_name: 'Test No' }], ['PUT', 'patients/view-1', { full_name: 'Test No' }], ['PATCH', 'patients/view-1/verify'],
    ['POST', 'patients/view-1/medical-history', {}], ['POST', 'patients/view-1/chart-image'], ['DELETE', 'chart-images/x'],
    ['POST', 'consultation-records', { patient_id: 'view-1' }], ['PUT', 'consultation-records/view-c/save', {}], ['PUT', 'consultation-records/view-c/mark'],
    ['PATCH', 'consultation-records/view-c/doctor-notes', {}], ['DELETE', 'consultation-records/view-c'],
    ['POST', 'procedures', { patient_id: 'view-1', procedure_type: 'checkup' }], ['POST', 'prescriptions', { patient_id: 'view-1', type: 'typed' }],
    ['PUT', 'prescriptions/x', {}], ['DELETE', 'prescriptions/x'], ['POST', 'queue', { patient_id: 'view-1' }], ['POST', 'queue/reset'],
  ];
  for (const [method, url, body] of changes) assert.equal((await call(SUPERADMIN, method, `/api/${url}`, body)).status, 403, `${method} ${url}`);
  assert.equal((await call(SUPERADMIN, 'DELETE', '/api/patients/view-1')).status, 200);
  assert.equal((await call(SUPERADMIN, 'POST', '/api/patients/view-1/restore')).status, 200);
});

const account = async (id: string, role = 'staff', password = 'Test-Password-1!') => {
  await db.pool.query(`INSERT INTO admin_users (id, email, name, password_hash, role, mfa_skipped) VALUES ($1, $1 || '@test.local', 'Temp', $2, $3, TRUE)`, [id, await bcrypt.hash(password, 4), role]);
};
let signInAddress = 1;
const signIn = async (id: string, password = 'Test-Password-1!') => {
  const res = await post('/api/auth/login', { email: `${id}@test.local`, password }, { 'X-Forwarded-For': `198.51.100.${signInAddress++}` });
  return { status: res.status, token: res.headers.get('set-cookie')?.split(';')[0].split('=')[1] ?? '', data: await res.json() as any };
};
const works = async (token: string) => (await call(token, 'GET', '/api/auth/me')).status === 200;

test('a disabled account has no access and frees its place, and enabling needs a free place', async () => {
  await db.pool.query(`DELETE FROM admin_users WHERE id LIKE 'temp-%'`);
  await account('off-1');
  const { token } = await signIn('off-1');
  assert.equal((await freePlaces(db.pool)).staff, 0);
  assert.equal((await call(STAFF, 'PATCH', '/api/auth/users/off-1/disable')).status, 403);
  assert.equal((await call(SUPERADMIN, 'PATCH', '/api/auth/users/superadmin-001/disable')).status, 400);
  assert.equal((await call(SUPERADMIN, 'PATCH', '/api/auth/users/off-1/disable')).status, 200);
  assert.equal(await works(token), false);
  const refused = await signIn('off-1');
  assert.deepEqual([refused.status, refused.token], [403, '']);
  assert.match(refused.data.error, /disabled/);
  assert.equal((await freePlaces(db.pool)).staff, 1);

  await account('off-2');
  const full = await call(SUPERADMIN, 'PATCH', '/api/auth/users/off-1/enable');
  assert.equal(full.status, 409);
  assert.match(full.data.error, /staff places are in use/);
  await db.pool.query(`DELETE FROM admin_users WHERE id = 'off-2'`);
  assert.equal((await call(SUPERADMIN, 'PATCH', '/api/auth/users/off-1/enable')).status, 200);
  assert.equal(await works(token), false); // the old session stays ended
  assert.equal(await works((await signIn('off-1')).token), true);
  await db.pool.query(`DELETE FROM admin_users WHERE id = 'off-1'`);
});

test('a doctor with clinic hours cannot be deleted, and a disabled doctor cannot be booked', async () => {
  await account('off-3', 'admin');
  await db.pool.query(`INSERT INTO doctor_schedules (doctor_id, day_of_week, start_time, end_time) VALUES ('off-3', 1, '09:00', '10:00')`);
  const refused = await call(SUPERADMIN, 'DELETE', '/api/auth/users/off-3');
  assert.equal(refused.status, 409);
  assert.match(refused.data.error, /Disable it instead/);
  const doctors = async () => (await call(STAFF, 'GET', '/api/doctors')).data.map((d: any) => d.id);
  assert.ok((await doctors()).includes('off-3'));
  assert.equal((await call(SUPERADMIN, 'PATCH', '/api/auth/users/off-3/disable')).status, 200);
  assert.ok(!(await doctors()).includes('off-3'));
  assert.equal((await call(STAFF, 'POST', '/api/appointments', { patient_id: 'p2', doctor_id: 'off-3', appointment_date: '2099-01-05' })).status, 400);
});

test('a password change ends other sessions and unfinished sign ins, but not the one that made it', async () => {
  await account('pass-1');
  const [here, other] = [await signIn('pass-1'), await signIn('pass-1')];
  await db.pool.query(`UPDATE admin_users SET mfa_skipped = FALSE WHERE id = 'pass-1'`);
  const { setupToken } = (await signIn('pass-1')).data;
  const res = await post('/api/auth/change-password', { currentPassword: 'Test-Password-1!', newPassword: 'Test-Password-2!' }, { Cookie: `abccare_session=${here.token}` });
  assert.equal(res.status, 200);
  assert.equal(await works(res.headers.get('set-cookie')!.split(';')[0].split('=')[1]), true);
  assert.equal(await works(here.token), false);
  assert.equal(await works(other.token), false);
  assert.equal((await post('/api/auth/skip-mfa', { setupToken })).status, 401);
});

test('a password set by the Super Admin is temporary and ends open sessions', async () => {
  await account('pass-2');
  const { token } = await signIn('pass-2');
  assert.equal((await call(SUPERADMIN, 'PATCH', '/api/auth/users/superadmin-001/reset-password', { newPassword: 'Test-Password-2!' })).status, 400);
  assert.equal((await call(SUPERADMIN, 'PATCH', '/api/auth/users/pass-2/reset-password', { newPassword: 'Test-Password-2!' })).status, 200);
  assert.equal(await works(token), false);
  const next = await signIn('pass-2', 'Test-Password-2!');
  assert.equal(next.token, '');
  assert.equal(next.data.mustChangePassword, true);
  const change = () => post('/api/auth/change-password', { currentPassword: 'Test-Password-2!', newPassword: 'Test-Password-3!' }, { Authorization: `Bearer ${next.data.token}` });
  const done = await change();
  assert.equal(done.status, 200);
  assert.equal(await works(done.headers.get('set-cookie')!.split(';')[0].split('=')[1]), true);
  assert.equal((await change()).status, 401); // the step works once
});

test('a password reset by email code ends open sessions', async () => {
  await account('pass-3');
  const { token } = await signIn('pass-3');
  const before = emails.length;
  assert.equal((await forgot('pass-3@test.local', '203.0.113.9')).status, 200);
  for (let i = 0; i < 40 && emails.length === before; i++) await new Promise(r => setTimeout(r, 50));
  const otp = /reset code is: (\d{6})/.exec(emails[before])![1];
  assert.equal((await post('/api/auth/reset-password', { email: 'pass-3@test.local', otp, newPassword: 'Test-Password-2!' })).status, 200);
  assert.equal(await works(token), false);
});

test('the Google address list is kept in the database, and gives new accounts their role', async () => {
  const url = '/api/auth/google-whitelist';
  const list = async () => (await call(SUPERADMIN, 'GET', url)).data;
  assert.deepEqual(await list(), [{ email: 'old@test.local', role: 'staff' }]); // taken over from .env once
  assert.equal((await call(DOCTOR, 'POST', url, { email: 'x@test.local', role: 'admin' })).status, 403);
  assert.equal((await call(SUPERADMIN, 'POST', url, { email: 'x@test.local', role: 'superadmin' })).status, 400);
  assert.equal((await call(SUPERADMIN, 'POST', url, { email: 'x', role: 'staff' })).status, 400);
  assert.equal((await call(SUPERADMIN, 'POST', url, { email: ' Doc@Test.local', role: 'admin' })).status, 201);
  assert.equal((await call(SUPERADMIN, 'POST', url, { email: 'doc@test.local', role: 'staff' })).status, 409);

  const code = (email: string) => googleAccount(db.pool, email).then(() => 'ok', err => { if (err instanceof GoogleSignInError) return err.code; throw err; });
  await db.pool.query(`DELETE FROM doctor_schedules WHERE doctor_id = 'off-3'`);
  await db.pool.query(`DELETE FROM admin_users WHERE id NOT IN ('superadmin-001', 'staff-001', 'doctor-001')`);
  assert.equal(await code('stranger@test.local'), 'unauthorized_account');
  await account('full-1', 'admin');
  assert.equal(await code('doc@test.local'), 'max_users_reached');
  await db.pool.query(`DELETE FROM admin_users WHERE id = 'full-1'`);
  const created = await googleAccount(db.pool, 'Doc@Test.local', 'Test Doc');
  assert.deepEqual([created.role, created.name, created.approved], ['admin', 'Test Doc', true]);
  assert.equal((await googleAccount(db.pool, 'doc@test.local')).id, created.id);
  await call(SUPERADMIN, 'PATCH', `/api/auth/users/${created.id}/disable`);
  assert.equal(await code('doc@test.local'), 'account_disabled');

  assert.equal((await call(SUPERADMIN, 'DELETE', `${url}/${encodeURIComponent('old@test.local')}`)).status, 200);
  assert.deepEqual((await list()).map((e: any) => e.email), ['doc@test.local']);
  // A restart does not bring the address back
  process.env.GOOGLE_ALLOWED_EMAILS = 'old@test.local';
  const client = await db.pool.connect();
  try { await prepareAccounts(client); } finally { client.release(); delete process.env.GOOGLE_ALLOWED_EMAILS; }
  assert.equal((await list()).length, 1);
});

const today = async (patient: string, minutes: number, status = 'confirmed') => (await db.pool.query(
  `INSERT INTO appointments (patient_id, created_by, title, appointment_date, appointment_time, status)
   VALUES ($1, 'staff-001', 'Visit', CURRENT_DATE, (NOW() + $2 * INTERVAL '1 minute')::time, $3) RETURNING id`, [patient, minutes, status])).rows[0].id as string;
const statusOf = async (id: string) => (await db.pool.query('SELECT status FROM appointments WHERE id = $1', [id])).rows[0].status;
const queueOf = async (patient: string) => (await call(STAFF, 'GET', '/api/queue')).data.filter((q: any) => q.patient_id === patient);

test('Arrived marks the appointment attended and adds the patient to the queue once', async () => {
  await db.pool.query(`INSERT INTO patients (id, full_name) VALUES ('p5', 'Test Five')`);
  const id = await today('p5', 0, 'no_show'); // late, already marked as missed
  const arrived = await call(STAFF, 'POST', `/api/appointments/${id}/arrive`);
  assert.deepEqual([arrived.status, arrived.data.queued], [200, true]);
  assert.equal(await statusOf(id), 'attended');
  assert.equal((await call(STAFF, 'POST', `/api/appointments/${id}/arrive`)).data.queued, false);
  assert.equal((await queueOf('p5')).length, 1);
  const again = await call(STAFF, 'POST', '/api/queue', { patient_id: 'p5' });
  assert.equal(again.status, 409);
  assert.match(again.data.error, /already in the queue/);

  // Removed by mistake correction: the appointment is open again
  const [entry] = await queueOf('p5');
  await call(DOCTOR, 'PATCH', `/api/queue/${entry.id}/status`, { status: 'in_consultation' });
  assert.equal((await call(STAFF, 'DELETE', `/api/queue/${entry.id}`)).status, 400);
  await call(DOCTOR, 'PATCH', `/api/queue/${entry.id}/status`, { status: 'waiting' });
  assert.equal((await call(STAFF, 'DELETE', `/api/queue/${entry.id}`)).status, 200);
  assert.equal(await statusOf(id), 'confirmed');
  assert.equal((await queueOf('p5')).length, 0);
  assert.equal((await call(STAFF, 'DELETE', `/api/queue/${entry.id}`)).status, 404);
});

test('adding a patient to the queue marks their only appointment of today as attended', async () => {
  await db.pool.query(`INSERT INTO patients (id, full_name) VALUES ('p6', 'Test Six'), ('p7', 'Test Seven')`);
  const only = await today('p6', 0);
  assert.equal((await call(STAFF, 'POST', '/api/queue', { patient_id: 'p6' })).status, 200);
  assert.equal(await statusOf(only), 'attended');
  const two = [await today('p7', 0), await today('p7', 1)]; // staff choose with Arrived
  assert.equal((await call(STAFF, 'POST', '/api/queue', { patient_id: 'p7' })).status, 200);
  assert.deepEqual([await statusOf(two[0]), await statusOf(two[1])], ['confirmed', 'confirmed']);
  const { rows: [later] } = await db.pool.query(`INSERT INTO appointments (patient_id, created_by, title, appointment_date, status) VALUES ('p6', 'staff-001', 'Later', CURRENT_DATE + 1, 'confirmed') RETURNING id`);
  assert.equal((await call(STAFF, 'POST', `/api/appointments/${later.id}/arrive`)).status, 400);
});

test('many patients added at the same time get different positions', async () => {
  await db.pool.query(`INSERT INTO patients (id, full_name) SELECT 'many-' || n, 'Many ' || n FROM generate_series(1, 8) n`);
  const added = await Promise.all(Array.from({ length: 8 }, (_, i) => call(STAFF, 'POST', '/api/queue', { patient_id: `many-${i + 1}` })));
  assert.ok(added.every(a => a.status === 200));
  assert.equal(new Set(added.map(a => a.data.position)).size, 8);
});

test('vitals are saved with a new consultation, and the doctor can mark it reviewed', async () => {
  const saved = await call(STAFF, 'POST', '/api/consultation-records', { patient_id: 'p2', vitals: { heart_rate: 72 } });
  assert.deepEqual(saved.data.vitals, { heart_rate: 72 });
  assert.equal((await call(STAFF, 'POST', '/api/consultation-records', { patient_id: 'p2' })).status, 400);
  assert.equal((await call(DOCTOR, 'PUT', `/api/consultation-records/${saved.data.id}/mark`)).status, 200);
  assert.equal((await db.pool.query('SELECT reviewed FROM consultation_records WHERE id = $1', [saved.data.id])).rows[0].reviewed, true);
});

test('reminders are not reported as sent when SMS is not set up', async () => {
  const { rows: [a] } = await db.pool.query(`INSERT INTO appointments (patient_id, created_by, title, appointment_date, status) VALUES ('p2', 'staff-001', 'Soon', CURRENT_DATE + 2, 'confirmed') RETURNING id`);
  const res = await call(DOCTOR, 'POST', '/api/appointments/send-reminders');
  assert.equal(res.status, 400);
  assert.match(res.data.error, /SMS is not set up/);
  assert.equal((await db.pool.query('SELECT sms_sent FROM appointments WHERE id = $1', [a.id])).rows[0].sms_sent, false);
});

test('changes to accounts and records are in the audit log, which staff cannot open', async () => {
  assert.equal((await call(STAFF, 'GET', '/api/audit-logs')).status, 403);
  await db.pool.query(`INSERT INTO patients (id, full_name) VALUES ('log-1', 'Test Log')`);
  await db.pool.query(`INSERT INTO consultation_records (id, patient_id) VALUES ('log-c', 'log-1')`);
  await db.pool.query(`INSERT INTO chart_images (id, patient_id, file_path, file_type) VALUES ('log-f', 'log-1', 'uploads/charts/none.png', 'image/png')`);
  const rx = (await call(DOCTOR, 'POST', '/api/prescriptions', { patient_id: 'log-1', type: 'typed', medication_name: 'Test medicine' })).data.id;
  await account('log-u');
  await call(STAFF, 'PUT', '/api/consultation-records/log-c/save', { assessment_plan: 'SECRET-PLAN' });
  await call(DOCTOR, 'PATCH', '/api/consultation-records/log-c/doctor-notes', { doctor_notes: 'SECRET-NOTE' });
  await call(DOCTOR, 'PUT', `/api/prescriptions/${rx}`, { medication_name: 'Test medicine', dosage: '5' });
  await call(STAFF, 'DELETE', '/api/chart-images/log-f');
  await call(SUPERADMIN, 'PATCH', '/api/auth/users/log-u/reset-password', { newPassword: 'Test-Password-2!' });
  await call(SUPERADMIN, 'DELETE', '/api/auth/users/log-u');
  const { data: logs } = await call(DOCTOR, 'GET', '/api/audit-logs');
  const of = (id: string) => logs.filter((l: any) => l.entity_id === id).map((l: any) => l.description).sort();
  assert.deepEqual(of('log-c'), ['Edited a consultation of Test Log', 'Edited the doctor notes of a consultation of Test Log']);
  assert.ok(of(rx).includes('Changed a prescription of Test Log'));
  assert.deepEqual(of('log-f'), ['Deleted a file of Test Log']);
  assert.deepEqual(of('log-u'), ['Deleted account log-u@test.local', 'Set a temporary password for log-u@test.local']);
  assert.doesNotMatch(JSON.stringify(logs), /SECRET|Test-Password/);
});

test('staff can reschedule an appointment, and the move is in the audit log', async () => {
  const { rows: [a] } = await db.pool.query(`INSERT INTO appointments (patient_id, created_by, title, appointment_date, appointment_time, status) VALUES ('p2', 'staff-001', 'Visit', '2099-01-05', '09:00', 'confirmed') RETURNING id`);
  const url = `/api/appointments/${a.id}/reschedule`;
  assert.equal((await call('', 'POST', url, { date: '2099-01-06', time: '10:00' })).status, 401);
  assert.equal((await call(STAFF, 'POST', url, { date: '2099-01-06', time: '10:00' })).status, 200);
  const { data: logs } = await call(DOCTOR, 'GET', '/api/audit-logs');
  assert.equal(logs.find((l: any) => l.entity_id === a.id).description, 'Test Two: Moved from 2099-01-05 09:00 to 2099-01-06 10:00');
});

test('sign up with an authenticator waits for approval, then needs the code', async () => {
  await db.pool.query(`DELETE FROM admin_users WHERE id NOT IN ('superadmin-001', 'staff-001', 'doctor-001')`);
  const password = 'Test-Password-1!';
  const made = await post('/api/auth/signup', { name: 'Test Signup', email: 'signup@test.local', password, confirmPassword: password, role: 'staff' });
  assert.equal(made.status, 201);
  const { setupToken } = await made.json() as any;
  const { secret } = await (await post('/api/auth/signup-setup-mfa', { setupToken })).json() as any;
  const mfaCode = () => speakeasy.totp({ secret, encoding: 'base32' });
  const verified = await post('/api/auth/signup-verify-mfa', { setupToken, mfaCode: mfaCode() });
  assert.equal((await verified.json() as any).pendingApproval, true);
  assert.equal(verified.headers.get('set-cookie'), null);
  assert.equal((await signIn('signup')).status, 403);

  const { rows: [user] } = await db.pool.query(`SELECT id, mfa_enabled FROM admin_users WHERE email = 'signup@test.local'`);
  assert.equal(user.mfa_enabled, true);
  // A request does not use a place, but approving it needs one
  assert.equal((await freePlaces(db.pool)).staff, 1);
  await account('full-2');
  const full = await call(SUPERADMIN, 'PATCH', `/api/auth/users/${user.id}/approve`);
  assert.deepEqual([full.status, /places are in use/.test(full.data.error)], [409, true]);
  await db.pool.query(`DELETE FROM admin_users WHERE id = 'full-2'`);
  assert.equal((await call(SUPERADMIN, 'PATCH', `/api/auth/users/${user.id}/approve`)).status, 200);
  const { tempToken } = (await signIn('signup')).data;
  assert.ok((await post('/api/auth/verify-mfa', { tempToken, mfaCode: mfaCode() })).headers.get('set-cookie'));
});

const PLAIN = /column|syntax|relation|constraint|undefined|function|invalid input/i;

test('values of the wrong type are refused, and the app keeps running', async () => {
  const wrong: [string, string, string, unknown][] = [
    ['', 'POST', '/api/auth/login', { email: 1, password: 'x' }],
    ['', 'POST', '/api/auth/signup', { name: 1, email: 'a@test.local', password: 'x', confirmPassword: 'x', role: 'staff' }],
    ['', 'POST', '/api/auth/reset-password', { email: ['a'], otp: {}, newPassword: 'x' }],
    [STAFF, 'POST', '/api/patients', { full_name: { a: 1 } }],
    [STAFF, 'POST', '/api/patients', { full_name: 'Test Null\0' }],
    [STAFF, 'POST', '/api/procedures', { patient_id: 'p1', procedure_type: 'custom', custom_type: 5 }],
    [STAFF, 'POST', '/api/patients/p1/medical-history', { past_medical: 'text' }],
    [DOCTOR, 'POST', '/api/prescriptions', { patient_id: 'p1', type: 'typed' }],
    [DOCTOR, 'POST', '/api/schedule-blocks', { block_date: 'not a date' }],
  ];
  for (const [token, method, url, body] of wrong) {
    const { status, data } = await call(token, method, url, body);
    assert.equal(status, 400, `${url} ${JSON.stringify(body)}`);
    assert.doesNotMatch(data.error, PLAIN);
  }
  const broken = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email":' });
  assert.equal(broken.status, 400);
  assert.match((await broken.json() as any).error, /could not be read/);
  assert.equal((await fetch(`${base}/api/health`)).status, 200);
});

test('patient details are checked, and an old phone number does not block an edit', async () => {
  const refused = [
    { full_name: '  ' }, { contact_number: '12' }, { contact_number: 'call the shop' }, { date_of_birth: '2999-01-01' }, { date_of_birth: '2026-02-31' },
    { date_of_birth: '1700-01-01' }, { age: -1 }, { age: 500 }, { age: 'ten' }, { address: 'x'.repeat(501) },
  ];
  for (const wrong of refused) {
    const { status, data } = await call(STAFF, 'POST', '/api/patients', { full_name: 'Test Wrong', ...wrong });
    assert.equal(status, 400, JSON.stringify(wrong).slice(0, 80));
    assert.doesNotMatch(data.error, PLAIN);
  }
  const { data } = await call(STAFF, 'POST', '/api/patients', { full_name: ' Test Baby ', age: 0, contact_number: '+63 917 123 4567' });
  assert.equal(data.age, 0);
  assert.equal(data.full_name, 'Test Baby');
  assert.equal((await call(STAFF, 'POST', '/api/patients', { full_name: 'Test Born', age: 99, date_of_birth: '2000-01-01' })).data.age < 99, true);

  await db.pool.query(`UPDATE patients SET contact_number = 'old 123' WHERE id = 'p2'`);
  assert.equal((await call(STAFF, 'PUT', '/api/patients/p2', { full_name: 'Test Two', contact_number: 'old 123' })).status, 200);
  assert.equal((await call(STAFF, 'PUT', '/api/patients/p2', { full_name: 'Test Two', contact_number: 'old 1234' })).status, 400);
  assert.equal((await call(STAFF, 'PUT', '/api/patients/missing', { full_name: 'Test' })).status, 404);
  await db.pool.query(`UPDATE patients SET contact_number = NULL WHERE id = 'p2'`);
});

test('an empty consultation or unknown vitals are refused, and saved vitals can be cleared', async () => {
  const save = (body: object) => call(STAFF, 'POST', '/api/consultation-records', { patient_id: 'p2', ...body });
  for (const wrong of [{ assessment_plan: '  ', vitals: {} }, { vitals: { heart_rate: 'fast' } }, { vitals: { heart_rate: -1 } }, { vitals: { other: 1 } }, { vitals: [1] }, { assessment_plan: 'Rest', date: '2999-01-01' }]) {
    assert.equal((await save(wrong)).status, 400, JSON.stringify(wrong));
  }
  assert.equal((await call(STAFF, 'POST', '/api/consultation-records', { patient_id: 'missing', assessment_plan: 'Rest' })).status, 404);
  const { data } = await save({ assessment_plan: 'Rest', vitals: { heart_rate: 72 } });
  const url = `/api/consultation-records/${data.id}/save`;
  assert.equal((await call(STAFF, 'PUT', url, { assessment_plan: '', vitals: {} })).status, 400);
  assert.equal((await call(STAFF, 'PUT', url, { assessment_plan: 'Rest', vitals: {} })).status, 200);
  assert.deepEqual((await db.pool.query('SELECT vitals FROM consultation_records WHERE id = $1', [data.id])).rows[0].vitals, {});
});

test('the content of an upload is checked, not only its name', async () => {
  const image = new Uint8Array(Buffer.from(PNG.split(',')[1], 'base64'));
  const send = (content: BlobPart, type: string, name: string, id = 'p2') => {
    const form = new FormData();
    form.append('file', new Blob([content], { type }), name);
    return call(STAFF, 'POST', `/api/patients/${id}/chart-image`, form);
  };
  const files = () => readdirSync(path.join(folder, 'uploads/charts')).length;
  const before = files();
  for (const [content, type, name] of [['<script>alert(1)</script>', 'image/png', 'a.png'], ['', 'application/pdf', 'a.pdf'], ['MZ', 'image/jpeg', 'a.jpg'], ['text', 'text/html', 'a.html']] as const) {
    assert.equal((await send(content, type, name)).status, 400, name);
  }
  assert.equal((await send(image, 'image/png', 'a.png', 'missing')).status, 404);
  assert.equal(files(), before, 'a refused file is not kept');
  assert.match((await send(image, 'image/jpeg', 'photo.jpg')).data.path, /\.png$/);
  assert.match((await send('%PDF-1.4 test', 'application/pdf', 'scan.pdf')).data.path, /\.pdf$/);
  const large = await send(Buffer.alloc(20 * 1024 * 1024 + 1), 'application/pdf', 'large.pdf');
  assert.match(large.data.error, /larger than 20 MB/);
});

test('staff collect the consent of an existing patient once', async () => {
  const sign = (token: string, id: string, signature_data_url: unknown) => call(token, 'POST', `/api/patients/${id}/consent`, { signature_data_url });
  assert.equal((await sign(DOCTOR, 'p2', PNG)).status, 403);
  assert.equal((await sign(STAFF, 'p2', 'hello')).status, 400);
  assert.equal((await sign(STAFF, 'p2', PNG)).status, 200);
  const signatures = () => readdirSync(path.join(folder, 'uploads/signatures')).length;
  const count = signatures();
  assert.equal((await sign(STAFF, 'p2', PNG)).status, 409);
  assert.equal(signatures(), count);
  assert.ok((await call(STAFF, 'GET', '/api/patients/p2')).data.privacy_consent_signature_path);
  assert.equal((await db.pool.query(`SELECT 1 FROM audit_logs WHERE action = 'CONSENT_SIGNED' AND entity_id = 'p2'`)).rows.length, 1);
});

test('a name with HTML is shown as text in the password reset email', async () => {
  await db.pool.query(`UPDATE admin_users SET name = '<b>Test</b>', display_name = '<b>Test</b>' WHERE id = 'doctor-001'`);
  const { rows: [{ email }] } = await db.pool.query(`SELECT email FROM admin_users WHERE id = 'doctor-001'`);
  await fetch(`${base}/api/auth/forgot-password`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.9.9.9' }, body: JSON.stringify({ email }) });
  const html = emails.at(-1)!.split(/content-type: text\/html/i)[1];
  assert.ok(html, 'the email has an HTML part');
  assert.doesNotMatch(html.replace(/=\r\n/g, ''), /<b>Test/);
});

test('bad clinic hours are refused, and the app keeps answering', async () => {
  const hours = (change: object) => call(DOCTOR, 'POST', '/api/doctor-schedules', { day_of_week: 2, start_time: '09:00', end_time: '10:00', slot_duration_minutes: 30, max_patients_per_slot: 1, ...change });
  for (const change of [{ slot_duration_minutes: -30 }, { slot_duration_minutes: 'x' }, { max_patients_per_slot: 0 }, { end_time: '08:00' }, { start_time: '9' }, { day_of_week: 7 }]) {
    assert.equal((await hours(change)).status, 400, JSON.stringify(change));
  }
  assert.equal((await hours({})).status, 200);
  await db.pool.query(`DELETE FROM doctor_schedules WHERE doctor_id = 'doctor-001'`);
});

test('a doctor cannot remove the clinic hours or blocked dates of another doctor', async () => {
  await account('other-doc', 'admin');
  await db.pool.query(`INSERT INTO doctor_schedules (id, doctor_id, day_of_week, start_time, end_time) VALUES ('other-s', 'other-doc', 1, '09:00', '10:00')`);
  await db.pool.query(`INSERT INTO schedule_blocks (id, doctor_id, block_date) VALUES ('other-b', 'other-doc', CURRENT_DATE + 5)`);
  assert.equal((await call(DOCTOR, 'DELETE', '/api/doctor-schedules/other-s')).status, 404);
  assert.equal((await call(DOCTOR, 'DELETE', '/api/schedule-blocks/other-b')).status, 404);
  const { rows: [left] } = await db.pool.query(`SELECT (SELECT COUNT(*) FROM doctor_schedules WHERE id = 'other-s')::int + (SELECT COUNT(*) FROM schedule_blocks WHERE id = 'other-b')::int AS n`);
  assert.equal(left.n, 2);
  await db.pool.query(`DELETE FROM doctor_schedules WHERE id = 'other-s'`);
  await db.pool.query(`DELETE FROM schedule_blocks WHERE id = 'other-b'`);
  await db.pool.query(`DELETE FROM admin_users WHERE id = 'other-doc'`);
});

test('a change to a record that does not exist is reported, and nothing is kept', async () => {
  const files = (folderName: string) => { try { return readdirSync(path.join(folder, 'uploads', folderName)).length; } catch { return 0; } };
  const before = ['patients', 'medications', 'signatures'].map(files);
  const image = () => { const form = new FormData(); return form; };
  const png = Buffer.from(PNG.split(',')[1], 'base64');
  const photo = image(); photo.append('photo', new Blob([png], { type: 'image/png' }), 'a.png');
  const medicine = image(); medicine.append('image', new Blob([png], { type: 'image/png' }), 'a.png');
  const missing: [string, string, string, unknown?][] = [
    [STAFF, 'POST', 'patients/none/profile-photo', photo], [STAFF, 'POST', 'patients/none/medical-history/image', medicine],
    [STAFF, 'DELETE', 'patients/none'], [SUPERADMIN, 'POST', 'patients/none/restore'], [SUPERADMIN, 'DELETE', 'patients/none/permanent'],
    [STAFF, 'PUT', 'consultation-records/none/save', { assessment_plan: 'x' }], [DOCTOR, 'PUT', 'consultation-records/none/mark'],
    [DOCTOR, 'PATCH', 'consultation-records/none/doctor-notes', { doctor_notes: 'x' }], [STAFF, 'DELETE', 'consultation-records/none'],
    [DOCTOR, 'DELETE', 'prescriptions/none'], [STAFF, 'POST', 'procedures', { patient_id: 'none', procedure_type: 'checkup', signature_data_url: PNG }],
    [DOCTOR, 'PATCH', 'queue/none/status', { status: 'done' }], [DOCTOR, 'PATCH', 'queue/none/done'], [STAFF, 'PATCH', 'queue/none/remarks', { remarks: 'x' }],
  ];
  for (const [token, method, url, body] of missing) assert.equal((await call(token, method, `/api/${url}`, body)).status, 404, `${method} ${url}`);
  await new Promise(r => setTimeout(r, 100));
  assert.deepEqual(['patients', 'medications', 'signatures'].map(files), before);
  assert.equal((await db.pool.query(`SELECT 1 FROM audit_logs WHERE entity_id = 'none'`)).rows.length, 0);
});

test('a new procedure is in the audit log, and only the doctor can name a custom one', async () => {
  const custom = { patient_id: 'p2', procedure_type: 'custom', custom_type: 'Test procedure' };
  assert.equal((await call(STAFF, 'POST', '/api/procedures', custom)).status, 403);
  const { status, data } = await call(DOCTOR, 'POST', '/api/procedures', custom);
  assert.equal(status, 200);
  assert.equal((await db.pool.query(`SELECT 1 FROM audit_logs WHERE action = 'PROCEDURE_ADDED' AND entity_id = $1`, [data.id])).rows.length, 1);
});

test('a broken chat history gets an answer', async () => {
  assert.equal((await call(STAFF, 'POST', '/api/chat', { message: 'How do I add a patient?', history: [null, 5, { parts: 'x' }] })).status, 200);
});

test('the app keeps running when the database closes its connections', async () => {
  await call(STAFF, 'GET', '/api/patients');
  await db.pool.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND datname = current_database()').catch(() => { /* may close one of this test */ });
  await new Promise(r => setTimeout(r, 500));
  assert.equal(server.exitCode, null);
  assert.equal((await call(STAFF, 'GET', '/api/patients')).status, 200);
});
