/**
 * Ajustes, Exportar a Excel: the period presets and the "El archivo tendrá" lines.
 * Days are Europe/Madrid calendar days "YYYY-MM-DD".
 */
import type { ExportPreview } from '../api/client';
import { madridDayKey } from './fechaOperativa';

export type PeriodoKind = 'dia' | 'semana' | 'mes' | 'fechas';

export const PERIODOS: { kind: PeriodoKind; label: string }[] = [
  { kind: 'dia', label: 'Un día' },
  { kind: 'semana', label: 'Una semana' },
  { kind: 'mes', label: 'Un mes' },
  { kind: 'fechas', label: 'Elegir fechas' },
];

function shift(dayKey: string, days: number) {
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days, 12)).toISOString().slice(0, 10);
}

/**
 * Un día: today. Una semana: the last complete week, lunes to domingo.
 * Un mes: the last complete calendar month.
 */
export function presetRange(kind: Exclude<PeriodoKind, 'fechas'>, now = new Date()) {
  const today = madridDayKey(null, now);
  if (kind === 'dia') return { desde: today, hasta: today };
  if (kind === 'semana') {
    const [y, m, d] = today.split('-').map(Number);
    const isoDow = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay() || 7;
    const lastSunday = shift(today, -isoDow);
    return { desde: shift(lastSunday, -6), hasta: lastSunday };
  }
  const [y, m] = today.split('-').map(Number);
  const firstOfThisMonth = `${y}-${String(m).padStart(2, '0')}-01`;
  const hasta = shift(firstOfThisMonth, -1);
  return { desde: `${hasta.slice(0, 7)}-01`, hasta };
}

/** 2088 as "2.088" (Spanish grouping, also for four digits). */
export function fmtCount(n: number) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function plural(n: number, one: string, many: string) {
  return `${fmtCount(n)} ${n === 1 ? one : many}`;
}

/** Bold sheet name and the rest of the line, for "El archivo tendrá". */
export function fileLines(p: ExportPreview): { sheet: string; text: string; strong?: string; after?: string }[] {
  const unit = p.mode === 'day' ? 'día' : p.mode === 'week' ? 'semana' : 'mes';
  return [
    {
      sheet: 'Resumen',
      text: `periodo, número de conteos y las incidencias del periodo (${plural(p.incidencias, 'incidencia', 'incidencias')}).`,
    },
    {
      sheet: 'Conteos',
      text: `una fila por producto y conteo, ${plural(p.counts, 'conteo', 'conteos')} y ${plural(p.rows, 'fila', 'filas')}.`,
    },
    { sheet: 'Por producto', text: 'un producto por fila y una columna por ', strong: unit, after: '.' },
    { sheet: 'Incidencias', text: 'en rotura, casi en el mínimo, por encima del máximo y valor inusual.' },
  ];
}

/** Download a blob under the server's file name. */
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
