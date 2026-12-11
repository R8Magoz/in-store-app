import { describe, expect, it } from 'vitest';
import { calendarWeekStart, orderCalendar } from '../src/services/panelRules.js';
import { recepcionLine, weekRangeText, weekdayShort } from '../src/services/panelText.js';

// 2026-12-08 11:00 Madrid is a martes; 2026-12-07 is a lunes.
const marcadoMartes = { doneByName: 'Marc', doneAt: '2026-12-08T10:00:00Z', deliveryDate: '2026-12-09' };
const marcadoLunes = { doneByName: 'Marc', doneAt: '2026-12-07T10:00:00Z', deliveryDate: '2026-12-08' };

describe('Recepción: one sentence per row', () => {
  it('Recibido: Hecho was marked and stock rose', () => {
    const line = recepcionLine({
      kind: 'subida',
      hecho: marcadoMartes,
      rises: [
        { name: 'Croissant', unit: 'ud', delta: 24 },
        { name: 'Pain au chocolat', unit: 'ud', delta: 18 },
      ],
    });
    expect(line).toEqual({
      kind: 'recibido',
      word: 'Recibido.',
      text: 'Pedido marcado por Marc el martes 8. Ha subido: Croissant 24 ud, Pain au chocolat 18 ud.',
    });
  });

  it('No ha llegado: Hecho was marked but nothing rose by the delivery count', () => {
    expect(recepcionLine({ kind: 'sin_subida', hecho: marcadoLunes, rises: [] })).toEqual({
      kind: 'no_ha_llegado',
      word: 'No ha llegado.',
      text: 'Pedido marcado por Marc el lunes 7, pero en el conteo no ha subido nada.',
    });
  });

  it('Sin pedido marcado: stock rose with no Hecho', () => {
    expect(recepcionLine({ kind: 'subida', hecho: null, rises: [{ name: 'Tomate', unit: 'kg', delta: 7 }] })).toEqual({
      kind: 'sin_pedido',
      word: 'Sin pedido marcado.',
      text: 'Ha subido: Tomate 7 kg. Nadie pulsó Hecho para este proveedor.',
    });
  });
});

describe('Calendario de pedidos', () => {
  it('starts on next Monday, or today when today is Monday', () => {
    expect(calendarWeekStart('2026-12-11')).toBe('2026-12-14');
    expect(calendarWeekStart('2026-12-14')).toBe('2026-12-14');
    expect(calendarWeekStart('2026-12-20')).toBe('2026-12-21');
  });

  it('puts Pedir on the delivery day minus Antelación, at the Hora límite, and Entrega on delivery days', () => {
    const cal = orderCalendar(
      [
        // Lunes, miércoles y viernes; Antelación 2 días; Hora límite 12:00.
        { id: 'a', name: 'Asentador', deliveryDays: [1, 3, 5], leadDays: 2, cutoffTime: '12:00' },
        // Jueves; Antelación 3 días (pedir el lunes); Hora límite 20:00.
        { id: 'b', name: 'Bodega', deliveryDays: [4], leadDays: 3, cutoffTime: '20:00:00' },
        { id: 'c', name: 'Sin días', deliveryDays: [], leadDays: 1, cutoffTime: '12:00' },
      ],
      '2026-12-14',
    );
    expect(cal.days[0]).toBe('2026-12-14');
    expect(cal.days[6]).toBe('2026-12-20');
    expect(cal.sinDias).toBe(1);
    const a = cal.rows.find((r) => r.supplierId === 'a');
    // Deliveries lun 14, mié 16, vie 18, lun 21 and mié 23: orders lun 14, mié 16 and sáb 19 in this week.
    expect(a.cells.map((c) => c.pedir)).toEqual(['12:00', null, '12:00', null, null, '12:00', null]);
    expect(a.cells.map((c) => c.entrega)).toEqual([true, false, true, false, true, false, false]);
    const b = cal.rows.find((r) => r.supplierId === 'b');
    expect(b.cells.map((c) => c.pedir)).toEqual(['20:00', null, null, null, null, null, null]);
    expect(b.cells[3].entrega).toBe(true);
  });

  it('labels the week and the days', () => {
    expect(weekRangeText('2026-12-14', '2026-12-20')).toBe('Semana del 14 al 20 de diciembre');
    expect(weekRangeText('2026-12-28', '2027-01-03')).toBe('Semana del 28 de diciembre al 3 de enero');
    expect(weekdayShort('2026-12-16')).toBe('Mié 16');
  });
});
