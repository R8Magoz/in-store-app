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
