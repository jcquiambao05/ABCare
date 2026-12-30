/**
 * Appointment rules: free slots, booking, edits and status changes.
 *
 * Every write to an appointment goes through this module, so a full or blocked
 * slot is always refused and every status change is always logged.
 * Refused requests throw AppointmentError with the HTTP status to answer with.
 */
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { addDays, addMonths, clinicTime, clinicToday, weekday } from './clinicDate.js';

export type AppointmentStatus = 'pending' | 'confirmed' | 'attended' | 'no_show' | 'cancelled';

export interface Actor { id: string; ip?: string }

export interface AppointmentInput {
  title?: string;
  notes?: string | null;
  appointment_date?: string;
  appointment_time?: string | null;
  frequency?: string;
  frequency_every?: number;
  end_date?: string | null;
}

export interface BookingInput extends AppointmentInput {
  patient_id: string;
  doctor_id?: string | null;
  booking_type?: string;
}

export interface Slot { time: string; available: boolean; past: boolean; appointment_count: number }
export interface DaySlots { blocked: boolean; no_schedule?: boolean; slots: Slot[] }

/** A later visit that was not booked, and why */
export interface SkippedVisit { date: string; reason: string }

export class AppointmentError extends Error {
  constructor(readonly httpStatus: number, message: string) {
    super(message);
    this.name = 'AppointmentError';
  }
}

type Db = Pool | PoolClient;

const STATUSES: AppointmentStatus[] = ['pending', 'confirmed', 'attended', 'no_show', 'cancelled'];
const holdsSlot = (status: AppointmentStatus) => status !== 'cancelled' && status !== 'no_show';
const toMinutes = (time: string) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };
const toTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

const MAX_VISITS = 104; // two years of weekly visits

/** The days after `start` on which the appointment repeats: until `end`, or for one year. */
function laterDays(start: string, frequency: string, every: number, end: string | null): string[] {
  if (frequency === 'once') return [];
  const step: Record<string, (n: number) => string> = {
    weekly: n => addDays(start, 7 * n),
    monthly: n => addMonths(start, n), // always from the first day, so the 31st comes back after February
    yearly: n => addMonths(start, 12 * n),
  };
  if (!step[frequency] || !Number.isInteger(every) || every < 1) throw new AppointmentError(400, 'Invalid repeat settings.');
  if (end && end <= start) throw new AppointmentError(400, 'The end date must be after the appointment.');
  const last = end ?? addMonths(start, 12);
  const days: string[] = [];
  for (let n = every, day = step[frequency](n); day <= last; n += every, day = step[frequency](n)) {
    days.push(day);
    if (days.length >= MAX_VISITS) throw new AppointmentError(400, `This repeats more than ${MAX_VISITS} times. Choose an earlier end date.`);
  }
  return days;
}

/** Upgrades databases created before appointments had a doctor or a series. Safe to run at every start. */
export async function prepareAppointments(db: Db): Promise<void> {
  const { rows } = await db.query("SELECT to_regclass('appointments') AS t");
  if (!rows[0].t) return;
  await db.query(`
    ALTER TABLE appointments
      ADD COLUMN IF NOT EXISTS doctor_id    TEXT REFERENCES admin_users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS series_id    TEXT,
      ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMP,
      ADD COLUMN IF NOT EXISTS attended_at  TIMESTAMP,
      ADD COLUMN IF NOT EXISTS no_show_at   TIMESTAMP,
      ADD COLUMN IF NOT EXISTS cancelled_by TEXT;
    CREATE INDEX IF NOT EXISTS idx_appt_doctor_date ON appointments(doctor_id, appointment_date);
    CREATE INDEX IF NOT EXISTS idx_appt_series ON appointments(series_id) WHERE series_id IS NOT NULL;
  `);
  // The doctor who booked it, or the clinic's only doctor. Otherwise it stays unknown.
  await db.query(`
    UPDATE appointments a SET doctor_id = COALESCE(
      (SELECT id FROM admin_users WHERE id = a.created_by AND role = 'admin'),
      (SELECT MIN(id) FROM admin_users WHERE role = 'admin' HAVING COUNT(*) = 1))
    WHERE doctor_id IS NULL
  `);
}

/** `now` is the clock. Tests set it. */
export function createAppointments(pool: Pool, now: () => Date = () => new Date()) {
  const isPast = (date: string, time: string | null) => {
    const today = clinicToday(now());
    return date < today || (date === today && time !== null && time.slice(0, 5) < clinicTime(now()));
  };
  // The no-show job would mark it as missed and text the patient
  const refusePast = (date: string, time: string | null) => {
    if (isPast(date, time)) throw new AppointmentError(400, 'This time has already passed. Choose a later time.');
  };

  async function transaction<T>(work: (db: PoolClient) => Promise<T>): Promise<T> {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const result = await work(db);
      await db.query('COMMIT');
      return result;
    } catch (err) {
      await db.query('ROLLBACK').catch(() => { /* the connection is lost */ });
      throw err;
    } finally { db.release(); }
  }

  async function daySlots(db: Db, doctorId: string, date: string, ignoreId: string | null = null): Promise<DaySlots> {
    const block = await db.query('SELECT 1 FROM schedule_blocks WHERE doctor_id = $1 AND block_date = $2', [doctorId, date]);
    if (block.rows.length) return { blocked: true, slots: [] };

    const { rows: [schedule] } = await db.query(
      'SELECT * FROM doctor_schedules WHERE doctor_id = $1 AND day_of_week = $2 AND is_active = true',
      [doctorId, weekday(date)]
    );
    if (!schedule) return { blocked: false, no_schedule: true, slots: [] };

    const booked = await db.query(
      `SELECT TO_CHAR(appointment_time, 'HH24:MI') AS time, COUNT(*)::int AS count FROM appointments
       WHERE doctor_id = $1 AND appointment_date = $2 AND appointment_time IS NOT NULL
         AND status NOT IN ('cancelled', 'no_show') AND id IS DISTINCT FROM $3
       GROUP BY 1`,
      [doctorId, date, ignoreId]
    );
    const counts = new Map<string, number>(booked.rows.map(r => [r.time, r.count]));

    const slots: Slot[] = [];
    const step = schedule.slot_duration_minutes > 0 ? schedule.slot_duration_minutes : 30; // 0 or less would never end
    for (let m = toMinutes(schedule.start_time); m < toMinutes(schedule.end_time); m += step) {
      const time = toTime(m);
      const count = counts.get(time) ?? 0;
      const past = isPast(date, time);
      slots.push({ time, available: !past && count < schedule.max_patients_per_slot, past, appointment_count: count });
    }
    return { blocked: false, no_schedule: false, slots };
  }

  /** Refuses a blocked day or a full slot. A day without a schedule accepts any time. */
  async function claimSlot(db: PoolClient, doctorId: string, date: string, time: string | null, ignoreId: string | null = null) {
    // Two bookings for the same doctor and day wait for each other
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${doctorId}|${date}`]);
    const day = await daySlots(db, doctorId, date, ignoreId);
    if (day.blocked) throw new AppointmentError(409, 'The doctor is not available on this date.');
    if (!time || day.no_schedule) return;
    const slot = day.slots.find(s => s.time === time.slice(0, 5));
    if (!slot) throw new AppointmentError(409, "This time is outside the doctor's schedule.");
    if (!slot.available) throw new AppointmentError(409, 'This time is already booked. Choose another time.');
  }

  /** The doctor asked for, else the doctor who is booking, else the clinic's only doctor. */
  async function resolveDoctor(db: Db, wanted: string | null | undefined, actorId: string): Promise<string | null> {
    const { rows } = await db.query("SELECT id FROM admin_users WHERE role = 'admin' AND NOT disabled");
    const ids = rows.map(r => r.id as string);
    if (wanted) {
      if (!ids.includes(wanted)) throw new AppointmentError(400, 'The selected doctor does not exist.');
      return wanted;
    }
    if (ids.includes(actorId)) return actorId;
    if (ids.length > 1) throw new AppointmentError(400, 'Select a doctor.');
    return ids[0] ?? null;
  }

  const logStatus = (db: Db, id: string, from: string, to: string, actor: Actor) => db.query(
    `INSERT INTO appointment_status_log (appointment_id, old_status, new_status, changed_by, ip_address)
     VALUES ($1, $2, $3, $4, $5)`,
    [id, from, to, actor.id, actor.ip ?? null]
  );

  const lock = async (db: Db, id: string) => {
    const { rows: [row] } = await db.query(
      `SELECT id, status, doctor_id, appointment_date::text AS date, TO_CHAR(appointment_time, 'HH24:MI') AS time
       FROM appointments WHERE id = $1 FOR UPDATE`, [id]);
    if (!row) throw new AppointmentError(404, 'Appointment not found');
    return row as { id: string; status: AppointmentStatus; doctor_id: string | null; date: string; time: string | null };
  };

  async function applyStatus(db: Db, id: string, from: AppointmentStatus, to: AppointmentStatus, actor: Actor) {
    await db.query(
      `UPDATE appointments SET status = $2,
         confirmed_at = CASE WHEN $2 = 'confirmed' THEN NOW() ELSE confirmed_at END,
         attended_at  = CASE WHEN $2 = 'attended'  THEN NOW() ELSE attended_at END,
         no_show_at   = CASE WHEN $2 = 'no_show'   THEN NOW() ELSE no_show_at END,
         cancelled_by = CASE WHEN $2 = 'cancelled' THEN $3 ELSE NULL END
       WHERE id = $1`, [id, to, actor.id]);
    await logStatus(db, id, from, to, actor);
  }

  /** Adds to the end of today's queue. Returns null when the patient is already waiting or in consultation. */
  async function enqueue(db: Db, patientId: string) {
    // One at a time, so two entries never get the same position
    await db.query("SELECT pg_advisory_xact_lock(hashtext('queue'))");
    const { rows: [entry] } = await db.query(
      `INSERT INTO queue (patient_id, position)
       SELECT $1, COALESCE(MAX(position), 0) + 1 FROM queue WHERE queued_date = CURRENT_DATE AND archived = false
       HAVING NOT EXISTS (SELECT 1 FROM queue WHERE patient_id = $1 AND queued_date = CURRENT_DATE AND archived = false AND status <> 'done')
       RETURNING *`, [patientId]);
    return entry ?? null;
  }

  return {
    freeSlots: (doctorId: string, date: string) => daySlots(pool, doctorId, date),

    /**
     * Books as confirmed. Patients do not need to confirm.
     * A repeating appointment books each later visit too. Later visits that fall on a
     * Sunday, a blocked day or a full slot are skipped and returned.
     */
    book: (input: BookingInput, actor: Actor) => transaction(async db => {
      if (!input.patient_id || !input.appointment_date) throw new AppointmentError(400, 'patient_id and appointment_date are required');
      const frequency = input.frequency || 'once';
      const every = Number(input.frequency_every || 1);
      const time = input.appointment_time || null;
      refusePast(input.appointment_date, time);
      const later = laterDays(input.appointment_date, frequency, every, input.end_date || null);
      const doctorId = await resolveDoctor(db, input.doctor_id, actor.id);
      const seriesId = later.length ? randomUUID() : null;

      const bookDay = async (date: string) => {
        if (doctorId) await claimSlot(db, doctorId, date, time);
        const { rows: [appointment] } = await db.query(
          `INSERT INTO appointments (patient_id, created_by, doctor_id, title, notes, appointment_date, appointment_time, frequency, frequency_every, end_date, status, booking_type, series_id)
           VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,$10::date,'confirmed',$11,$12) RETURNING *`,
          [input.patient_id, actor.id, doctorId, input.title || 'Follow-up Consultation', input.notes || null, date,
            time, frequency, every, input.end_date || null, input.booking_type || 'standard', seriesId]
        );
        await logStatus(db, appointment.id, 'none', 'confirmed', actor);
        return appointment;
      };

      const first = await bookDay(input.appointment_date);
      const skipped: SkippedVisit[] = [];
      for (const date of later) {
        if (weekday(date) === 0) { skipped.push({ date, reason: 'The clinic is closed on Sundays.' }); continue; }
        try { await bookDay(date); }
        catch (err) {
          if (!(err instanceof AppointmentError)) throw err;
          skipped.push({ date, reason: err.message });
        }
      }
      return { ...first, visits: 1 + later.length - skipped.length, skipped };
    }),

    /** Cancels this visit and the later ones of its series that are still open. Returns how many. */
    cancelFollowing: (id: string, actor: Actor) => transaction(async db => {
      const { rows } = await db.query(
        `SELECT a.id, a.status FROM appointments a JOIN appointments this ON this.id = $1
         WHERE (a.id = this.id OR (a.series_id = this.series_id AND a.appointment_date > this.appointment_date))
           AND a.status IN ('pending', 'confirmed')
         ORDER BY a.appointment_date FOR UPDATE OF a`, [id]);
      for (const a of rows) await applyStatus(db, a.id, a.status, 'cancelled', actor);
      return rows.length;
    }),

    edit: (id: string, input: AppointmentInput & { status?: AppointmentStatus }, actor: Actor) => transaction(async db => {
      if (input.status && !STATUSES.includes(input.status)) throw new AppointmentError(400, 'Invalid status');
      const old = await lock(db, id);
      const date = input.appointment_date || old.date;
      const time = input.appointment_time?.slice(0, 5) || null;
      const status = input.status || old.status;
      const moved = date !== old.date || time !== old.time;
      const open = status === 'pending' || status === 'confirmed';
      if (open && (moved || status !== old.status)) refusePast(date, time);
      if (old.doctor_id && holdsSlot(status) && (moved || !holdsSlot(old.status))) {
        await claimSlot(db, old.doctor_id, date, time, id);
      }
      await db.query(
        `UPDATE appointments SET title=$1, notes=$2, appointment_date=$3, appointment_time=$4, frequency=$5, frequency_every=$6, end_date=$7 WHERE id=$8`,
        [input.title || 'Follow-up Consultation', input.notes || null, date, time, input.frequency || 'once', input.frequency_every || 1, input.end_date || null, id]
      );
      if (status !== old.status) await applyStatus(db, id, old.status, status, actor);
    }),

    /**
     * Moves one visit to another date, time or doctor. The other visits of its series stay.
     * A missed appointment is confirmed again. A new date gets its own SMS reminder.
     */
    reschedule: (id: string, input: { date?: string; time?: string | null; doctor_id?: string | null }, actor: Actor) => transaction(async db => {
      const date = input.date ?? '';
      const time = input.time?.slice(0, 5) || null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new AppointmentError(400, 'Choose a date.');
      if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new AppointmentError(400, 'Choose a valid time.');
      const old = await lock(db, id);
      if (!['pending', 'confirmed', 'no_show'].includes(old.status)) {
        throw new AppointmentError(400, `This appointment cannot be moved. Its status is ${old.status}.`);
      }
      const doctorId = await resolveDoctor(db, input.doctor_id ?? old.doctor_id, actor.id);
      if (date === old.date && time === old.time && doctorId === old.doctor_id) throw new AppointmentError(400, 'Choose a different date or time.');
      refusePast(date, time);
      if (weekday(date) === 0) throw new AppointmentError(400, 'The clinic is closed on Sundays.');
      if (doctorId) await claimSlot(db, doctorId, date, time, id);

      const status = old.status === 'no_show' ? 'confirmed' : old.status;
      await db.query(
        `UPDATE appointments SET appointment_date = $2::date, appointment_time = $3, doctor_id = $4, status = $5, no_show_at = NULL,
           sms_sent = sms_sent AND appointment_date = $2::date,
           sms_sent_at = CASE WHEN appointment_date = $2::date THEN sms_sent_at END
         WHERE id = $1`, [id, date, time, doctorId, status]);
      const when = (d: string, t: string | null) => (t ? `${d} ${t}` : d);
      const move = `Moved from ${when(old.date, old.time)} to ${when(date, time)}`;
      await db.query(
        `INSERT INTO appointment_status_log (appointment_id, old_status, new_status, changed_by, ip_address, change_reason)
         VALUES ($1, $2, $3, $4, $5, $6)`, [id, old.status, status, actor.id, actor.ip ?? null, move]);
      return { move };
    }),

    /** Changes the status only when it is one of `from` now. Otherwise throws 400. */
    changeStatus: (id: string, from: AppointmentStatus[], to: AppointmentStatus, actor: Actor) => transaction(async db => {
      const { status } = await lock(db, id);
      if (!from.includes(status)) throw new AppointmentError(400, `This appointment cannot be changed. Its status is ${status.replace('_', ' ')}.`);
      if (status !== to) await applyStatus(db, id, status, to, actor);
    }),

    /** The patient of today's appointment is here: marks it attended and adds the patient to the queue. */
    arrive: (id: string, actor: Actor) => transaction(async db => {
      const { status, date } = await lock(db, id);
      if (date !== clinicToday(now())) throw new AppointmentError(400, 'Only an appointment of today can be marked as arrived.');
      if (status === 'cancelled') throw new AppointmentError(400, 'This appointment was cancelled.');
      if (status !== 'attended') await applyStatus(db, id, status, 'attended', actor);
      const { rows: [{ patient_id }] } = await db.query('SELECT patient_id FROM appointments WHERE id = $1', [id]);
      return { patient_id: patient_id as string, entry: await enqueue(db, patient_id) };
    }),

    /** Adds a patient to today's queue. Their appointment of today, if there is exactly one, becomes attended. */
    addToQueue: (patientId: string, actor: Actor) => transaction(async db => {
      const entry = await enqueue(db, patientId);
      if (!entry) throw new AppointmentError(409, 'This patient is already in the queue.');
      const { rows } = await db.query(
        `SELECT id, status FROM appointments WHERE patient_id = $1 AND appointment_date = $2::date
           AND status IN ('pending', 'confirmed', 'no_show') FOR UPDATE`, [patientId, clinicToday(now())]);
      if (rows.length === 1) await applyStatus(db, rows[0].id, rows[0].status, 'attended', actor);
      return entry;
    }),

    /** Takes a waiting patient out of the queue. An appointment that became attended by adding them is confirmed again. */
    removeFromQueue: (entryId: string, actor: Actor) => transaction(async db => {
      const { rows: [entry] } = await db.query('SELECT patient_id, status FROM queue WHERE id = $1 AND archived = false FOR UPDATE', [entryId]);
      if (!entry) throw new AppointmentError(404, 'This patient is no longer in the queue.');
      if (entry.status !== 'waiting') throw new AppointmentError(400, 'Only a waiting patient can be removed. Move the patient back to waiting first.');
      // Both times come from the same transaction, so they are equal
      const { rows } = await db.query(
        `SELECT a.id FROM appointments a JOIN queue q ON q.id = $1
         WHERE a.patient_id = q.patient_id AND a.status = 'attended' AND a.attended_at = q.created_at FOR UPDATE OF a`, [entryId]);
      for (const a of rows) await applyStatus(db, a.id, 'attended', 'confirmed', actor);
      await db.query('DELETE FROM queue WHERE id = $1', [entryId]);
      return entry.patient_id as string;
    }),

    /** Marks appointments 30 minutes past their time as missed, and returns them. */
    async markNoShows(): Promise<{ id: string; full_name: string; contact_number: string | null }[]> {
      const { rows } = await pool.query(`
        WITH due AS (
          SELECT id, status FROM appointments a
          WHERE status IN ('pending', 'confirmed')
            -- a patient in the queue today is at the clinic
            AND NOT EXISTS (SELECT 1 FROM queue q WHERE q.patient_id = a.patient_id AND q.queued_date = CURRENT_DATE
              AND a.appointment_date = CURRENT_DATE AND q.archived = false AND q.status <> 'done')
            AND (appointment_date < CURRENT_DATE
              OR (appointment_date = CURRENT_DATE AND appointment_time < CURRENT_TIME - INTERVAL '30 minutes'))
          FOR UPDATE
        ), missed AS (
          UPDATE appointments a SET status = 'no_show', no_show_at = NOW()
          FROM due WHERE a.id = due.id
          RETURNING a.id, a.patient_id, due.status AS old_status
        ), logged AS (
          INSERT INTO appointment_status_log (appointment_id, old_status, new_status, changed_by)
          SELECT id, old_status, 'no_show', 'system' FROM missed
        )
        SELECT m.id, p.full_name, p.contact_number FROM missed m JOIN patients p ON p.id = m.patient_id
      `);
      return rows;
    },
  };
}
