/**
 * Appointment rules: free slots, booking, edits and status changes.
 *
 * Every write to an appointment goes through this module, so a full or blocked
 * slot is always refused and every status change is always logged.
 * Refused requests throw AppointmentError with the HTTP status to answer with.
 */
import type { Pool, PoolClient } from 'pg';
import { weekday } from './clinicDate.js';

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

export interface Slot { time: string; available: boolean; appointment_count: number }
export interface DaySlots { blocked: boolean; no_schedule?: boolean; slots: Slot[] }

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

/** Upgrades databases created before appointments had a doctor. Safe to run at every start. */
export async function prepareAppointments(db: Db): Promise<void> {
  const { rows } = await db.query("SELECT to_regclass('appointments') AS t");
  if (!rows[0].t) return;
  await db.query(`
    ALTER TABLE appointments
      ADD COLUMN IF NOT EXISTS doctor_id    TEXT REFERENCES admin_users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMP,
      ADD COLUMN IF NOT EXISTS attended_at  TIMESTAMP,
      ADD COLUMN IF NOT EXISTS no_show_at   TIMESTAMP,
      ADD COLUMN IF NOT EXISTS cancelled_by TEXT;
    CREATE INDEX IF NOT EXISTS idx_appt_doctor_date ON appointments(doctor_id, appointment_date);
  `);
  // The doctor who booked it, or the clinic's only doctor. Otherwise it stays unknown.
  await db.query(`
    UPDATE appointments a SET doctor_id = COALESCE(
      (SELECT id FROM admin_users WHERE id = a.created_by AND role = 'admin'),
      (SELECT MIN(id) FROM admin_users WHERE role = 'admin' HAVING COUNT(*) = 1))
    WHERE doctor_id IS NULL
  `);
}

export function createAppointments(pool: Pool) {
  async function transaction<T>(work: (db: PoolClient) => Promise<T>): Promise<T> {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const result = await work(db);
      await db.query('COMMIT');
      return result;
    } catch (err) {
      await db.query('ROLLBACK');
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
    for (let m = toMinutes(schedule.start_time); m < toMinutes(schedule.end_time); m += schedule.slot_duration_minutes) {
      const time = toTime(m);
      const count = counts.get(time) ?? 0;
      slots.push({ time, available: count < schedule.max_patients_per_slot, appointment_count: count });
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
    const { rows } = await db.query("SELECT id FROM admin_users WHERE role = 'admin'");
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

  return {
    freeSlots: (doctorId: string, date: string) => daySlots(pool, doctorId, date),

    /** Books as confirmed. Patients do not need to confirm. */
    book: (input: BookingInput, actor: Actor) => transaction(async db => {
      if (!input.patient_id || !input.appointment_date) throw new AppointmentError(400, 'patient_id and appointment_date are required');
      const doctorId = await resolveDoctor(db, input.doctor_id, actor.id);
      if (doctorId) await claimSlot(db, doctorId, input.appointment_date, input.appointment_time || null);
      const { rows: [appointment] } = await db.query(
        `INSERT INTO appointments (patient_id, created_by, doctor_id, title, notes, appointment_date, appointment_time, frequency, frequency_every, end_date, status, booking_type)
         VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,$10::date,'confirmed',$11) RETURNING *`,
        [input.patient_id, actor.id, doctorId, input.title || 'Follow-up Consultation', input.notes || null, input.appointment_date,
          input.appointment_time || null, input.frequency || 'once', input.frequency_every || 1, input.end_date || null, input.booking_type || 'standard']
      );
      await logStatus(db, appointment.id, 'none', 'confirmed', actor);
      return appointment;
    }),

    edit: (id: string, input: AppointmentInput & { status?: AppointmentStatus }, actor: Actor) => transaction(async db => {
      if (input.status && !STATUSES.includes(input.status)) throw new AppointmentError(400, 'Invalid status');
      const old = await lock(db, id);
      const date = input.appointment_date || old.date;
      const time = input.appointment_time?.slice(0, 5) || null;
      const status = input.status || old.status;
      const moved = date !== old.date || time !== old.time;
      if (old.doctor_id && holdsSlot(status) && (moved || !holdsSlot(old.status))) {
        await claimSlot(db, old.doctor_id, date, time, id);
      }
      await db.query(
        `UPDATE appointments SET title=$1, notes=$2, appointment_date=$3, appointment_time=$4, frequency=$5, frequency_every=$6, end_date=$7 WHERE id=$8`,
        [input.title || 'Follow-up Consultation', input.notes || null, date, time, input.frequency || 'once', input.frequency_every || 1, input.end_date || null, id]
      );
      if (status !== old.status) await applyStatus(db, id, old.status, status, actor);
    }),

    /** Changes the status only when it is one of `from` now. Otherwise throws 400. */
    changeStatus: (id: string, from: AppointmentStatus[], to: AppointmentStatus, actor: Actor) => transaction(async db => {
      const { status } = await lock(db, id);
      if (!from.includes(status)) throw new AppointmentError(400, `This appointment cannot be changed. Its status is ${status.replace('_', ' ')}.`);
      if (status !== to) await applyStatus(db, id, status, to, actor);
    }),

    /** Marks appointments 30 minutes past their time as missed, and returns them. */
    async markNoShows(): Promise<{ id: string; full_name: string; contact_number: string | null }[]> {
      const { rows } = await pool.query(`
        WITH due AS (
          SELECT id, status FROM appointments
          WHERE status IN ('pending', 'confirmed')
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
