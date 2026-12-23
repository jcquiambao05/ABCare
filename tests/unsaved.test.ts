import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shownTheme } from '../src/hooks/usePreferences.js';
import { addUnsaved, askUnsaved, clearUnsaved, hasUnsaved, onAskUnsaved } from '../src/lib/unsaved.js';

test('the question appears only for forms with typed text', () => {
  const asked: (() => void)[] = [];
  onAskUnsaved(action => { asked.push(action); });
  let closed = 0;
  const close = () => { closed++; };

  askUnsaved(close);
  assert.deepEqual([closed, asked.length], [1, 0]);

  addUnsaved('history');
  const removeConsultation = addUnsaved('consultation');
  askUnsaved(close, 'prescription'); // another form
  assert.deepEqual([closed, asked.length], [2, 0]);

  askUnsaved(close, 'consultation');
  assert.deepEqual([closed, asked.length], [2, 1]);
  asked[0](); // the user agreed: only this form is discarded
  assert.equal(closed, 3);
  assert.deepEqual([hasUnsaved('consultation'), hasUnsaved('history')], [false, true]);
  removeConsultation();

  clearUnsaved();
  assert.equal(hasUnsaved(), false);
});

test('accounts with High contrast get Dark', () => {
  assert.deepEqual(['light', 'dark', 'high-contrast', 'system'].map(shownTheme), ['light', 'dark', 'dark', 'light']);
});
