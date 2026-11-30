import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IDLE_TIMEOUT_MS,
  WARNING_LEAD_MS,
  computeInactivityState,
  formatCountdownClock,
} from './inactivity';

test('stays active before 9 minutes of inactivity', () => {
  const t0 = 1_700_000_000_000;
  const atZero = computeInactivityState(t0, t0);
  assert.equal(atZero.phase, 'active');
  assert.equal(atZero.remainingSeconds, 600);
  assert.equal(atZero.progressRatio, 1);

  const atEightMin = computeInactivityState(t0, t0 + 8 * 60 * 1000);
  assert.equal(atEightMin.phase, 'active');
  assert.equal(atEightMin.remainingSeconds, 120);
  assert.equal(atEightMin.progressRatio, 1);

  const justBeforeWarning = computeInactivityState(t0, t0 + IDLE_TIMEOUT_MS - WARNING_LEAD_MS - 100);
  assert.equal(justBeforeWarning.phase, 'active');
});

test('enters 60-second warning phase exactly at 9 minutes elapsed', () => {
  const t0 = 1_700_000_000_000;
  const atNineMin = computeInactivityState(t0, t0 + 9 * 60 * 1000);
  assert.equal(atNineMin.phase, 'warning');
  assert.equal(atNineMin.remainingSeconds, 60);
  assert.equal(atNineMin.progressRatio, 1);

  const atHalfWarning = computeInactivityState(t0, t0 + 9 * 60 * 1000 + 30_000);
  assert.equal(atHalfWarning.phase, 'warning');
  assert.equal(atHalfWarning.remainingSeconds, 30);
  assert.equal(atHalfWarning.progressRatio, 0.5);

  const atOneSecLeft = computeInactivityState(t0, t0 + IDLE_TIMEOUT_MS - 1000);
  assert.equal(atOneSecLeft.phase, 'warning');
  assert.equal(atOneSecLeft.remainingSeconds, 1);
});

test('expires at 10 minutes elapsed', () => {
  const t0 = 1_700_000_000_000;
  const atTenMin = computeInactivityState(t0, t0 + IDLE_TIMEOUT_MS);
  assert.equal(atTenMin.phase, 'expired');
  assert.equal(atTenMin.remainingSeconds, 0);
  assert.equal(atTenMin.progressRatio, 0);

  const pastTenMin = computeInactivityState(t0, t0 + IDLE_TIMEOUT_MS + 15_000);
  assert.equal(pastTenMin.phase, 'expired');
  assert.equal(pastTenMin.remainingSeconds, 0);
});

test('formats countdown clock cleanly', () => {
  assert.equal(formatCountdownClock(60), '01:00');
  assert.equal(formatCountdownClock(59), '00:59');
  assert.equal(formatCountdownClock(7), '00:07');
  assert.equal(formatCountdownClock(0), '00:00');
});
