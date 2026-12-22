import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, clinicToday, longDate, weekday } from '../src/clinic/clinicDate.js';

test('the clinic day starts at midnight in Manila, not at 8 AM', () => {
  assert.equal(clinicToday(new Date('2026-12-23T07:30:00+08:00')), '2026-12-23');
  assert.equal(clinicToday(new Date('2026-12-23T00:00:00+08:00')), '2026-12-23');
  assert.equal(clinicToday(new Date('2026-12-22T23:59:00+08:00')), '2026-12-22');
});

test('days move across months and years', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
});

test('a day has the right weekday and text', () => {
  assert.equal(weekday('2026-12-25'), 5);
  assert.equal(longDate('2026-12-25'), 'Friday, December 25, 2026');
});
