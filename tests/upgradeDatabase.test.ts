/** An older database gets everything the current schema has, and keeps its records. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import bcrypt from 'bcrypt';
import { UNSAFE_PASSWORD_HASHES } from '../src/auth/accounts.js';
import { startTestDb } from './testDb.js';
import { startTestServer } from './testServer.js';

type Db = Awaited<ReturnType<typeof startTestDb>>;
let old: Db, current: Db;
const folder = mkdtempSync(path.join(tmpdir(), 'abccare-upgrade-'));

const start = async (db: Db) => { await (await startTestServer(folder, db.url)).stop(); };
const shape = async (db: Db) => (await db.pool.query(`
  SELECT table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || COALESCE(column_default, '') AS part
    FROM information_schema.columns WHERE table_schema = 'public'
  UNION ALL SELECT indexdef FROM pg_indexes WHERE schemaname = 'public'
  UNION ALL SELECT conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace = 'public'::regnamespace
  ORDER BY 1`)).rows.map(r => r.part as string);

before(async () => {
  [old, current] = await Promise.all([startTestDb('database/old/schema-2026-05-13.sql'), startTestDb()]);
  await old.pool.query(`
    INSERT INTO admin_users (id, email, name, password_hash, role) VALUES ('d', 'd@test.local', 'Doctor', '$2b$12$ibbfQisjl1nsnx50Xv9q0.wVa1baNl5ZdbdtsMjOqbAVg2iwPXPRa', 'admin'), ('s', 's@test.local', 'Staff', 'own-password', 'staff');
    INSERT INTO patients (id, full_name) VALUES ('p', 'Test One');
    INSERT INTO consultation_records (id, patient_id, assessment_plan) VALUES ('c', 'p', 'Rest');
    INSERT INTO appointments (id, patient_id, created_by, title, appointment_date, status) VALUES ('a', 'p', 'd', 'Visit', '2026-05-20', 'attended');
    INSERT INTO doctor_schedules (id, doctor_id, day_of_week, start_time, end_time, created_at) VALUES ('older', 'd', 1, '08:00', '09:00', '2026-05-01'), ('newer', 'd', 1, '10:00', '11:00', '2026-05-02')`);
  await start(old);
  await start(current);
});
after(async () => { await Promise.all([old?.stop(), current?.stop()]); rmSync(folder, { recursive: true, force: true }); });

test('an older database has the same tables, indexes and rules after the first start', async () => {
  assert.deepEqual(await shape(old), await shape(current));
});

test('its records stay, and of repeated clinic hours the newest stays', async () => {
  const { rows: [r] } = await old.pool.query(`SELECT c.assessment_plan, c.vitals, a.status, a.doctor_id, a.booking_type FROM consultation_records c JOIN appointments a USING (patient_id)`);
  assert.deepEqual(r, { assessment_plan: 'Rest', vitals: {}, status: 'attended', doctor_id: 'd', booking_type: 'standard' });
  assert.deepEqual((await old.pool.query('SELECT id FROM doctor_schedules')).rows, [{ id: 'newer' }]);
});

test('a second start changes nothing', async () => {
  const before = await shape(old);
  await start(old);
  assert.deepEqual(await shape(old), before);
});

test('accounts without their own password get a random temporary one, once', async () => {
  const run = (db: Db) => execFileSync(process.execPath, ['--import', import.meta.resolve('tsx'), path.resolve('src/auth/firstPasswords.ts')],
    { cwd: folder, encoding: 'utf8', env: { PATH: process.env.PATH, DATABASE_URL: db.url } });
  const accounts = async (db: Db) => (await db.pool.query('SELECT email, password_hash, password_must_change FROM admin_users')).rows;

  assert.ok((await accounts(current)).every(a => a.password_hash === '!'));
  const printed = run(current);
  const saved = await accounts(current);
  assert.equal(saved.length, 3);
  for (const a of saved) {
    const password = new RegExp(`${a.email.replace(/\./g, '\\.')}\\s+(\\S+)`).exec(printed)?.[1] ?? '';
    assert.ok(await bcrypt.compare(password, a.password_hash), a.email);
    assert.equal(a.password_must_change, true);
  }
  assert.equal(run(current), '');
  assert.deepEqual(await accounts(current), saved);

  // A disabled account loses its public password, so enabling it later does not open it
  await current.pool.query("UPDATE admin_users SET password_hash = $1, disabled = TRUE WHERE role = 'staff'", [UNSAFE_PASSWORD_HASHES[3]]);
  assert.equal(run(current), '');
  assert.equal((await current.pool.query("SELECT password_hash FROM admin_users WHERE role = 'staff'")).rows[0].password_hash, '!');

  // Of an older database, only the account with a public password
  assert.match(run(old), /d@test\.local/);
  assert.equal((await accounts(old)).find(a => a.email === 's@test.local').password_hash, 'own-password');
});
