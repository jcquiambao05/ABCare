import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, addMonths, clinicTime, clinicToday, longDate, weekday } from '../src/clinic/clinicDate.js';

test('the clinic day starts at midnight in Manila, not at 8 AM', () => {
  assert.equal(clinicToday(new Date('2026-12-23T07:30:00+08:00')), '2026-12-23');
  assert.equal(clinicToday(new Date('2026-12-23T00:00:00+08:00')), '2026-12-23');
  assert.equal(clinicToday(new Date('2026-12-22T23:59:00+08:00')), '2026-12-22');
});

test('the clinic time is Manila time on a 24-hour clock', () => {
  assert.equal(clinicTime(new Date('2026-12-23T00:05:00+08:00')), '00:05');
  assert.equal(clinicTime(new Date('2026-12-23T16:30:00+08:00')), '16:30');
});

test('days move across months and years', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
});

test('months keep the day, or use the last day of a shorter month', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2027-01-31', 2), '2027-03-31');
  assert.equal(addMonths('2026-12-15', 1), '2027-01-15');
  assert.equal(addMonths('2028-02-29', 12), '2029-02-28');
});

test('a day has the right weekday and text', () => {
  assert.equal(weekday('2026-12-25'), 5);
  assert.equal(longDate('2026-12-25'), 'Friday, December 25, 2026');
});
