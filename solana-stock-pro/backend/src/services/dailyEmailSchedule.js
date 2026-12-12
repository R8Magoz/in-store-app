/**
 * When the daily email goes out (pure functions, no database).
 *
 * Settings: `enabled`, and `slots` keyed by ISO weekday "1" (lunes) to "7" (domingo), each a
 * sorted list of "HH:MM" send times in 15-minute steps (Europe/Madrid wall clock), at most 24 a
 * day; an empty list is "Sin email".
 *
 * Rules (migration 035, round 3):
 * - Each send time is a slot. At most one email per slot, with the latest sent count (either turn;
 *   a midday count is named "mediodía").
 * - The first slot of the day always sends. A later slot with no new sent count or correction
 *   since the previous email of that day sends nothing and is logged as "Sin cambios".
 * - At the day's last slot, when no night count (or the only count, on one-count days) was sent
 *   that day by then: the "no se ha enviado el conteo" email instead.
 * - A count sent after the day's last slot is emailed 15 minutes after it was sent.
 * - A correction of an emailed count is sent 15 minutes after the correction.
 * - The cron handles the latest slot that has passed today (or yesterday's last slot, up to 60
 *   minutes after it): earlier slots missed during an outage are not sent late.
 * - "Sin email" days, or the switch off: nothing.
 * A count belongs to the Madrid day it was started on.
 */

const MADRID = 'Europe/Madrid';
export const LATE_DELAY_MINUTES = 15;
export const TIME_STEP_MINUTES = 15;
export const DEFAULT_TIME = '22:00';
export const WEEKDAY_KEYS = ['1', '2', '3', '4', '5', '6', '7'];

export const MAX_SLOTS_PER_DAY = 24;
/** Yesterday's last slot is still sent up to this long after it (a cron call just after midnight). */
export const SLOT_GRACE_MINUTES = 60;

export function defaultSlots() {
  return Object.fromEntries(WEEKDAY_KEYS.map((k) => [k, [DEFAULT_TIME]]));
}

/**
 * Validate `slots` from the API. Returns the normalised object (each day sorted), or null when
 * invalid: every weekday present, each a list of valid times, no repeats, at most 24.
 */
export function normaliseSlots(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const extra = Object.keys(raw).filter((k) => !WEEKDAY_KEYS.includes(k));
  if (extra.length) return null;
  const out = {};
  for (const key of WEEKDAY_KEYS) {
    const list = raw[key];
    if (!Array.isArray(list) || list.length > MAX_SLOTS_PER_DAY) return null;
    if (!list.every(isValidTime)) return null;
    if (new Set(list).size !== list.length) return null;
    out[key] = [...list].sort();
  }
  return out;
}

/** The old one-time-per-day setting as slots ("Sin email" becomes an empty list). */
export function slotsFromTimes(times) {
  return Object.fromEntries(WEEKDAY_KEYS.map((k) => [k, isValidTime(times?.[k]) ? [times[k]] : []]));
}

/** The send instants of a Madrid day, earliest first. */
export function slotsForDay(slots, dayKey) {
  return (slots?.[String(isoWeekdayOfDayKey(dayKey))] || []).map((t) => madridWallTimeToUtc(dayKey, t));
}

/** The day's last send instant, or null on "Sin email" days. */
export function lastSlotForDay(slots, dayKey) {
  const list = slotsForDay(slots, dayKey);
  return list.length ? list[list.length - 1] : null;
}

/**
 * The slot the cron handles at `now`: the latest slot of today that has passed, or yesterday's
 * last slot when no slot has passed today and it is at most 60 minutes old. Null otherwise.
 * @returns {{ slotAt: Date, day: string, isFirst: boolean, isLast: boolean } | null}
 */
export function currentSlot(slots, now) {
  const t = new Date(now).getTime();
  const pick = (dayKey) => {
    const list = slotsForDay(slots, dayKey);
    const passed = list.filter((d) => d.getTime() <= t);
    if (!passed.length) return null;
    const slotAt = passed[passed.length - 1];
    return { slotAt, day: dayKey, isFirst: passed.length === 1, isLast: passed.length === list.length };
  };
  const today = madridDayKey(now);
  const mine = pick(today);
  if (mine) return mine;
  const yesterday = madridDayKey(new Date(t - 24 * 3600000));
  const prev = pick(yesterday);
  if (prev && prev.isLast && t - prev.slotAt.getTime() <= SLOT_GRACE_MINUTES * 60000) return prev;
  return null;
}

/**
 * Whether a slot sends the latest count, or logs "Sin cambios": the first slot of the day always
 * sends; a later one sends only when the latest sent count (or its revision) differs from what the
 * previous email of that day carried.
 * @param {{ isFirst: boolean, latest: { id: string, revision: number } | null,
 *           previous: { sessionId: string, revision: number } | null }} p
 */
export function slotSends({ isFirst, latest, previous }) {
  if (!latest) return false;
  if (isFirst || !previous) return true;
  return latest.id !== previous.sessionId || Number(latest.revision) !== Number(previous.revision);
}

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
 * When a closed count needs an email of its own (the slot emails carry the others).
 * @param {{ enabled: boolean, slots: Record<string, string[]> }} settings
 * @param {{ startedAt: Date|string, submittedAt: Date|string, correction: boolean }} session
 * @returns {{ dueAt: Date|null, reason: 'desactivado'|'correccion'|'sin_email'|'en_hora'|'tarde' }}
 */
export function countEmailDueAt(settings, session) {
  if (!settings?.enabled) return { dueAt: null, reason: 'desactivado' };
  const submittedAt = new Date(session.submittedAt);
  if (session.correction) {
    return { dueAt: addMinutes(submittedAt, LATE_DELAY_MINUTES), reason: 'correccion' };
  }
  const last = lastSlotForDay(settings.slots, madridDayKey(session.startedAt || session.submittedAt));
  if (!last) return { dueAt: null, reason: 'sin_email' };
  // Sent by the day's last slot: a slot email carries it.
  if (submittedAt.getTime() <= last.getTime()) return { dueAt: null, reason: 'en_hora' };
  return { dueAt: addMinutes(submittedAt, LATE_DELAY_MINUTES), reason: 'tarde' };
}

/** Whether a closed count's own email should go out at `now`. */
export function isCountEmailDue(settings, session, now) {
  const { dueAt } = countEmailDueAt(settings, session);
  return dueAt != null && new Date(now).getTime() >= dueAt.getTime();
}

/**
 * At the day's last slot: whether the "no count" email replaces the slot email, i.e. no night
 * count (or the only count) of that day was sent by the slot.
 * @param {{ submittedAt: Date|string, turno?: string|null }[]} closedThatDay counts started that day
 */
export function isNoCountAtSlot(slotAt, closedThatDay) {
  return !(closedThatDay || []).some(
    (s) => s.turno !== 'mediodia' && s.submittedAt && new Date(s.submittedAt).getTime() <= new Date(slotAt).getTime(),
  );
}
