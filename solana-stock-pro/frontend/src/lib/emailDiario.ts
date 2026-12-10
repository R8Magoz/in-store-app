/**
 * Ajustes, Email diario: shared rules for the page (same limits and messages as the API,
 * backend/src/routes/settings.js and services/dailyEmailSchedule.js).
 */
import type { DailyEmailEnvio, DailyEmailTimes } from '../api/client';

export const MAX_RECIPIENTS = 10;
export const DEFAULT_TIME = '22:00';
export const SIN_EMAIL = '';

export const WEEKDAYS: { key: string; label: string }[] = [
  { key: '1', label: 'Lunes' },
  { key: '2', label: 'Martes' },
  { key: '3', label: 'Miércoles' },
  { key: '4', label: 'Jueves' },
  { key: '5', label: 'Viernes' },
  { key: '6', label: 'Sábado' },
  { key: '7', label: 'Domingo' },
];

/** 00:00 to 23:45 in 15-minute steps. */
export const TIME_OPTIONS: string[] = Array.from({ length: 96 }, (_, i) => {
  const h = String(Math.floor(i / 4)).padStart(2, '0');
  const m = String((i % 4) * 15).padStart(2, '0');
  return `${h}:${m}`;
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Error for an address typed in "Añadir email", or null when it can be added. */
export function newRecipientError(raw: string, current: string[]): string | null {
  const email = raw.trim().toLowerCase();
  if (!email) return 'Escribe un email';
  if (!EMAIL_RE.test(email) || email.length > 254) return `El email “${email}” no es válido`;
  if (current.includes(email)) return `El email “${email}” ya está en la lista`;
  if (current.length >= MAX_RECIPIENTS) return `Como máximo ${MAX_RECIPIENTS} destinatarios`;
  return null;
}

/** Copy Monday's value to the other six days. */
export function applyMondayToAll(times: DailyEmailTimes): DailyEmailTimes {
  const monday = times['1'] ?? null;
  return Object.fromEntries(WEEKDAYS.map((d) => [d.key, monday]));
}

/** "Jueves 10 dic" from "2026-12-10". */
export function envioDayLabel(dayKey: string | null): string {
  if (!dayKey) return 'Sin fecha';
  const [y, m, d] = dayKey.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d, 12));
  const weekday = new Intl.DateTimeFormat('es-ES', { weekday: 'long', timeZone: 'UTC' }).format(date);
  const month = new Intl.DateTimeFormat('es-ES', { month: 'short', timeZone: 'UTC' })
    .format(date)
    .replace('.', '');
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${d} ${month}`;
}

/** "22:00" in Madrid time. */
export function envioTime(iso: string): string {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

/** The "Resultado" column of Últimos envíos. */
export function envioResult(envio: Pick<DailyEmailEnvio, 'status' | 'reason' | 'recipients'>): string {
  const n = envio.recipients.length;
  const prefix =
    envio.reason === 'correccion'
      ? 'Corrección. '
      : envio.reason === 'tarde'
        ? 'Tarde. '
        : envio.reason === 'sin_conteo'
          ? 'Sin conteo. '
          : '';
  if (envio.status === 'failed') return `${prefix}No se pudo enviar`;
  if (envio.status === 'skipped') {
    return n === 0
      ? `${prefix}Solo registrado, sin destinatarios`
      : `${prefix}Solo registrado, envío desactivado`;
  }
  if (envio.reason === 'correccion') return 'Corrección enviada';
  if (envio.reason === 'tarde') return 'Enviado tarde: el conteo llegó después de la hora';
  if (envio.reason === 'sin_conteo') return 'Aviso enviado: hoy no se ha enviado el conteo';
  return `Enviado a ${n} ${n === 1 ? 'destinatario' : 'destinatarios'}`;
}
