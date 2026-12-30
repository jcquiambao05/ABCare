/** Builds the pages, then starts the real server with an empty temporary database and test accounts. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test as base, type Page } from '@playwright/test';
import bcrypt from 'bcrypt';
import { startTestDb } from '../testDb.js';
import { startTestServer } from '../testServer.js';

export const PASSWORD = 'Test-password-1';
const EMAILS = { staff: 'staff@abcclinic.com', doctor: 'doctor@abcclinic.com', superadmin: 'adminabcare' };
type Role = keyof typeof EMAILS;

interface App { url: string; db: Awaited<ReturnType<typeof startTestDb>>['pool'] }

export const test = base.extend<{ signIn: (role: Role) => Promise<Page>; noPageErrors: void }, { app: App }>({
  app: [async ({}, use) => {
    const folder = mkdtempSync(path.join(tmpdir(), 'abccare-browser-'));
    execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', path.join(folder, 'dist'), '--logLevel', 'error'], { stdio: 'inherit' });
    const db = await startTestDb();
    try {
      await db.pool.query('UPDATE admin_users SET password_hash = $1, password_must_change = FALSE, mfa_skipped = TRUE', [await bcrypt.hash(PASSWORD, 4)]);
      const server = await startTestServer(folder, db.url);
      try { await use({ url: server.base, db: db.pool }); } finally { await server.stop(); }
    } finally { await db.stop(); rmSync(folder, { recursive: true, force: true }); }
  }, { scope: 'worker', timeout: 120_000 }],

  baseURL: async ({ app }, use) => use(app.url),

  /** Signs in on the sign in page. Each role gets its own browser, as in the clinic. */
  signIn: async ({ browser, app }, use) => {
    const errors: string[] = [];
    const contexts: { close: () => Promise<void> }[] = [];
    await use(async role => {
      const context = await browser.newContext({ baseURL: app.url, viewport: { width: 1440, height: 900 }, locale: 'en-PH', timezoneId: 'Asia/Manila' });
      contexts.push(context);
      const page = await context.newPage();
      page.on('pageerror', err => errors.push(err.message));
      await page.goto('/');
      await page.getByLabel('Work email').fill(EMAILS[role]);
      await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
      return page;
    });
    for (const context of contexts) await context.close();
    expect(errors, 'errors in the page').toEqual([]);
  },
});

export { expect };

export const open = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name }).click();

/** Opens the record of a patient from the patient list */
export async function openRecord(page: Page, name: string) {
  await open(page, 'Patients');
  await page.getByTitle(name).click();
  const record = page.getByRole('region', { name: `Record of ${name}` });
  await expect(record).toBeVisible();
  return record;
}

export const addPatient = async (app: App, id: string, name: string) => {
  await app.db.query('INSERT INTO patients (id, full_name, age) VALUES ($1, $2, 40)', [id, name]);
  await app.db.query('INSERT INTO patient_medical_history (patient_id) VALUES ($1)', [id]);
};
