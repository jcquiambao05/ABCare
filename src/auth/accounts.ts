/** Account rules shared by server.ts and authRoutes.ts: places, disabled accounts and Google sign in. */
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import type { Pool, PoolClient } from 'pg';

export type AccountRole = 'staff' | 'admin';
export const isAccountRole = (role: unknown): role is AccountRole => role === 'staff' || role === 'admin';

/** The schema gives new accounts '!', which no password matches. The others are hashes of passwords that were public until 30 December 2026. */
export const UNSAFE_PASSWORD_HASHES = [
  '!',
  '$2b$12$C2OVqQFQJc38IJ.dw.NBhOXf3/kZtcL4InN5oBcqhA36X4LgsYftC',
  '$2b$12$UPmu9L9wjf.Suq9Y9i0RMeAreKQws1VwEuSaKjDPJYnH0sMDsaUba',
  '$2b$12$ibbfQisjl1nsnx50Xv9q0.wVa1baNl5ZdbdtsMjOqbAVg2iwPXPRa',
];

const MAX_PER_ROLE = 2;
const cleanEmail = (email: string) => email.trim().toLowerCase();

/** Upgrades databases created before this version, including restored backups. Safe to run at every start. */
export async function prepareAccounts(db: PoolClient): Promise<void> {
  const { rows: [found] } = await db.query("SELECT to_regclass('admin_users') AS users, to_regclass('google_allowed_emails') AS google");
  if (!found.users) return;
  await db.query(`
    ALTER TABLE admin_users
      ADD COLUMN IF NOT EXISTS approved        BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS mfa_skipped     BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS disabled        BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0
  `);
  if (found.google) return;
  // Only once: later changes are made in the Admin panel, and a removed address must not return
  const emails = [...new Set((process.env.GOOGLE_ALLOWED_EMAILS || '').split(',').map(cleanEmail).filter(Boolean))];
  await db.query('BEGIN');
  try {
    await db.query(`
      CREATE TABLE google_allowed_emails (
        email    TEXT PRIMARY KEY,
        role     TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('staff', 'admin')),
        added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`);
    await db.query('INSERT INTO google_allowed_emails (email) SELECT unnest($1::text[])', [emails]);
    await db.query('COMMIT');
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  }
}

/** Places left for each role. A disabled account, or one that waits for approval, does not use one. */
export async function freePlaces(pool: Pool): Promise<Record<AccountRole, number>> {
  const { rows: [used] } = await pool.query(`
    SELECT COUNT(*) FILTER (WHERE role = 'staff')::int AS staff, COUNT(*) FILTER (WHERE role = 'admin')::int AS admin
    FROM admin_users WHERE approved AND NOT disabled`);
  return { staff: Math.max(0, MAX_PER_ROLE - used.staff), admin: Math.max(0, MAX_PER_ROLE - used.admin) };
}

export async function isGoogleEmail(pool: Pool, email: string): Promise<boolean> {
  return (await pool.query('SELECT 1 FROM google_allowed_emails WHERE email = $1', [cleanEmail(email)])).rows.length > 0;
}

/** The error codes are shown as text on the sign in screen */
export class GoogleSignInError extends Error {
  constructor(public code: 'unauthorized_account' | 'account_disabled' | 'pending_approval' | 'max_users_reached') { super(code); }
}

/** The account of a Google user. The first sign in creates it with the role chosen by the Super Admin. */
export async function googleAccount(pool: Pool, googleEmail: string, name?: string) {
  const email = cleanEmail(googleEmail);
  const { rows: [allowed] } = await pool.query('SELECT role FROM google_allowed_emails WHERE email = $1', [email]);
  if (!allowed) throw new GoogleSignInError('unauthorized_account');

  const { rows: [user] } = await pool.query('SELECT * FROM admin_users WHERE email = $1', [email]);
  if (user) {
    if (user.disabled) throw new GoogleSignInError('account_disabled');
    if (!user.approved) throw new GoogleSignInError('pending_approval');
    return user;
  }

  if ((await freePlaces(pool))[allowed.role as AccountRole] <= 0) throw new GoogleSignInError('max_users_reached');
  const unusedPassword = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
  const { rows: [created] } = await pool.query(
    'INSERT INTO admin_users (id, email, name, password_hash, role) VALUES ($1, $2, $3, $4, $5) RETURNING *',
    [crypto.randomBytes(16).toString('hex'), email, name || email.split('@')[0], unusedPassword, allowed.role]
  );
  return created;
}
