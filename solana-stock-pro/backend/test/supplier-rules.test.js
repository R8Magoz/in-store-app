import { describe, expect, it } from 'vitest';
import { eurText, parseEuros } from '../src/services/euros.js';
import { howToOrderLine, leadText, reglasLine } from '../src/services/panelText.js';

describe('Pedido mínimo (€)', () => {
  it('formats euros: whole without decimals, otherwise two with a comma', () => {
    expect(eurText(150)).toBe('150 €');
    expect(eurText(62.5)).toBe('62,50 €');
    expect(eurText('62.50')).toBe('62,50 €');
    expect(eurText(0.99)).toBe('0,99 €');
  });

  it('parses what Admin, Proveedores sends', () => {
    expect(parseEuros('150')).toBe(150);
    expect(parseEuros('62,50')).toBe(62.5);
    expect(parseEuros('62.5')).toBe(62.5);
    expect(parseEuros(' 75 € ')).toBe(75);
    expect(parseEuros('')).toBeNull();
    expect(parseEuros(null)).toBeNull();
    expect(parseEuros('-5')).toBeUndefined();
    expect(parseEuros('1,234')).toBeUndefined();
    expect(parseEuros('60 kg')).toBeUndefined();
  });
});

describe('Calendario de pedidos: Reglas', () => {
  it('all parts, joined by commas', () => {
    expect(reglasLine({ orderMethod: 'whatsapp', leadDays: 1, minOrderEur: 150 })).toBe('WhatsApp, 1 día antes, mínimo 150 €');
  });

  it('some parts', () => {
    expect(reglasLine({ orderMethod: null, leadDays: 0, minOrderEur: 62.5 })).toBe('el mismo día, mínimo 62,50 €');
    expect(reglasLine({ orderMethod: 'portal', leadDays: 2, minOrderEur: null })).toBe('Portal, 2 días antes');
  });

  it('none: Sin reglas', () => {
    expect(reglasLine({ orderMethod: null, leadDays: null, minOrderEur: null })).toBe('Sin reglas');
  });

  it('Antelación in words', () => {
    expect([leadText(0), leadText(1), leadText(2)]).toEqual(['el mismo día', '1 día antes', '2 días antes']);
  });
});

describe('Pedido mínimo in Pedidos por proveedor and the daily email', () => {
  it('the euro amount, then the other conditions', () => {
    expect(howToOrderLine({ orderMethod: 'portal', minOrderEur: 150, minOrder: '60 kg' })).toBe(
      'Pedido por su portal. Pedido mínimo: 150 €. Otras condiciones: 60 kg.',
    );
    expect(howToOrderLine({ orderMethod: null, minOrderEur: 62.5, minOrder: null })).toBe('Pedido mínimo: 62,50 €.');
    expect(howToOrderLine({ orderMethod: null, minOrderEur: null, minOrder: '1 palé' })).toBe('Otras condiciones: 1 palé.');
  });
});
