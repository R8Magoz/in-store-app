/**
 * The date and time in the app header, in Madrid time (pure, unit-tested):
 * long "Viernes 11 dic, 22:48" and short "Vie 11 dic" (phones, where the time does not fit).
 */
const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const DAYS_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const WEEKDAY_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function madridParts(at: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid',
    weekday: 'short',
    day: 'numeric',
    month: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return {
    weekday: WEEKDAY_EN.indexOf(get('weekday')),
    day: Number(get('day')),
    month: Number(get('month')) - 1,
    time: `${get('hour')}:${get('minute')}`,
  };
}

export function headerDate(at: Date = new Date()): { long: string; short: string } {
  const p = madridParts(at);
  return {
    long: `${DAYS[p.weekday]} ${p.day} ${MONTHS[p.month]}, ${p.time}`,
    short: `${DAYS_SHORT[p.weekday]} ${p.day} ${MONTHS[p.month]}`,
  };
}

/** Milliseconds until the next whole minute, so the header turns over on the minute. */
export function msToNextMinute(at: Date = new Date()): number {
  return 60_000 - (at.getTime() % 60_000);
}
