/**
 * Ajustes, Email diario: shared rules for the page (same limits and messages as the API,
 * backend/src/routes/settings.js and services/dailyEmailSchedule.js).
 */
import type { DailyEmailEnvio, DailyEmailSlots } from '../api/client';

export const MAX_RECIPIENTS = 10;
export const MAX_SLOTS_PER_DAY = 24;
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

/** Error for "Añadir hora" on one day, or null when the time can be added. */
export function newSlotError(time: string, current: string[]): string | null {
  if (!TIME_OPTIONS.includes(time)) return 'Elige una hora';
  if (current.includes(time)) return `Las ${time} ya están en la lista`;
  if (current.length >= MAX_SLOTS_PER_DAY) return `Como máximo ${MAX_SLOTS_PER_DAY} horas al día`;
  return null;
}

/** Add a time to one day, kept in order. */
export function addSlot(slots: DailyEmailSlots, day: string, time: string): DailyEmailSlots {
  const list = slots[day] || [];
  if (list.includes(time)) return slots;
  return { ...slots, [day]: [...list, time].sort() };
}

/** Remove a time from one day. */
export function removeSlot(slots: DailyEmailSlots, day: string, time: string): DailyEmailSlots {
  return { ...slots, [day]: (slots[day] || []).filter((t) => t !== time) };
}

/** "Copiar a otros días": the chosen days get exactly the times of `from`. */
export function copySlots(slots: DailyEmailSlots, from: string, to: string[]): DailyEmailSlots {
  const next = { ...slots };
  for (const day of to) if (day !== from) next[day] = [...(slots[from] || [])];
  return next;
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
  if (envio.status === 'unchanged') return 'Sin cambios';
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
