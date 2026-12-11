/**
 * "Pedido mínimo (€)" in Admin, Proveedores: the supplier's minimum order in euros, an order
 * condition and never a product price. A comma is the decimal separator.
 */

/** The form value for a stored amount: "150", "62,50"; empty when there is none. */
export function eurInput(amount: number | null | undefined): string {
  if (amount == null) return '';
  const whole = Math.round(amount * 100) % 100 === 0;
  return whole ? String(Math.round(amount)) : amount.toFixed(2).replace('.', ',');
}

/** True when the typed text is empty or an amount like "150", "62,50" or "62.5". */
export function isEurInput(text: string): boolean {
  const t = text.trim().replace(/\s*€$/, '').replace(/\s/g, '');
  return t === '' || /^\d{1,6}([.,]\d{1,2})?$/.test(t);
}
