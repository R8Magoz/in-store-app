/**
 * Operative date label in Europe/Madrid, lowercase Spanish style
 * (e.g. "domingo, 6 de diciembre de 2026").
 */
export function fechaOperativa(iso: string, at = new Date(iso)) {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(at);
}

/** Weekday name in Europe/Madrid, lowercase (e.g. "sábado"). */
export function diaSemana(iso: string, at = new Date(iso)) {
  return new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long' }).format(at);
}

/** Day without year or comma, Europe/Madrid (e.g. "sábado 5 de diciembre"). */
export function fechaCorta(iso: string, at = new Date(iso)) {
  const parts = new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    day: 'numeric',
    month: 'long',
  }).formatToParts(at);
  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  const month = parts.find((p) => p.type === 'month')?.value ?? '';
  return `${diaSemana(iso, at)} ${day} de ${month}`;
}

/** "lunes 7" in Europe/Madrid (weekday and day of month). */
export function diaYNumero(iso: string, at = new Date(iso)) {
  const day = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric' }).format(at);
  return `${diaSemana(iso, at)} ${day}`;
}

/** True when `iso` falls on an earlier Europe/Madrid calendar day than `now`. */
export function isPreviousMadridDay(iso?: string | null, now = new Date()) {
  if (!iso) return false;
  return madridDayKey(iso) < madridDayKey(null, now);
}

/** Clock time in Europe/Madrid, 24h (e.g. "23:24"). */
export function horaOperativa(iso: string, at = new Date(iso)) {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(at);
}

/** Date + time for Historial list cards. */
export function fechaOperativaConHora(iso: string, at = new Date(iso)) {
  return `${fechaOperativa(iso, at)}, ${horaOperativa(iso, at)}`;
}

/** Calendar day key YYYY-MM-DD in Europe/Madrid. */
export function madridDayKey(iso?: string | null, now = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(iso ? new Date(iso) : now);
}

/** Default export window: last 30 Madrid calendar days inclusive of today. */
export function defaultExportRange(now = new Date()) {
  const todayKey = madridDayKey(null, now);
  const [y, m, d] = todayKey.split('-').map(Number);
  const hasta = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const start = new Date(Date.UTC(y, m - 1, d));
  start.setUTCDate(start.getUTCDate() - 29);
  const desde = start.toISOString().slice(0, 10);
  return { desde, hasta };
}

/** Short readable day from YYYY-MM-DD (e.g. "7 nov 2026"). */
export function formatExportDay(ymd: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if (!m) return ymd;
  const at = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0));
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
    .format(at)
    .replace(/\./g, '')
    .toLowerCase();
}

/** "del 7 nov 2026 al 6 dic 2026" for the Exportar summary line. */
export function formatExportRangeSummary(desde: string, hasta: string) {
  if (!desde || !hasta) return '';
  return `del ${formatExportDay(desde)} al ${formatExportDay(hasta)}`;
}

/** Weekday and day of the month, Europe/Madrid (e.g. "viernes 11"). */
export function diaYNumero(iso: string, at = new Date(iso)) {
  const day = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric' }).format(at);
  return `${diaSemana(iso, at)} ${day}`;
}
