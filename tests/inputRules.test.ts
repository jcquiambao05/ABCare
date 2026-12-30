import assert from 'node:assert/strict';
import { test } from 'node:test';
import { birthError, bloodPressureQuestion, isEmptyConsultation, phoneDigits, phoneError, vitalsError, vitalsQuestion } from '../src/lib/inputRules.js';

test('phone numbers: Philippine mobile, landline and other countries', () => {
  for (const ok of ['', null, '0917 123 4567', '09171234567', '+63 917 123 4567', '639171234567', '(02) 8123-4567', '+63 2 8123 4567', '045 123 4567', '8123 4567', '+1 202 555 0100']) {
    assert.equal(phoneError(ok), null, String(ok));
  }
  for (const wrong of ['0917 123 456', '0917 123 45678', '+63 917 123 456', '12', '0917 123 4567 mother', 'none']) assert.ok(phoneError(wrong), wrong);
  assert.equal(phoneDigits('+63 917 123 4567'), phoneDigits('0917-123-4567'));
});

test('dates of birth', () => {
  assert.equal(birthError('2026-12-30', '2026-12-30'), null);
  assert.equal(birthError('', '2026-12-30'), null);
  for (const wrong of ['2026-12-31', '0202-01-01', '2026-02-30', '1/2/2000']) assert.ok(birthError(wrong, '2026-12-30'), wrong);
});

test('blood pressure questions', () => {
  assert.equal(bloodPressureQuestion({ bp_systolic: 120, bp_diastolic: 80 }), null);
  assert.equal(bloodPressureQuestion({ heart_rate: 70 }), null);
  assert.match(bloodPressureQuestion({ bp_systolic: 120 })!, /diastolic number is missing/);
  assert.match(bloodPressureQuestion({ bp_diastolic: 80 })!, /systolic number is missing/);
  assert.match(bloodPressureQuestion({ bp_systolic: 80, bp_diastolic: 120 })!, /not lower/);
});

test('a consultation needs a text or a reading', () => {
  assert.equal(isEmptyConsultation({ assessment_plan: ' ', vitals: {} }), true);
  assert.equal(isEmptyConsultation({ vitals: { spo2: 98 } }), false);
  assert.equal(isEmptyConsultation({ assessment_plan: 'Rest' }), false);
});

test('vitals limits ask or refuse, and do nothing until a doctor approves them', () => {
  // Made up numbers, not medical limits
  const limits = { heart_rate: { askBelow: 20, askAbove: 30, blockBelow: 10, blockAbove: 40 }, spo2: { askBelow: 20 } };
  assert.equal(vitalsQuestion({ heart_rate: 25 }, limits), null);
  for (const edge of [20, 30]) assert.equal(vitalsQuestion({ heart_rate: edge }, limits), null);
  assert.match(vitalsQuestion({ heart_rate: 31, spo2: 5 }, limits)!, /heart rate \(31\), SpO₂ \(5\)/);
  assert.equal(vitalsQuestion({ spo2: 1000 }, limits), null);
  assert.equal(vitalsError({ heart_rate: 40 }, limits), null);
  assert.match(vitalsError({ heart_rate: 41 }, limits)!, /heart rate \(41\)/);
  assert.match(vitalsError({ heart_rate: 0 }, limits)!, /heart rate \(0\)/);
  assert.equal(vitalsError({ heart_rate: 9999 }), null);
  assert.equal(vitalsQuestion({ heart_rate: 9999 }), null);
  assert.match(vitalsQuestion({ bp_systolic: 120 })!, /diastolic number is missing/);
});
