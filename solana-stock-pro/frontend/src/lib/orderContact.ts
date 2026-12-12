/**
 * Proveedores: the "contacto para pedir" field (`order_contact`) follows Cómo se pide. Its label
 * and input type change with the method; with no method the field is hidden (null).
 */
export type OrderMethod = '' | 'portal' | 'email' | 'telefono' | 'whatsapp';

export type OrderContactField = { label: string; type: 'url' | 'email' | 'tel'; inputMode: 'url' | 'email' | 'tel' };

const FIELDS: Record<Exclude<OrderMethod, ''>, OrderContactField> = {
  portal: { label: 'Enlace del portal', type: 'url', inputMode: 'url' },
  email: { label: 'Email para pedir', type: 'email', inputMode: 'email' },
  whatsapp: { label: 'Número de WhatsApp', type: 'tel', inputMode: 'tel' },
  telefono: { label: 'Teléfono para pedir', type: 'tel', inputMode: 'tel' },
};

export function orderContactField(method: OrderMethod | null | undefined): OrderContactField | null {
  return method ? FIELDS[method] ?? null : null;
}

export type SupplierContacts = { email: string; website: string; phone: string; whatsapp: string };

/** The supplier's own contact that fits a method: Web for a portal, Email, Teléfono, WhatsApp. */
export function contactFor(method: OrderMethod | null | undefined, c: SupplierContacts): string {
  switch (method) {
    case 'portal':
      return c.website.trim();
    case 'email':
      return c.email.trim();
    case 'telefono':
      return c.phone.trim();
    case 'whatsapp':
      return (c.whatsapp || c.phone).trim();
    default:
      return '';
  }
}

/**
 * When Cómo se pide changes, prefill the contact from the supplier's Email, Web or Teléfono.
 * A contact the person typed themselves is kept: only an empty field, or one that still holds
 * the prefill of the previous method, is replaced.
 */
export function prefillOrderContact(
  prev: OrderMethod | null | undefined,
  next: OrderMethod | null | undefined,
  current: string,
  c: SupplierContacts,
): string {
  const untouched = current.trim() === '' || current.trim() === contactFor(prev, c);
  if (!untouched) return current;
  return contactFor(next, c);
}
