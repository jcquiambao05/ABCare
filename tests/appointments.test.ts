import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createAppointments, prepareAppointments } from '../src/clinic/appointments.js';
import { startTestDb } from './testDb.js';

const DAY = '2030-01-07'; // Monday
const STAFF = { id: 'staff-001' };
const DOCTOR = 'doctor-001';

let db: Awaited<ReturnType<typeof startTestDb>>;
let appointments: ReturnType<typeof createAppointments>;

before(async () => {
  db = await startTestDb();
  appointments = createAppointments(db.pool);
  await db.pool.query(`INSERT INTO patients (id, full_name) VALUES ('p1', 'Test One'), ('p2', 'Test Two')`);
  await db.pool.query(`INSERT INTO doctor_schedules (doctor_id, day_of_week, start_time, end_time) VALUES ('${DOCTOR}', 1, '09:00', '10:30')`);
  await db.pool.query(`INSERT INTO schedule_blocks (doctor_id, block_date) VALUES ('${DOCTOR}', '2030-01-14')`);
});
after(() => db?.stop());
beforeEach(async () => {
  await db.pool.query('DELETE FROM appointment_status_log');
  await db.pool.query('DELETE FROM appointments');
  await db.pool.query("DELETE FROM admin_users WHERE id = 'doctor-002'");
});

/** The same module with the clock set to this Manila time */
const at = (time: string) => createAppointments(db.pool, () => new Date(`${time}:00+08:00`));
const book = (time: string | null, patient = 'p1', date = DAY) =>
  appointments.book({ patient_id: patient, appointment_date: date, appointment_time: time }, STAFF);
const log = async (id: string) =>
  (await db.pool.query('SELECT old_status, new_status, changed_by FROM appointment_status_log WHERE appointment_id = $1 ORDER BY id', [id])).rows
    .map(r => `${r.old_status}>${r.new_status} by ${r.changed_by}`);
const slot = async (time: string) => (await appointments.freeSlots(DOCTOR, DAY)).slots.find(s => s.time === time);

test('a slot booked by staff is taken for the doctor', async () => {
  const a = await book('09:00');
  assert.equal(a.doctor_id, DOCTOR);
  assert.equal((await slot('09:00'))?.available, false);
  await assert.rejects(book('09:00', 'p2'), { httpStatus: 409 });
});

test('two bookings at the same moment: only one succeeds', async () => {
  const results = await Promise.allSettled([book('09:30'), book('09:30', 'p2')]);
  assert.deepEqual(results.map(r => r.status).sort(), ['fulfilled', 'rejected']);
});

test('blocked days and times outside the schedule are refused', async () => {
  await assert.rejects(book('09:00', 'p1', '2030-01-14'), { httpStatus: 409 });
  await assert.rejects(book('15:00'), { httpStatus: 409 });
});

test('times that have passed today are not offered or booked', async () => {
  const clinic = at(`${DAY}T09:10`);
  const { slots } = await clinic.freeSlots(DOCTOR, DAY);
  assert.deepEqual(slots.map(s => [s.time, s.available, s.past]), [['09:00', false, true], ['09:30', true, false], ['10:00', true, false]]);
  const input = { patient_id: 'p1', appointment_date: DAY };
  await assert.rejects(clinic.book({ ...input, appointment_time: '09:00' }, STAFF), { httpStatus: 400 });
  await assert.rejects(clinic.book({ ...input, appointment_date: '2030-01-06' }, STAFF), { httpStatus: 400 });
  const a = await clinic.book({ ...input, appointment_time: '09:30' }, STAFF);
  await assert.rejects(clinic.edit(a.id, { appointment_date: DAY, appointment_time: '09:00' }, STAFF), { httpStatus: 400 });
  assert.equal((await clinic.book(input, STAFF)).appointment_time, null); // today without a time is allowed
});

test('an appointment whose time has passed can still be edited and attended', async () => {
  const a = await book('09:00');
  const clinic = at(`${DAY}T09:20`);
  await clinic.edit(a.id, { title: 'Check-up', appointment_date: DAY, appointment_time: '09:00' }, STAFF);
  await clinic.changeStatus(a.id, ['confirmed'], 'attended', STAFF);
});

test('a day without a schedule accepts any time', async () => {
  assert.equal((await book('15:00', 'p1', '2030-01-08')).status, 'confirmed');
});

test('with several doctors, staff must select one', async () => {
  await db.pool.query(`INSERT INTO admin_users (id, email, name, password_hash, role) VALUES ('doctor-002', 'd2@test.local', 'Second', 'x', 'admin')`);
  await assert.rejects(book('09:00'), { httpStatus: 400 });
  const input = { patient_id: 'p1', appointment_date: DAY, appointment_time: '09:00' };
  assert.equal((await appointments.book({ ...input, doctor_id: 'doctor-002' }, STAFF)).doctor_id, 'doctor-002');
  assert.equal((await slot('09:00'))?.available, true); // the first doctor is still free
});

test('an edit cannot move onto a taken slot, and can keep its own', async () => {
  await book('09:00');
  const b = await book('09:30', 'p2');
  await assert.rejects(appointments.edit(b.id, { appointment_date: DAY, appointment_time: '09:00' }, STAFF), { httpStatus: 409 });
  await appointments.edit(b.id, { title: 'Check-up', appointment_date: DAY, appointment_time: '09:30:00' }, STAFF);
  await appointments.edit(b.id, { appointment_date: DAY, appointment_time: '10:00' }, STAFF);
  assert.equal((await slot('09:30'))?.available, true);
});

test('cancelling frees the slot and is logged once', async () => {
  const a = await book('09:00');
  await appointments.changeStatus(a.id, ['confirmed', 'cancelled'], 'cancelled', STAFF);
  await appointments.changeStatus(a.id, ['confirmed', 'cancelled'], 'cancelled', STAFF);
  assert.equal((await slot('09:00'))?.available, true);
  assert.deepEqual(await log(a.id), ['none>confirmed by staff-001', 'confirmed>cancelled by staff-001']);
  const { rows } = await db.pool.query('SELECT cancelled_by FROM appointments WHERE id = $1', [a.id]);
  assert.equal(rows[0].cancelled_by, 'staff-001');
});

test('a cancelled appointment cannot be brought back onto a taken slot', async () => {
  const a = await book('09:00');
  await appointments.changeStatus(a.id, ['confirmed'], 'cancelled', STAFF);
  await book('09:00', 'p2');
  await assert.rejects(appointments.edit(a.id, { appointment_date: DAY, appointment_time: '09:00', status: 'confirmed' }, STAFF), { httpStatus: 409 });
});

test('only a confirmed appointment can be attended', async () => {
  const a = await book('09:00');
  await appointments.changeStatus(a.id, ['confirmed'], 'attended', STAFF);
  await assert.rejects(appointments.changeStatus(a.id, ['confirmed'], 'attended', STAFF), { httpStatus: 400 });
  await assert.rejects(appointments.changeStatus('missing', ['confirmed'], 'attended', STAFF), { httpStatus: 404 });
});

test('missed appointments are logged with their real old status', async () => {
  const a = await at('2020-01-07T08:00').book({ patient_id: 'p1', appointment_date: '2020-01-07' }, STAFF);
  const b = await book('09:00');
  assert.deepEqual((await appointments.markNoShows()).map(m => m.id), [a.id]);
  assert.deepEqual(await log(a.id), ['none>confirmed by staff-001', 'confirmed>no_show by system']);
  assert.equal((await log(b.id)).length, 1);
  assert.deepEqual(await appointments.markNoShows(), []);
});

test('a patient who is in the queue is not marked as missed', async () => {
  const add = async (patient: string) => (await db.pool.query(
    `INSERT INTO appointments (patient_id, created_by, title, appointment_date, appointment_time, status)
     VALUES ($1, 'staff-001', 'Visit', CURRENT_DATE - 1, '09:00', 'confirmed'), ($1, 'staff-001', 'Visit', CURRENT_DATE, '00:00', 'confirmed') RETURNING id`, [patient])).rows.map(r => r.id);
  const [yesterday] = await add('p1');
  await db.pool.query("INSERT INTO queue (patient_id, position) VALUES ('p1', 1)");
  // The missed visit of yesterday still counts. Only the visit of today is kept.
  assert.deepEqual((await appointments.markNoShows()).map(m => m.id), [yesterday]);
  await db.pool.query('DELETE FROM queue');
});

const repeat = (extra: object) => appointments.book({ patient_id: 'p1', appointment_date: DAY, appointment_time: '09:00', ...extra }, STAFF);
const days = async () => (await db.pool.query("SELECT appointment_date::text AS d FROM appointments WHERE status = 'confirmed' ORDER BY 1")).rows.map(r => r.d);

test('a weekly appointment books each visit and reports the ones it skips', async () => {
  await book('09:00', 'p2', '2030-01-28'); // full. 2030-01-14 is blocked
  const r = await repeat({ frequency: 'weekly', end_date: '2030-02-04' });
  assert.equal(r.visits, 3);
  assert.deepEqual(r.skipped.map((s: { date: string }) => s.date), ['2030-01-14', '2030-01-28']);
  assert.deepEqual(await days(), ['2030-01-07', '2030-01-21', '2030-01-28', '2030-02-04']);
});

test('monthly visits skip Sundays and keep the day of the month', async () => {
  const r = await repeat({ appointment_date: '2030-01-31', frequency: 'monthly', end_date: '2030-05-31' });
  assert.deepEqual(r.skipped.map((s: { date: string }) => s.date), ['2030-03-31']);
  assert.deepEqual(await days(), ['2030-01-31', '2030-02-28', '2030-04-30', '2030-05-31']);
});

test('without an end date, visits are booked for one year', async () => {
  const r = await repeat({ appointment_time: null, frequency: 'weekly', frequency_every: 2 });
  assert.equal(r.visits + r.skipped.length, 27);
  assert.ok((await days()).at(-1)! <= '2031-01-07');
});

test('a first visit that is refused books nothing', async () => {
  await book('09:00', 'p2');
  await assert.rejects(repeat({ frequency: 'weekly' }), { httpStatus: 409 });
  assert.equal((await days()).length, 1);
});

test('wrong or endless repeats are refused', async () => {
  await assert.rejects(repeat({ frequency: 'daily' }), { httpStatus: 400 });
  await assert.rejects(repeat({ frequency: 'weekly', frequency_every: -1 }), { httpStatus: 400 });
  await assert.rejects(repeat({ frequency: 'weekly', end_date: '2030-01-07' }), { httpStatus: 400 });
  await assert.rejects(repeat({ frequency: 'weekly', end_date: '2040-01-07' }), { httpStatus: 400 });
  assert.deepEqual(await days(), []);
});

test('cancelling later visits keeps earlier ones and other appointments', async () => {
  await repeat({ frequency: 'weekly', end_date: '2030-02-04' }); // 7, 21, 28 January and 4 February
  await book('09:30', 'p2', '2030-01-28');
  const { rows: [second] } = await db.pool.query("SELECT id FROM appointments WHERE appointment_date = '2030-01-21'");
  assert.equal(await appointments.cancelFollowing(second.id, STAFF), 3);
  assert.deepEqual(await days(), ['2030-01-07', '2030-01-28']);
  assert.deepEqual(await log(second.id), ['none>confirmed by staff-001', 'confirmed>cancelled by staff-001']);
});

test('an older database gets the doctor of its existing appointments', async () => {
  const a = await book('09:00');
  await db.pool.query(`ALTER TABLE appointments DROP COLUMN doctor_id, DROP COLUMN series_id, DROP COLUMN confirmed_at, DROP COLUMN attended_at, DROP COLUMN no_show_at, DROP COLUMN cancelled_by`);
  await prepareAppointments(db.pool);
  await prepareAppointments(db.pool);
  const { rows } = await db.pool.query('SELECT doctor_id FROM appointments WHERE id = $1', [a.id]);
  assert.equal(rows[0].doctor_id, DOCTOR);
  assert.equal((await slot('09:00'))?.available, false);
});

const rowOf = async (id: string) => (await db.pool.query(
  `SELECT appointment_date::text AS date, TO_CHAR(appointment_time, 'HH24:MI') AS time, status, notes, frequency, doctor_id, sms_sent FROM appointments WHERE id = $1`, [id])).rows[0];

test('reschedule moves one visit, frees its old time and keeps the rest', async () => {
  const a = await appointments.book({ patient_id: 'p1', appointment_date: DAY, appointment_time: '09:00', notes: 'Bring results', frequency: 'weekly', end_date: '2030-01-28' }, STAFF);
  await db.pool.query('UPDATE appointments SET sms_sent = TRUE, sms_sent_at = NOW() WHERE id = $1', [a.id]);
  await appointments.reschedule(a.id, { date: DAY, time: '09:30' }, STAFF);
  assert.deepEqual(await rowOf(a.id), { date: DAY, time: '09:30', status: 'confirmed', notes: 'Bring results', frequency: 'weekly', doctor_id: DOCTOR, sms_sent: true });
  assert.equal((await slot('09:00'))?.available, true);
  assert.equal((await slot('09:30'))?.available, false);

  await appointments.reschedule(a.id, { date: '2030-01-08', time: '15:00' }, STAFF); // no schedule on this day
  const moved = await rowOf(a.id);
  assert.deepEqual([moved.date, moved.time, moved.sms_sent], ['2030-01-08', '15:00', false]); // the new day gets a reminder
  const { rows } = await db.pool.query('SELECT appointment_date::text AS d FROM appointments WHERE series_id = $1 AND id <> $2 ORDER BY 1', [a.series_id, a.id]);
  assert.deepEqual(rows.map(r => r.d), ['2030-01-21', '2030-01-28']);
  const { rows: [last] } = await db.pool.query('SELECT change_reason FROM appointment_status_log WHERE appointment_id = $1 ORDER BY id DESC LIMIT 1', [a.id]);
  assert.equal(last.change_reason, `Moved from ${DAY} 09:30 to 2030-01-08 15:00`);
});

test('reschedule refuses taken, blocked, closed, past, unchanged and invalid times, and changes nothing', async () => {
  const a = await book('09:00');
  await book('09:30', 'p2');
  const refused: [object, number][] = [
    [{ date: DAY, time: '09:30' }, 409], [{ date: '2030-01-14', time: '09:00' }, 409], [{ date: DAY, time: '15:00' }, 409],
    [{ date: '2030-01-06', time: '09:00' }, 400], [{ date: '2020-01-06', time: '09:00' }, 400], [{ date: DAY, time: '09:00:00' }, 400],
    [{ time: '09:00' }, 400], [{ date: '2030-13-45' }, 400], [{ date: DAY, time: '99:99' }, 400], [{ date: DAY, time: '10:00', doctor_id: 'nobody' }, 400],
  ];
  for (const [input, httpStatus] of refused) await assert.rejects(appointments.reschedule(a.id, input, STAFF), { httpStatus }, JSON.stringify(input));
  const row = await rowOf(a.id);
  assert.deepEqual([row.date, row.time], [DAY, '09:00']);
  await assert.rejects(appointments.reschedule('none', { date: DAY, time: '10:00' }, STAFF), { httpStatus: 404 });
});

test('a missed appointment is confirmed again when it moves, but an attended or cancelled one stays', async () => {
  const a = await book('09:00');
  for (const status of ['attended', 'cancelled']) {
    await db.pool.query('UPDATE appointments SET status = $2 WHERE id = $1', [a.id, status]);
    await assert.rejects(appointments.reschedule(a.id, { date: DAY, time: '10:00' }, STAFF), { httpStatus: 400 });
  }
  await db.pool.query(`UPDATE appointments SET status = 'no_show', no_show_at = NOW() WHERE id = $1`, [a.id]);
  await appointments.reschedule(a.id, { date: DAY, time: '10:00' }, STAFF);
  assert.equal((await rowOf(a.id)).status, 'confirmed');
});

test('two moves to the same time at the same moment: only one succeeds', async () => {
  const [a, b] = [await book('09:00'), await book('09:30', 'p2')];
  const results = await Promise.allSettled([a, b].map(x => appointments.reschedule(x.id, { date: DAY, time: '10:00' }, STAFF)));
  assert.deepEqual(results.map(r => r.status).sort(), ['fulfilled', 'rejected']);
});
