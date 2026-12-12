import { describe, expect, it } from 'vitest';
import { orderContactField, prefillOrderContact } from './orderContact';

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

describe('prefillOrderContact', () => {
  const c = { email: 'pedidos@bgrup.es', website: 'https://bgrup.es', phone: '600 111 222', whatsapp: '' };
  it('fills the contact from the supplier for each method', () => {
    expect(prefillOrderContact('', 'portal', '', c)).toBe('https://bgrup.es');
    expect(prefillOrderContact('', 'email', '', c)).toBe('pedidos@bgrup.es');
    expect(prefillOrderContact('', 'telefono', '', c)).toBe('600 111 222');
    // No separate WhatsApp number: the phone.
    expect(prefillOrderContact('', 'whatsapp', '', c)).toBe('600 111 222');
    expect(prefillOrderContact('', 'whatsapp', '', { ...c, whatsapp: '611 333 444' })).toBe('611 333 444');
  });

  it('switching methods replaces a prefilled contact', () => {
    expect(prefillOrderContact('email', 'portal', 'pedidos@bgrup.es', c)).toBe('https://bgrup.es');
    expect(prefillOrderContact('portal', '', 'https://bgrup.es', c)).toBe('');
  });

  it('keeps a contact the person typed', () => {
    expect(prefillOrderContact('email', 'portal', 'otra@bgrup.es', c)).toBe('otra@bgrup.es');
  });

  it('stays empty when the supplier has no matching contact', () => {
    expect(prefillOrderContact('', 'email', '', { ...c, email: '' })).toBe('');
  });
});
