import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IDLE_MS, WARNING_MS, idleState } from '../src/lib/idle.js';

const START = 1_800_000_000_000;

test('the warning opens 1 minute before the 15 minute limit', () => {
  assert.equal(IDLE_MS, 15 * 60_000);
  assert.equal(WARNING_MS, 60_000);
  assert.deepEqual(idleState(START, START), { status: 'active', secondsLeft: 900 });
  assert.equal(idleState(START, START + 14 * 60_000 - 1).status, 'active');
  assert.deepEqual(idleState(START, START + 14 * 60_000), { status: 'warning', secondsLeft: 60 });
});

test('the session ends at the limit, and after a PC wakes from sleep', () => {
  assert.deepEqual(idleState(START, START + IDLE_MS - 1), { status: 'warning', secondsLeft: 1 });
  assert.deepEqual(idleState(START, START + IDLE_MS), { status: 'expired', secondsLeft: 0 });
  assert.equal(idleState(START, START + 5 * 3600_000).status, 'expired');
});

test('a session without a recorded activity time is active', () => {
  assert.equal(idleState(null, START).status, 'active');
});
