/**
 * Spanish wording shared by the Panel and the daily email (pure). Copy rules: no dashes,
 * no arrows, no middle dot; weekday and date, never "hoy" or "mañana" in order headings.
 */
const MADRID = 'Europe/Madrid';

export function fmtNum(n) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(Number(n) || 0);
}

/** Uso al día: one decimal at most. */
export function fmtUse(n) {
  return new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(Number(n) || 0);
}

export function withUnit(n, unit) {
  return unit ? `${fmtNum(n)} ${unit}` : fmtNum(n);
}

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** "viernes 11" for a day key "2026-12-11". */
export function dayLabel(dayKey) {
  const [y, m, d] = dayKey.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
  return `${WEEKDAYS[dow]} ${d}`;
}

/** "Viernes 11". */
export function dayLabelCap(dayKey) {
  const s = dayLabel(dayKey);
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
}

/** "Jueves 10 dic". */
export function shortDayLabel(dayKey) {
  const [y, m, d] = dayKey.split('-').map(Number);
  const month = new Intl.DateTimeFormat('es-ES', { month: 'short', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, d, 12)))
    .replace('.', '');
  return `${dayLabelCap(dayKey)} ${month}`;
}

/** "18:20" in Madrid. */
export function madridTime(at) {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone: MADRID,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(at));
}

export function madridDay(at) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: MADRID,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(at));
}

/** "Pedir antes del viernes 11 a las 12:00. Entrega el sábado 12." */
export function deadlineLine(next) {
  if (!next) return null;
  return `Pedir antes del ${dayLabel(next.orderDay)} a las ${madridTime(next.deadline)}. Entrega el ${dayLabel(next.deliveryDate)}.`;
}

/** "viernes 11 antes de las 12:00" */
export function deadlineShort(next) {
  if (!next) return null;
  return `${dayLabel(next.orderDay)} antes de las ${madridTime(next.deadline)}`;
}

/** Panel: "Último Hecho: Marc, martes 8 a las 18:20". Email: "Último Hecho: Marc, martes 8, 18:20". */
export function lastHechoLine(h, { email = false } = {}) {
  if (!h) return null;
  const day = dayLabel(madridDay(h.doneAt));
  return email
    ? `Último Hecho: ${h.doneByName}, ${day}, ${madridTime(h.doneAt)}`
    : `Último Hecho: ${h.doneByName}, ${day} a las ${madridTime(h.doneAt)}`;
}

/** "Hecho por Sergio a las 9:12. Entrega el viernes 11." */
export function hechoCollapsedLine(h) {
  const t = madridTime(h.doneAt).replace(/^0(\d)/, '$1');
  return `Hecho por ${h.doneByName} a las ${t}. Entrega el ${dayLabel(h.deliveryDate)}.`;
}

export const ORDER_METHODS = ['portal', 'email', 'telefono', 'whatsapp'];

/** "Pedido por su portal. Pedido mínimo: 60 kg." */
export function howToOrderLine(supplier) {
  const parts = [];
  const contact = supplier.orderContact ? ` ${supplier.orderContact}` : '';
  if (supplier.orderMethod === 'portal') parts.push(`Pedido por su portal${contact ? `:${contact}` : ''}.`);
  if (supplier.orderMethod === 'email') parts.push(`Pedido por email${contact ? ` a${contact}` : ''}.`);
  if (supplier.orderMethod === 'telefono') parts.push(`Pedido por teléfono${contact ? ` al${contact}` : ''}.`);
  if (supplier.orderMethod === 'whatsapp') parts.push(`Pedido por WhatsApp${contact ? ` al${contact}` : ''}.`);
  if (supplier.minOrder) parts.push(`Pedido mínimo: ${supplier.minOrder}.`);
  return parts.length ? parts.join(' ') : null;
}

/** Spanish plural of one word: caja, cajas; saco, sacos; bolsa, bolsas; pack, packs; lata, latas. */
export function pluralWord(word) {
  if (!word) return word;
  if (/[aeiouáéó]$/i.test(word)) return `${word}s`;
  if (/z$/i.test(word)) return `${word.slice(0, -1)}ces`;
  if (/[sx]$/i.test(word)) return word;
  if (/[kc]$/i.test(word)) return `${word}s`;
  return `${word}es`;
}

/**
 * Quantity in its purchase format: "10 Tarrinas de 500 g", "1 Caja de 30 ud", "4 kg".
 * The first word of the format is pluralised, and "de" goes before a size that starts with a number.
 */
export function formatPurchase(packs, purchaseFormat, unitAbrev) {
  const n = fmtNum(packs);
  const format = String(purchaseFormat || '').trim();
  if (!format) return unitAbrev ? `${n} ${unitAbrev}` : n;
  const [first, ...rest] = format.split(/\s+/);
  const head = Number(packs) === 1 ? first : pluralWord(first);
  if (!rest.length) return `${n} ${head}`;
  const tail = rest.join(' ');
  const glue = /^\d/.test(tail) ? ' de ' : ' ';
  return `${n} ${head}${glue}${tail}`;
}

/** The unit part alone, for Copiar tabla: "Tarrinas de 500 g", "kg". */
export function purchaseUnit(packs, purchaseFormat, unitAbrev) {
  return formatPurchase(packs, purchaseFormat, unitAbrev).replace(/^\S+\s?/, '');
}

const WEEKDAY_PLURAL = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];

/** "Se cuenta los lunes", "Se cuenta los lunes y jueves". */
export function countedOnLine(isoDays) {
  const names = [...isoDays].map(Number).sort((a, b) => a - b).map((d) => WEEKDAY_PLURAL[d]);
  if (!names.length) return null;
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
  return `Se cuenta los ${list}`;
}

/** "Croissant, Tomate, Espinacas" plus how many more. */
export function firstThree(names) {
  return { shown: names.slice(0, 3), more: Math.max(0, names.length - 3) };
}

export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}
