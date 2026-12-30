/**
 * Gives each account that has no password of its own a random temporary one, and prints it once.
 * That is a new installation, or an older one that still has a password from the earlier public list.
 * The setup scripts run it. It does nothing when every account has its own password.
 *   Docker: docker compose exec -T app node build/first-passwords.js
 *   Local:  npm run first-passwords
 */
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import dotenv from 'dotenv';
import pg from 'pg';
import { UNSAFE_PASSWORD_HASHES } from './accounts.js';

dotenv.config({ quiet: true });

// No characters that look the same, such as 0 and O
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const newPassword = () => `${Array.from({ length: 12 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('')}-Aa2`;
const ROLES: Record<string, string> = { superadmin: 'Super Admin', admin: 'Doctor', staff: 'Staff' };

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  // A disabled account gets no password. The Super Admin sets a temporary one after enabling it.
  await pool.query("UPDATE admin_users SET password_hash = '!', session_version = session_version + 1 WHERE disabled AND password_hash <> '!' AND password_hash = ANY($1)", [UNSAFE_PASSWORD_HASHES]);
  const { rows } = await pool.query(
    "SELECT id, email, role, password_hash FROM admin_users WHERE password_hash = ANY($1) AND NOT disabled ORDER BY role = 'superadmin' DESC, role", [UNSAFE_PASSWORD_HASHES]);
  const lines: string[] = [];
  for (const user of rows) {
    const password = newPassword();
    // The old hash is checked again, so a password that was just changed is never replaced
    const { rowCount } = await pool.query(
      `UPDATE admin_users SET password_hash = $1, password_must_change = TRUE, session_version = session_version + 1, failed_login_attempts = 0, locked_until = NULL
       WHERE id = $2 AND password_hash = $3`, [await bcrypt.hash(password, 12), user.id, user.password_hash]);
    if (rowCount) lines.push(`  ${(ROLES[user.role] ?? user.role).padEnd(12)} ${user.email.padEnd(30)} ${password}`);
  }
  if (lines.length) {
    console.log(`\nTemporary passwords. Write them down now, they are not shown again.\n\n${lines.join('\n')}\n\nEach first sign in asks for a new password.\n`);
  }
} catch (err) {
  console.error('The first passwords were not set:', (err as Error).message);
  process.exitCode = 1;
} finally { await pool.end(); }
