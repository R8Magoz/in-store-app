import { describe, expect, it } from 'vitest';
import { eurText, parseEuros } from '../src/services/euros.js';
import { conditionsLine, hechoMarkedLine, howToOrderLine, lastHechoShort, reglasLine, weekdayRuleLine } from '../src/services/panelText.js';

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
    expect(reglasLine({ orderMethod: 'whatsapp', leadDays: 1, minOrderEur: 150 })).toBe('WhatsApp, mínimo 150 €');
  });

  it('some parts', () => {
    expect(reglasLine({ orderMethod: null, leadDays: 0, minOrderEur: 150 })).toBe('Mínimo 150 €');
    expect(reglasLine({ orderMethod: null, leadDays: 1, minOrderEur: 62.5 })).toBe('Mínimo 62,50 €');
    expect(reglasLine({ orderMethod: 'portal', leadDays: 2, minOrderEur: null })).toBe('Portal');
  });

  it('none: Sin reglas', () => {
    expect(reglasLine({ orderMethod: null, leadDays: null, minOrderEur: null })).toBe('Sin reglas');
    // Antelación alone is not a rule: the grid shows it.
    expect(reglasLine({ orderMethod: null, leadDays: 1, minOrderEur: null })).toBe('Sin reglas');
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

describe('Control de stock: the weekday rule and the conditions', () => {
  it('reads the order days from Días de reparto, Antelación and Hora límite', () => {
    expect(weekdayRuleLine({ deliveryDays: [2], leadDays: 2, cutoffTime: '11:00' })).toBe(
      'Pedir como muy tarde los domingos a las 11:00. Entrega los martes.',
    );
    expect(weekdayRuleLine({ deliveryDays: [5, 2], leadDays: 1, cutoffTime: '12:00:00' })).toBe(
      'Pedir como muy tarde los lunes y jueves a las 12:00. Entrega los martes y viernes.',
    );
    expect(weekdayRuleLine({ deliveryDays: [1, 3, 6], leadDays: 0, cutoffTime: '09:30' })).toBe(
      'Pedir como muy tarde los lunes, miércoles y sábados a las 09:30. Entrega los lunes, miércoles y sábados.',
    );
    expect(weekdayRuleLine({ deliveryDays: [1, 2, 3, 4, 5, 6, 7], leadDays: 1, cutoffTime: '12:00' })).toBe(
      'Pedir como muy tarde el día antes a las 12:00. Entrega todos los días.',
    );
    expect(weekdayRuleLine({ deliveryDays: [], leadDays: 1, cutoffTime: '12:00' })).toBeNull();
  });

  it('conditions: method, euro minimum and Otras condiciones, the parts that are set', () => {
    expect(conditionsLine({ orderMethod: 'email', minOrderEur: null, minOrder: '3 bandejas' })).toBe('Por email. Otras condiciones: 3 bandejas.');
    expect(conditionsLine({ orderMethod: 'whatsapp', minOrderEur: 150, minOrder: null })).toBe('Por WhatsApp. Pedido mínimo: 150 €.');
    expect(conditionsLine({ orderMethod: null, minOrderEur: null, minOrder: null })).toBeNull();
  });

  it('Hecho lines: the header and the collapsed supplier', () => {
    const h = { doneByName: 'Marc', doneAt: '2026-12-07T21:34:00Z' };
    expect(lastHechoShort(h)).toBe('Último Hecho: Marc, lunes 7');
    expect(hechoMarkedLine(h)).toBe('Marcado hecho por Marc a las 22:34');
  });
});
