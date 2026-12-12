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
