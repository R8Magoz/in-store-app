import { describe, expect, it } from 'vitest';
import { orderContactField } from './orderContact';

describe('Proveedores: the contact field follows Cómo se pide', () => {
  it('changes label and input type with the method', () => {
    expect(orderContactField('portal')).toEqual({ label: 'Enlace del portal', type: 'url', inputMode: 'url' });
    expect(orderContactField('email')).toEqual({ label: 'Email para pedir', type: 'email', inputMode: 'email' });
    expect(orderContactField('whatsapp')).toEqual({ label: 'Número de WhatsApp', type: 'tel', inputMode: 'tel' });
    expect(orderContactField('telefono')).toEqual({ label: 'Teléfono para pedir', type: 'tel', inputMode: 'tel' });
  });

  it('is hidden without a method', () => {
    expect(orderContactField('')).toBeNull();
    expect(orderContactField(null)).toBeNull();
  });
});
