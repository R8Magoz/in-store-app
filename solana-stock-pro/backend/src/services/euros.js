/**
 * A supplier's minimum order in euros (Admin, Proveedores: "Pedido mínimo (€)"). This is an order
 * condition of the supplier, never a product price.
 */

/**
 * Parses "150", "62,50", "62.5" or a number. Empty is null; anything else (negative, more than
 * two decimals, a million or more) is undefined (invalid).
 */
export function parseEuros(input) {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') {
    return Number.isFinite(input) && input >= 0 && input < 1_000_000 && Math.round(input * 100) === input * 100
      ? input
      : undefined;
  }
  const t = String(input).trim().replace(/\s*€$/, '').replace(/\s/g, '');
  if (t === '') return null;
  if (!/^\d{1,6}([.,]\d{1,2})?$/.test(t)) return undefined;
  return Number(t.replace(',', '.'));
}

/** "150 €", "62,50 €": whole euros without decimals, otherwise two, with a comma. */
export function eurText(amount) {
  const n = Number(amount);
  const whole = Math.round(n * 100) % 100 === 0;
  return `${whole ? String(Math.round(n)) : n.toFixed(2).replace('.', ',')} €`;
}
