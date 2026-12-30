/**
 * Upgrades databases created by an earlier database/full_schema.sql, from 13 May 2026 on, including restored backups.
 * Safe to run at every start: each step does nothing when the database already has it.
 * Accounts and appointments have their own steps in accounts.ts and appointments.ts, which run after this.
 */
import type { PoolClient } from 'pg';

const STEPS: { table: string; sql: string }[] = [
  { table: 'consultation_records', sql: `ALTER TABLE consultation_records ADD COLUMN IF NOT EXISTS vitals JSONB NOT NULL DEFAULT '{}'` },
  {
    table: 'patients', sql: `
      ALTER TABLE patients
        ADD COLUMN IF NOT EXISTS verified_by_doctor BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS verified_by TEXT`,
  },
  {
    table: 'procedures', sql: `
      ALTER TABLE procedures
        DROP CONSTRAINT IF EXISTS procedures_procedure_type_check,
        ADD COLUMN IF NOT EXISTS description TEXT,
        ADD COLUMN IF NOT EXISTS custom_type TEXT`,
  },
  {
    table: 'admin_users', sql: `
      ALTER TABLE admin_users
        ADD COLUMN IF NOT EXISTS password_must_change BOOLEAN DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS reset_token_created_at TIMESTAMPTZ;
      DO $$ BEGIN
        IF (SELECT data_type FROM information_schema.columns
            WHERE table_schema = current_schema() AND table_name = 'admin_users' AND column_name = 'reset_token_expiry') = 'timestamp without time zone' THEN
          ALTER TABLE admin_users ALTER COLUMN reset_token_expiry TYPE TIMESTAMPTZ USING reset_token_expiry AT TIME ZONE 'Asia/Manila';
        END IF;
      END $$`,
  },
  {
    table: 'appointments', sql: `
      ALTER TABLE appointments ADD COLUMN IF NOT EXISTS booking_type TEXT NOT NULL DEFAULT 'standard';
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'appointments'::regclass AND conname = 'appointments_booking_type_check') THEN
          ALTER TABLE appointments ADD CONSTRAINT appointments_booking_type_check CHECK (booking_type IN ('standard', 'walk_in'));
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'appointments'::regclass AND conname = 'appointments_status_check'
                         AND pg_get_constraintdef(oid) LIKE '%no_show%') THEN
          ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_status_check;
          UPDATE appointments SET status = CASE status WHEN 'scheduled' THEN 'confirmed' WHEN 'completed' THEN 'attended' ELSE status END;
          ALTER TABLE appointments ALTER COLUMN status SET DEFAULT 'pending';
          ALTER TABLE appointments ADD CONSTRAINT appointments_status_check
            CHECK (status IN ('pending', 'confirmed', 'attended', 'no_show', 'cancelled'));
        END IF;
      END $$`,
  },
  {
    // One row for each doctor and day. Of repeated rows, the newest is the one the doctor saved last.
    table: 'doctor_schedules', sql: `
      DO $$ BEGIN
        IF to_regclass('idx_doctor_schedules_day') IS NULL THEN
          DELETE FROM doctor_schedules WHERE id IN (
            SELECT id FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY doctor_id, day_of_week ORDER BY created_at DESC NULLS LAST, id) AS n FROM doctor_schedules) d WHERE n > 1);
          CREATE UNIQUE INDEX idx_doctor_schedules_day ON doctor_schedules(doctor_id, day_of_week);
        END IF;
      END $$`,
  },
];

export async function upgradeDatabase(db: PoolClient): Promise<void> {
  await db.query('BEGIN');
  try {
    for (const { table, sql } of STEPS) {
      if ((await db.query('SELECT to_regclass($1) AS t', [table])).rows[0].t) await db.query(sql);
    }
    await db.query('COMMIT');
  } catch (err) {
    await db.query('ROLLBACK').catch(() => { /* the connection is lost */ });
    throw err;
  }
}
