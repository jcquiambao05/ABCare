import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prescriptionHtml } from '../src/lib/printPrescription.js';
import type { Patient, Prescription } from '../src/types/index.js';

const patient = { full_name: 'Test <b>One</b>', age: 40, gender: 'Female', date_of_birth: null, address: 'Test address' } as unknown as Patient;
const medicine = (medication_name: string) => ({ medication_name, dosage: '30 capsules', frequency: 'Once daily', duration: null, instructions: '<script>x</script>', created_at: '2026-12-23T09:00:00' }) as unknown as Prescription;
const empty = { address: '', phone: '', doctorName: '', prcNumber: '', ptrNumber: '', s2Number: '' };

test('the page shows the patient and every medicine, with typed text escaped', () => {
  const html = prescriptionHtml(patient, [medicine('Medicine A'), medicine('Medicine B')], empty);
  for (const part of ['ABC MD MEDICAL', 'Medicine A', 'Medicine B', '30 capsules', 'Dec 23, 2026', '40 / Female', 'Once daily. &']) assert.ok(html.includes(part), part);
  assert.doesNotMatch(html, /<script>|<b>One/);
});

test('missing details print as blank lines, and given ones are filled in', () => {
  assert.match(prescriptionHtml(patient, [medicine('A')], empty), /PRC Lic\. No\.:<\/span><b><\/b>/);
  assert.match(prescriptionHtml(patient, [medicine('A')], { ...empty, prcNumber: 'TEST-1' }), /PRC Lic\. No\.:<\/span><b>TEST-1<\/b>/);
});
