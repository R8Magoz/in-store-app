/**
 * Compulsory days per product. ISO weekdays, Europe/Madrid: 1 = lunes ... 7 = domingo.
 * On its compulsory days a product must be saved before "Revisar y enviar"; on other days
 * it is optional. Mirrors backend/src/services/compulsoryDays.js.
 */
export const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7];

export const DAYS: { iso: number; short: string; name: string }[] = [
  { iso: 1, short: 'L', name: 'lunes' },
  { iso: 2, short: 'M', name: 'martes' },
  { iso: 3, short: 'X', name: 'miércoles' },
  { iso: 4, short: 'J', name: 'jueves' },
  { iso: 5, short: 'V', name: 'viernes' },
  { iso: 6, short: 'S', name: 'sábado' },
  { iso: 7, short: 'D', name: 'domingo' },
];

export function normalizeDays(days?: number[] | null): number[] {
  return [...new Set((days || []).map(Number))].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b);
}

function joinEs(items: string[]) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

/** "Obligatorio a diario" / "Obligatorio lunes y jueves" / "Siempre opcional". */
export function compulsoryDaysText(days?: number[] | null) {
  const set = normalizeDays(days);
  if (set.length === 0) return 'Siempre opcional';
  if (set.length === 7) return 'Obligatorio a diario';
  return `Obligatorio ${joinEs(set.map((d) => DAYS[d - 1].name))}`;
}
