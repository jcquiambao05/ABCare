/** The daily work of each role, in the real pages. */
import { addDays, weekday } from '../../src/clinic/clinicDate.js';
import { formatDate } from '../../src/lib/format.js';
import { addPatient, expect, open, openRecord, PASSWORD, test } from './app.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('a wrong password is refused, and a temporary one must be changed', async ({ page, app }) => {
  await app.db.query(`UPDATE admin_users SET password_must_change = TRUE WHERE id = 'staff-001'`);
  await page.goto('/');
  await page.getByLabel('Work email').fill('staff@abcclinic.com');
  await page.getByLabel('Password', { exact: true }).fill('wrong');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Invalid email or password')).toBeVisible();

  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Change your password' })).toBeVisible();
  await page.getByLabel('Current password').fill(PASSWORD);
  await page.getByLabel('New password', { exact: true }).fill('Another-password-2');
  await page.getByLabel('Confirm new password').fill('Another-password-2');
  await page.getByRole('button', { name: 'Set new password' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to your clinic' })).toBeVisible();
  // The other tests use the first password
  await app.db.query(`UPDATE admin_users SET password_hash = (SELECT password_hash FROM admin_users WHERE id = 'doctor-001') WHERE id = 'staff-001'`);
});

test('staff add a patient with consent, and a wrong phone number is refused', async ({ signIn, app }) => {
  const page = await signIn('staff');
  await open(page, 'Patients');
  await page.getByRole('button', { name: /(New|Add) patient/ }).first().click();
  const form = page.getByRole('dialog', { name: 'New patient' });
  await form.getByLabel('Patient name').fill('Santos, Ana');
  await form.getByLabel('Date of birth').fill('1990-05-10');
  await expect(form.getByLabel('Age')).not.toHaveValue('');
  await form.getByLabel('Contact number').fill('123');
  await form.getByRole('button', { name: 'Add patient' }).click();
  await expect(form.getByText('Check the contact number')).toBeVisible();
  await form.getByLabel('Contact number').fill('0917 123 4567');

  await form.getByRole('tab', { name: 'Consent' }).click();
  const box = (await form.getByRole('img', { name: /Signature box/ }).boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + 90, { steps: 5 });
  await page.mouse.up();
  await form.getByRole('button', { name: 'Confirm signature' }).click();
  await form.getByRole('button', { name: 'Add patient' }).click();
  await expect(form).toBeHidden();

  const { rows: [saved] } = await app.db.query(`SELECT contact_number, privacy_consent_signature_path FROM patients WHERE full_name = 'Santos, Ana'`);
  expect(saved.contact_number).toBe('0917 123 4567');
  expect(saved.privacy_consent_signature_path).toMatch(/^uploads\/signatures\//);
});

test('staff save a consultation, and the blood pressure question asks first', async ({ signIn, app }) => {
  await addPatient(app, 'consult', 'Reyes, Ben');
  const page = await signIn('staff');
  const record = await openRecord(page, 'Reyes, Ben');
  await record.getByRole('button', { name: 'Start consultation' }).click();
  await record.getByRole('button', { name: 'Save consultation' }).click();
  await expect(record.getByText('Write the findings, the assessment and plan')).toBeVisible();

  await record.getByRole('spinbutton', { name: 'Systolic' }).fill('80');
  await record.getByRole('spinbutton', { name: 'Diastolic' }).fill('120');
  await record.getByLabel('Assessment and plan').fill('Rest for two days');
  await record.getByRole('button', { name: 'Save consultation' }).click();
  const question = page.getByRole('alertdialog', { name: 'Check the vitals' });
  await expect(question).toContainText('is not lower than the systolic number');
  await question.getByRole('button', { name: 'Go back' }).click();
  await record.getByRole('spinbutton', { name: 'Systolic' }).fill('120');
  await record.getByRole('spinbutton', { name: 'Diastolic' }).fill('80');
  await record.getByRole('button', { name: 'Save consultation' }).click();
  await expect(record.getByText('Rest for two days').first()).toBeVisible();
  await expect.poll(async () => (await app.db.query(`SELECT vitals FROM consultation_records WHERE patient_id = 'consult'`)).rows).toEqual([{ vitals: { bp_systolic: 120, bp_diastolic: 80 } }]);
});

test('from the queue to a printed prescription, with an allergy warning', async ({ signIn, app }) => {
  await addPatient(app, 'queue', 'Cruz, Carla');
  await app.db.query(`UPDATE patient_medical_history SET past_medical = '{"allergies": {"checked": true, "notes": "Penicillin"}}' WHERE patient_id = 'queue'`);

  const staff = await signIn('staff');
  await open(staff, 'Queue');
  await staff.getByRole('button', { name: 'Add Cruz, Carla to the queue' }).click();
  await expect(staff.getByRole('button', { name: 'Cruz, Carla is in the queue' })).toBeVisible();

  const doctor = await signIn('doctor');
  await open(doctor, 'Queue');
  await doctor.getByRole('button', { name: 'Call next patient' }).click();
  const record = doctor.getByRole('region', { name: 'Record of Cruz, Carla' });
  await expect(record.getByText('Allergy: Penicillin')).toBeVisible();
  await record.getByRole('tab', { name: 'Prescriptions' }).click();
  await record.getByRole('button', { name: 'New prescription' }).click();
  await record.getByLabel('Medicine name').fill('Amoxicillin 500mg');
  await record.getByLabel('Quantity').fill('21 capsules');
  await record.getByLabel('Remarks').fill('After meals');
  await record.getByRole('button', { name: 'Save prescription' }).click();
  await expect(doctor.getByText('This patient may be allergic')).toBeVisible();
  await doctor.getByRole('button', { name: 'Go back' }).click();
  await record.getByLabel('Medicine name').fill('Paracetamol 500mg');
  await record.getByRole('button', { name: 'Save prescription' }).click();
  await expect(record.getByText('Paracetamol 500mg')).toBeVisible();

  const [printed] = await Promise.all([
    doctor.context().waitForEvent('page', { timeout: 5000 }).catch(() => null),
    record.getByRole('button', { name: 'Print prescription' }).click(),
  ]);
  if (printed) await expect(printed.getByText('Paracetamol 500mg')).toBeAttached();
  else await expect(doctor.frameLocator('iframe').getByText('Paracetamol 500mg')).toBeAttached();

  await record.getByRole('button', { name: 'Close record' }).click();
  await doctor.getByRole('button', { name: 'Done', exact: true }).click();
  await doctor.getByRole('button', { name: 'Mark as done' }).click();
  await expect(doctor.getByText('Book a follow-up?')).toBeVisible();
  await doctor.getByRole('button', { name: 'Not now' }).click();
  expect((await app.db.query(`SELECT status FROM queue WHERE patient_id = 'queue'`)).rows).toEqual([{ status: 'done' }]);
  expect((await app.db.query(`SELECT medication_name FROM prescriptions WHERE patient_id = 'queue'`)).rows).toEqual([{ medication_name: 'Paracetamol 500mg' }]);
});

test('staff book an appointment, and the same time cannot be booked again', async ({ signIn, app }) => {
  await addPatient(app, 'book1', 'Lim, Dan');
  await addPatient(app, 'book2', 'Tan, Eva');
  const today = (await app.db.query('SELECT CURRENT_DATE::text AS day')).rows[0].day as string;
  const day = [1, 2].map(n => addDays(today, n)).find(d => weekday(d) !== 0)!; // closed on Sundays
  await app.db.query(`INSERT INTO doctor_schedules (doctor_id, day_of_week, start_time, end_time) SELECT 'doctor-001', d, '09:00', '10:00' FROM generate_series(1, 6) d`);

  const page = await signIn('staff');
  const book = async (name: string) => {
    const record = await openRecord(page, name);
    await record.getByRole('button', { name: 'Book' }).click();
    const form = page.getByRole('dialog', { name: 'Book appointment' });
    await form.getByLabel('Date').click();
    if (day.slice(0, 7) !== today.slice(0, 7)) await form.getByRole('button', { name: 'Next month' }).click();
    await form.getByRole('button', { name: formatDate(day), exact: true }).last().click();
    return form;
  };
  const first = await book('Lim, Dan');
  await first.getByRole('button', { name: '9:00 AM' }).click();
  await first.getByRole('button', { name: 'Book appointment' }).click();
  await expect(first).toBeHidden();
  const second = await book('Tan, Eva');
  await expect(second.getByRole('button', { name: '9:00 AM' })).toBeDisabled();
  await expect(second.getByRole('button', { name: '9:30 AM' })).toBeEnabled();
  expect((await app.db.query(`SELECT patient_id, TO_CHAR(appointment_time, 'HH24:MI') AS time FROM appointments`)).rows).toEqual([{ patient_id: 'book1', time: '09:00' }]);
});

test('staff upload a chart file, and a file with false content is refused', async ({ signIn, app }) => {
  await addPatient(app, 'files', 'Uy, Fe');
  const page = await signIn('staff');
  const record = await openRecord(page, 'Uy, Fe');
  await record.getByRole('tab', { name: 'Files' }).click();
  const input = record.locator('input[type=file]');
  await input.setInputFiles({ name: 'chart.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
  await expect(record.getByText('This file is damaged')).toBeVisible();
  await input.setInputFiles({ name: 'chart.png', mimeType: 'image/png', buffer: PNG });
  await expect(record.getByRole('button', { name: /View Chart image/ })).toBeVisible();
});

test('the doctor verifies a patient and writes notes that staff do not see', async ({ signIn, app }) => {
  await addPatient(app, 'verify', 'Go, Gina');
  await app.db.query(`INSERT INTO consultation_records (patient_id, assessment_plan, doctor_notes) VALUES ('verify', 'Follow up', 'Private note')`);
  const doctor = await signIn('doctor');
  const record = await openRecord(doctor, 'Go, Gina');
  await record.getByRole('button', { name: 'Verify patient' }).click();
  await expect(record.getByText(/^Verified/)).toBeVisible();
  await record.getByRole('tab', { name: /Consults/ }).click();
  await expect(record.getByText('Private note').or(record.locator('textarea'))).toBeVisible();
  await record.getByRole('button', { name: 'Mark reviewed' }).click();
  await expect(record.getByRole('button', { name: 'Mark reviewed' })).toBeHidden();

  const staff = await signIn('staff');
  const same = await openRecord(staff, 'Go, Gina');
  await same.getByRole('tab', { name: /Consults/ }).click();
  await expect(same.getByRole('tabpanel').getByText('Follow up')).toBeVisible();
  await expect(same.getByText('Private note')).toHaveCount(0);
});

test('staff archive a patient, and the superadmin restores the record', async ({ signIn, app }) => {
  await addPatient(app, 'archive', 'Yap, Hans');
  const staff = await signIn('staff');
  const record = await openRecord(staff, 'Yap, Hans');
  await record.getByRole('button', { name: 'More patient actions' }).click();
  await staff.getByRole('menuitem', { name: 'Archive' }).click();
  await staff.getByRole('button', { name: 'Archive patient' }).click();
  await expect(record).toBeHidden();

  const admin = await signIn('superadmin');
  await admin.getByRole('button', { name: 'Admin panel' }).first().click();
  const panel = admin.getByRole('dialog', { name: 'Admin panel' });
  await panel.getByRole('tab', { name: 'Archived patients' }).click();
  await panel.getByRole('button', { name: 'Restore' }).click();
  await expect.poll(async () => (await app.db.query(`SELECT archived FROM patients WHERE id = 'archive'`)).rows[0].archived).toBe(false);
});

test('a new account waits until the superadmin approves it, and a disabled one is signed out', async ({ signIn, app }) => {
  await app.db.query(`INSERT INTO admin_users (id, email, name, password_hash, role, approved) VALUES ('new', 'new@test.local', 'New Person', '!', 'staff', FALSE)`);
  const staff = await signIn('staff');
  const admin = await signIn('superadmin');
  await admin.getByRole('button', { name: /Admin panel/ }).first().click();
  await admin.getByRole('button', { name: 'Approve' }).click();
  await expect(admin.getByRole('button', { name: 'Approve' })).toBeHidden();
  expect((await app.db.query(`SELECT approved FROM admin_users WHERE id = 'new'`)).rows[0].approved).toBe(true);

  await admin.getByRole('button', { name: 'Actions for Clinic Staff' }).click();
  await admin.getByRole('menuitem', { name: 'Disable account' }).click();
  await admin.getByRole('button', { name: 'Disable account' }).click();
  await expect(admin.getByText('Disabled', { exact: true })).toBeVisible();
  await staff.reload();
  await expect(staff.getByRole('heading', { name: 'Sign in to your clinic' })).toBeVisible();
  await app.db.query(`DELETE FROM admin_users WHERE id = 'new'`);
  await app.db.query(`UPDATE admin_users SET disabled = FALSE WHERE id = 'staff-001'`);
});

test('the theme chosen in Settings stays after a reload', async ({ signIn }) => {
  const page = await signIn('doctor');
  await page.getByRole('button', { name: 'Settings' }).first().click();
  await Promise.all([
    page.waitForResponse('**/api/auth/preferences'),
    page.getByText('Dark', { exact: true }).click(),
  ]);
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await expect.poll(background).not.toBe('rgb(248, 250, 252)');
  const dark = await background();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect.poll(background).toBe(dark);
});
