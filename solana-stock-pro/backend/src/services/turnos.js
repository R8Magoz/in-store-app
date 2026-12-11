/**
 * Two counts a day (Admin, Conteos): settings and the pure turn rules. A day is a two-count
 * day when the switch is on and its Madrid ISO weekday is selected; each count then has a
 * turn, 'mediodia' or 'noche' (NULL on one-count days), fixed when it starts.
 */
import { pool } from '../db.js';

export const TURNOS = ['mediodia', 'noche'];
export const TURNO_LABEL = { mediodia: 'Mediodía', noche: 'Noche' };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function defaultConteosSettings() {
  return { enabled: false, mediodiaDesde: '15:00', nocheDesde: '20:00', dias: [], obligatoriosMediodia: false };
}

export async function loadConteosSettings(client = pool) {
  const { rows } = await client.query(
    `SELECT dos_conteos_enabled, conteo_mediodia_desde, conteo_noche_desde, dos_conteos_dias, obligatorios_mediodia
     FROM app_settings WHERE id = 1`,
  );
  const r = rows[0];
  if (!r) return defaultConteosSettings();
  return {
    enabled: r.dos_conteos_enabled === true,
    mediodiaDesde: HHMM.test(r.conteo_mediodia_desde) ? r.conteo_mediodia_desde : '15:00',
    nocheDesde: HHMM.test(r.conteo_noche_desde) ? r.conteo_noche_desde : '20:00',
    dias: (r.dos_conteos_dias || []).map(Number).filter((d) => d >= 1 && d <= 7).sort(),
    obligatoriosMediodia: r.obligatorios_mediodia === true,
  };
}

/** Validates a PUT body; returns { settings } or { error } (Spanish). */
export function validateConteosSettings(body) {
  if (!body || typeof body.enabled !== 'boolean') return { error: 'Falta indicar si hay dos conteos al día' };
  if (!HHMM.test(String(body.mediodiaDesde || '')) || !HHMM.test(String(body.nocheDesde || ''))) {
    return { error: 'Las horas no son válidas' };
  }
  if (body.mediodiaDesde >= body.nocheDesde) {
    return { error: 'El conteo de mediodía tiene que ser antes que el de noche' };
  }
  const dias = Array.isArray(body.dias) ? [...new Set(body.dias.map(Number))] : null;
  if (!dias || dias.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
    return { error: 'Los días no son válidos' };
  }
  if (body.enabled && dias.length === 0) return { error: 'Elige al menos un día con dos conteos' };
  if (typeof body.obligatoriosMediodia !== 'boolean') return { error: 'Falta indicar los productos obligatorios' };
  return {
    settings: {
      enabled: body.enabled,
      mediodiaDesde: body.mediodiaDesde,
      nocheDesde: body.nocheDesde,
      dias: dias.sort(),
      obligatoriosMediodia: body.obligatoriosMediodia,
    },
  };
}

/** True when that ISO weekday (1 lunes … 7 domingo) has two counts. */
export function isTwoCountDay(settings, isoWeekday) {
  return Boolean(settings?.enabled) && (settings.dias || []).map(Number).includes(Number(isoWeekday));
}

/**
 * The turn a new count must have: null on a one-count day; on a two-count day the asked turn,
 * which must be valid and not yet sent today.
 * @returns {{ turno: string|null } | { error: string, status: number }}
 */
export function turnForStart(settings, isoWeekday, asked, sentTurnsToday = []) {
  if (!isTwoCountDay(settings, isoWeekday)) {
    return asked ? { error: 'Hoy hay un solo conteo', status: 400 } : { turno: null };
  }
  if (!TURNOS.includes(asked)) return { error: 'Elige el conteo de mediodía o el de noche', status: 400 };
  if (sentTurnsToday.includes(asked)) return { error: sentTurnError(asked), status: 409 };
  return { turno: asked };
}

export function sentTurnError(turno) {
  return turno === 'mediodia' ? 'El conteo de mediodía de hoy ya está enviado' : 'El conteo de noche de hoy ya está enviado';
}

/** False when the turn has no compulsory products: midday with "Solo en el conteo de noche". */
export function turnHasCompulsory(settings, turno) {
  return !(turno === 'mediodia' && !settings?.obligatoriosMediodia);
}

/** Whether a product must be saved in a count of that day and turn. */
export function compulsoryForTurn(product, isoWeekday, turno, settings) {
  if (!turnHasCompulsory(settings, turno)) return false;
  return (product.compulsoryDays || []).map(Number).includes(Number(isoWeekday));
}

/** The next turn to start on a two-count day: the first one neither sent nor open; null when both are. */
export function nextTurn(sentTurnsToday = [], openTurn = null) {
  return TURNOS.find((t) => !sentTurnsToday.includes(t) && t !== openTurn) ?? null;
}

/** A count can be sent unless another count of the same day and turn is already sent. */
export function canSendTurn(turno, sentTurnsToday = []) {
  return turno == null || !sentTurnsToday.includes(turno);
}
