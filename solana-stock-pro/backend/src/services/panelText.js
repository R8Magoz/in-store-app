/**
 * Spanish wording shared by the Panel and the daily email (pure). Copy rules: no dashes,
 * no arrows, no middle dot; weekday and date, never "hoy" or "mañana" in order headings.
 */
import { eurText } from './euros.js';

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

/** Control de stock, supplier header: "Último Hecho: Marc, lunes 7" (no time). */
export function lastHechoShort(h) {
  if (!h) return null;
  return `Último Hecho: ${h.doneByName}, ${dayLabel(madridDay(h.doneAt))}`;
}

/** Control de stock, after Hecho: "Marcado hecho por Marc a las 22:34". */
export function hechoMarkedLine(h) {
  return `Marcado hecho por ${h.doneByName} a las ${madridTime(h.doneAt)}`;
}

function joinY(items) {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

/**
 * The ordering rule by weekday, from Días de reparto, Antelación and Hora límite:
 * "Pedir como muy tarde los domingos a las 11:00. Entrega los martes." Order days follow the
 * delivery days' order; every day reads "Pedir como muy tarde el día antes a las 12:00. Entrega todos
 * los días." Null without Días de reparto.
 */
export function weekdayRuleLine(supplier) {
  const days = [...new Set((supplier?.deliveryDays || []).map(Number))].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b);
  if (!days.length) return null;
  const lead = Number(supplier.leadDays ?? 1) || 0;
  const cutoff = String(supplier.cutoffTime || '12:00').slice(0, 5);
  if (days.length === 7) {
    const when = lead === 0 ? 'el mismo día' : lead === 1 ? 'el día antes' : `${lead} días antes`;
    return `Pedir como muy tarde ${when} a las ${cutoff}. Entrega todos los días.`;
  }
  const orderDays = [];
  for (const d of days) {
    const o = ((((d - 1 - lead) % 7) + 7) % 7) + 1;
    if (!orderDays.includes(o)) orderDays.push(o);
  }
  return `Pedir como muy tarde los ${joinY(orderDays.map((d) => WEEKDAY_PLURAL[d]))} a las ${cutoff}. Entrega los ${joinY(days.map((d) => WEEKDAY_PLURAL[d]))}.`;
}

/** Control de stock, beside the rule: "Por email. Pedido mínimo: 150 €. Otras condiciones: 3 bandejas." */
export function conditionsLine(supplier) {
  const method = { portal: 'Por portal.', email: 'Por email.', telefono: 'Por teléfono.', whatsapp: 'Por WhatsApp.' }[supplier?.orderMethod];
  const parts = [];
  if (method) parts.push(method);
  if (supplier?.minOrderEur != null) parts.push(`Pedido mínimo: ${eurText(supplier.minOrderEur)}.`);
  if (supplier?.minOrder) parts.push(`Otras condiciones: ${supplier.minOrder}.`);
  return parts.length ? parts.join(' ') : null;
}

/** "Hecho por Sergio a las 9:12. Entrega el viernes 11." */
export function hechoCollapsedLine(h) {
  const t = madridTime(h.doneAt).replace(/^0(\d)/, '$1');
  return `Hecho por ${h.doneByName} a las ${t}. Entrega el ${dayLabel(h.deliveryDate)}.`;
}

export const ORDER_METHODS = ['portal', 'email', 'telefono', 'whatsapp'];

/** "Pedido por su portal. Pedido mínimo: 150 €. Otras condiciones: 60 kg." */
export function howToOrderLine(supplier) {
  const parts = [];
  const contact = supplier.orderContact ? ` ${supplier.orderContact}` : '';
  if (supplier.orderMethod === 'portal') parts.push(`Pedido por su portal${contact ? `:${contact}` : ''}.`);
  if (supplier.orderMethod === 'email') parts.push(`Pedido por email${contact ? ` a${contact}` : ''}.`);
  if (supplier.orderMethod === 'telefono') parts.push(`Pedido por teléfono${contact ? ` al${contact}` : ''}.`);
  if (supplier.orderMethod === 'whatsapp') parts.push(`Pedido por WhatsApp${contact ? ` al${contact}` : ''}.`);
  // The euro minimum first, then the free-text conditions ("Otras condiciones" in Admin, Proveedores).
  if (supplier.minOrderEur != null) parts.push(`Pedido mínimo: ${eurText(supplier.minOrderEur)}.`);
  if (supplier.minOrder) parts.push(`Otras condiciones: ${supplier.minOrder}.`);
  return parts.length ? parts.join(' ') : null;
}

/**
 * Calendario de pedidos, "Reglas": the ordering method and the minimum in euros, joined by a
 * comma ("WhatsApp, mínimo 150 €", "Portal", "Mínimo 150 €"); "Sin reglas" with neither.
 * Antelación is left out: the grid already shows it (Pedir on one day, Entrega on a later one).
 */
export function reglasLine(supplier) {
  const parts = [];
  const how = howToOrderShort(supplier);
  if (how !== 'Sin dato') parts.push(how);
  if (supplier?.minOrderEur != null) parts.push(`mínimo ${eurText(supplier.minOrderEur)}`);
  if (!parts.length) return 'Sin reglas';
  const line = parts.join(', ');
  return line.charAt(0).toUpperCase() + line.slice(1);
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

/** "Lunes" for the Calendario's phone list (suppliers work by weekday, not by date). */
export function weekdayLong(dayKey) {
  return dayLabelCap(dayKey).split(' ')[0];
}

/** "Lun", "Mié", "Sáb" for the Calendario's columns. */
export function weekdayShort(dayKey) {
  return weekdayLong(dayKey).slice(0, 3);
}

/** Cómo se pide, in one or two words: "WhatsApp", "Portal", "Email", "Teléfono", or "Sin dato". */
export function howToOrderShort(supplier) {
  const words = { portal: 'Portal', email: 'Email', telefono: 'Teléfono', whatsapp: 'WhatsApp' };
  return words[supplier?.orderMethod] || 'Sin dato';
}

/** Longest "Productos que han subido" line written as "de X a Y"; longer lines use "+N" for every product. */
export const RISES_FULL_MAX = 60;

/**
 * Recepción, "Productos que han subido": "Croissant de 4 a 28 ud, Tomate de 7 a 8 kg" while the
 * line stays within RISES_FULL_MAX characters, otherwise "Croissant +24 ud, Tomate +1 kg".
 * @param {{ name: string, unit: string, delta: number, from: number, to: number }[]} rises
 */
export function risesText(rises) {
  if (!rises.length) return 'Nada ha subido';
  const full = rises.map((x) => `${x.name} de ${fmtNum(x.from)} a ${withUnit(x.to, x.unit)}`).join(', ');
  if (full.length <= RISES_FULL_MAX) return full;
  return rises.map((x) => `${x.name} +${withUnit(x.delta, x.unit)}`).join(', ');
}

const RECEPCION_ESTADO = {
  llego: 'Llegó',
  sin_pedido: 'Llegó sin pedido marcado',
  no_ha_llegado: 'No ha llegado',
  sin_entrega: 'Subida sin entrega prevista',
};

/**
 * Recepción, one row per expected delivery (and per rise with no delivery expected): the Estado
 * and "Qué subió".
 * - Llegó: Hecho marked for that delivery and stock rose.
 * - Llegó sin pedido marcado: stock rose with no Hecho.
 * - No ha llegado: Hecho marked but nothing rose ("Nada ha subido").
 * - Subida sin entrega prevista: stock rose on a day with no delivery expected.
 * @param {{ kind: 'llego'|'sin_pedido'|'no_ha_llegado'|'sin_entrega', rises: object[] }} row
 */
export function recepcionEstado(row) {
  return { kind: row.kind, estado: RECEPCION_ESTADO[row.kind], productsText: risesText(row.kind === 'no_ha_llegado' ? [] : row.rises) };
}
