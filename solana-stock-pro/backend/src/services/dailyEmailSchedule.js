/**
 * When the daily email goes out (pure functions, no database).
 *
 * Settings: `enabled`, and `times` keyed by ISO weekday "1" (lunes) to "7" (domingo),
 * each "HH:MM" in 15-minute steps (Europe/Madrid wall clock) or null for "Sin email".
 *
 * Rules:
 * - A count closed before its day's time is sent at that time.
 * - A count closed after the time is sent 15 minutes after it was closed.
 * - A correction of an emailed count is sent 15 minutes after the correction.
 * - No count closed by the time: one short "no count" email at that time.
 * - "Sin email" days, or the switch off: nothing.
 * A count belongs to the Madrid day it was started on.
 */

const MADRID = 'Europe/Madrid';
export const LATE_DELAY_MINUTES = 15;
export const TIME_STEP_MINUTES = 15;
export const DEFAULT_TIME = '22:00';
export const WEEKDAY_KEYS = ['1', '2', '3', '4', '5', '6', '7'];

export function defaultTimes() {
  return Object.fromEntries(WEEKDAY_KEYS.map((k) => [k, DEFAULT_TIME]));
}

/** "HH:MM" on a 15-minute step, 00:00 to 23:45. */
export function isValidTime(value) {
  if (typeof value !== 'string') return false;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!m) return false;
  return Number(m[2]) % TIME_STEP_MINUTES === 0;
}

/**
 * Validate a `times` object from the API. Returns the normalised object, or null when invalid.
 * Every weekday must be present; each value is a valid time or null ("Sin email").
 */
export function normaliseTimes(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const key of WEEKDAY_KEYS) {
    const value = raw[key];
    if (value === null || value === '' || value === undefined) {
      if (value === undefined) return null;
      out[key] = null;
    } else if (isValidTime(value)) {
      out[key] = value;
    } else {
      return null;
    }
  }
  const extra = Object.keys(raw).filter((k) => !WEEKDAY_KEYS.includes(k));
  if (extra.length) return null;
  return out;
}

/** Calendar day YYYY-MM-DD in Europe/Madrid. */
export function madridDayKey(at) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: MADRID,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(at));
}

/** ISO weekday (1 = lunes ... 7 = domingo) of a YYYY-MM-DD day key. */
export function isoWeekdayOfDayKey(dayKey) {
  const [y, m, d] = dayKey.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

/** Minutes Madrid is ahead of UTC at an instant (60 in winter, 120 in summer). */
function madridOffsetMinutes(at) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: MADRID,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(at);
  const get = (type) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return Math.round((asUtc - Math.floor(at.getTime() / 60000) * 60000) / 60000);
}

/** The instant of a Madrid wall-clock time on a day ("2026-03-29", "22:00"). DST-safe. */
export function madridWallTimeToUtc(dayKey, hhmm) {
  const [y, m, d] = dayKey.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const naive = Date.UTC(y, m - 1, d, h, mi);
  let t = naive - madridOffsetMinutes(new Date(naive)) * 60000;
  t = naive - madridOffsetMinutes(new Date(t)) * 60000;
  return new Date(t);
}

/** The scheduled instant for a Madrid day, or null on "Sin email" days. */
export function scheduledAtForDay(times, dayKey) {
  const value = times?.[String(isoWeekdayOfDayKey(dayKey))];
  if (!value) return null;
  return madridWallTimeToUtc(dayKey, value);
}

function addMinutes(at, minutes) {
  return new Date(new Date(at).getTime() + minutes * 60000);
}

/**
 * When a closed count's email is due.
 * @param {{ enabled: boolean, times: Record<string, string|null> }} settings
 * @param {{ startedAt: Date|string, submittedAt: Date|string, correction: boolean }} session
 * @returns {{ dueAt: Date|null, reason: string }}
 */
export function countEmailDueAt(settings, session) {
  if (!settings?.enabled) return { dueAt: null, reason: 'desactivado' };
  const submittedAt = new Date(session.submittedAt);
  const dayKey = madridDayKey(session.startedAt || session.submittedAt);
  const scheduled = scheduledAtForDay(settings.times, dayKey);
  if (session.correction) {
    return { dueAt: addMinutes(submittedAt, LATE_DELAY_MINUTES), reason: 'correccion' };
  }
  if (!scheduled) return { dueAt: null, reason: 'sin_email' };
  if (submittedAt.getTime() <= scheduled.getTime()) {
    return { dueAt: scheduled, reason: 'a_la_hora' };
  }
  return { dueAt: addMinutes(submittedAt, LATE_DELAY_MINUTES), reason: 'tarde' };
}

/** Whether a closed count's email should go out at `now`. */
export function isCountEmailDue(settings, session, now) {
  const { dueAt } = countEmailDueAt(settings, session);
  return dueAt != null && new Date(now).getTime() >= dueAt.getTime();
}

/**
 * Whether the "no count" email for today should go out at `now`.
 * @param {{ enabled: boolean, times: Record<string, string|null> }} settings
 * @param {{ now: Date, closedToday: { submittedAt: Date|string }[], alreadyLogged: boolean }} state
 *   `closedToday`: closed counts started on today's Madrid day.
 */
export function isNoCountEmailDue(settings, { now, closedToday, alreadyLogged }) {
  if (!settings?.enabled || alreadyLogged) return false;
  const scheduled = scheduledAtForDay(settings.times, madridDayKey(now));
  if (!scheduled || new Date(now).getTime() < scheduled.getTime()) return false;
  const closedInTime = (closedToday || []).some(
    (s) => s.submittedAt && new Date(s.submittedAt).getTime() <= scheduled.getTime(),
  );
  return !closedInTime;
}
