export const IDLE_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes
export const WARNING_LEAD_MS = 60 * 1000; // 1 minute warning countdown
export const IDLE_STORAGE_KEY = 'erp360_last_activity_ts';

export type InactivityPhase = 'active' | 'warning' | 'expired';

export interface InactivityState {
  phase: InactivityPhase;
  elapsedMs: number;
  remainingMs: number;
  remainingSeconds: number;
  progressRatio: number; // 1 -> 0 over warning window
}

export function computeInactivityState(
  lastActivityMs: number,
  nowMs: number,
  timeoutMs = IDLE_TIMEOUT_MS,
  warningLeadMs = WARNING_LEAD_MS
): InactivityState {
  const safeTimeout = Math.max(1000, timeoutMs);
  const safeLead = Math.min(safeTimeout, Math.max(1000, warningLeadMs));
  const elapsedMs = Math.max(0, nowMs - lastActivityMs);
  const remainingMs = Math.max(0, safeTimeout - elapsedMs);
  const remainingSeconds = Math.max(0, Math.ceil(remainingMs / 1000));

  if (remainingMs <= 0) {
    return {
      phase: 'expired',
      elapsedMs,
      remainingMs: 0,
      remainingSeconds: 0,
      progressRatio: 0,
    };
  }

  if (remainingMs <= safeLead) {
    return {
      phase: 'warning',
      elapsedMs,
      remainingMs,
      remainingSeconds,
      progressRatio: Math.min(1, Math.max(0, remainingMs / safeLead)),
    };
  }

  return {
    phase: 'active',
    elapsedMs,
    remainingMs,
    remainingSeconds,
    progressRatio: 1,
  };
}

export function formatCountdownClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
