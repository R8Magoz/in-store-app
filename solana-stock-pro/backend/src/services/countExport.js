/** Date-range checks for the Excel export (services/excelExport.js builds the file). */

/**
 * Parse YYYY-MM-DD as Europe/Madrid day bounds in UTC timestamps for SQL.
 * @param {string} ymd
 * @param {'start'|'end'} edge
 */
export function madridDayBound(ymd, edge) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  // Approximate Madrid offset: use Intl to get offset for that local noon.
  const probe = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0));
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Madrid',
    timeZoneName: 'shortOffset',
  }).formatToParts(probe);
  const off = parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT+1';
  const om = /GMT([+-])(\d+)(?::?(\d+))?/.exec(off);
  let offsetMin = 60;
  if (om) {
    const sign = om[1] === '-' ? -1 : 1;
    offsetMin = sign * (Number(om[2]) * 60 + Number(om[3] || 0));
  }
  if (edge === 'start') {
    // local 00:00 → UTC
    return new Date(Date.UTC(y, mo - 1, d, 0, 0, 0) - offsetMin * 60_000);
  }
  // local end of day 23:59:59.999
  return new Date(Date.UTC(y, mo - 1, d, 23, 59, 59, 999) - offsetMin * 60_000);
}

/**
 * @param {{ desde: string, hasta: string }} range
 */
export function assertExportRange({ desde, hasta }) {
  const start = madridDayBound(desde, 'start');
  const end = madridDayBound(hasta, 'end');
  if (!start || !end) {
    return { ok: false, status: 400, error: 'Las fechas deben ser AAAA-MM-DD' };
  }
  if (start.getTime() > end.getTime()) {
    return { ok: false, status: 400, error: 'Desde debe ser anterior o igual a Hasta' };
  }
  return { ok: true, start, end };
}
