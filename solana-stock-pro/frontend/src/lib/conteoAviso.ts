/**
 * Conteo: the one line at the top while a count is not sent.
 * "El conteo de hoy está pendiente. 3 de 12 guardados." With two counts a day it names the turn
 * ("El conteo de mediodía está pendiente."), and an open count from an earlier day names its day.
 * The "X de Y guardados" part counts the compulsory products and is left out when there are none.
 */
import type { Turno } from '../api/client';
import { TURNO_NAME } from './turnos';

export function avisoPendiente({
  turno,
  oldDay,
  saved,
  total,
}: {
  turno?: Turno | null;
  /** "jueves 10" when the open count is from an earlier day. */
  oldDay?: string | null;
  saved?: number;
  total?: number;
}): string {
  const which = oldDay ? `del ${oldDay}` : turno ? `de ${TURNO_NAME[turno]}` : 'de hoy';
  const first = `El conteo ${which} está pendiente.`;
  if (total == null || total <= 0) return first;
  return `${first} ${saved ?? 0} de ${total} ${total === 1 ? 'guardado' : 'guardados'}.`;
}
