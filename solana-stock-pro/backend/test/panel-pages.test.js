import { describe, expect, it } from 'vitest';
import { calendarWeekStart, orderCalendar, roturaDays, weekdayAverages, weekdayPeak } from '../src/services/panelRules.js';
import { recepcionEstado, risesText, weekdayLong, weekdayShort } from '../src/services/panelText.js';

// 2026-12-08 11:00 Madrid is a martes; 2026-12-07 is a lunes.
const marcadoMartes = { doneByName: 'Marc', doneAt: '2026-12-08T10:00:00Z', deliveryDate: '2026-12-09' };
const marcadoLunes = { doneByName: 'Marc', doneAt: '2026-12-07T10:00:00Z', deliveryDate: '2026-12-08' };

describe('Recepción: one row per supplier delivery', () => {
  it('Pedido marcado: Hecho was marked and stock rose; "de X a Y" when the line is short', () => {
    expect(
      recepcionEstado({
        kind: 'subida',
        hecho: marcadoMartes,
        rises: [
          { name: 'Croissant', unit: 'ud', delta: 24, from: 4, to: 28 },
          { name: 'Tomate', unit: 'kg', delta: 1, from: 7, to: 8 },
        ],
      }),
    ).toEqual({ kind: 'recibido', estado: 'Pedido marcado', productsText: 'Croissant de 4 a 28 ud, Tomate de 7 a 8 kg' });
  });

  it('a long line uses "+N" for every product', () => {
    const rises = [
      { name: 'Croissant', unit: 'ud', delta: 24, from: 4, to: 28 },
      { name: 'Pain au chocolat', unit: 'ud', delta: 18, from: 2, to: 20 },
      { name: 'Tomate', unit: 'kg', delta: 1.5, from: 7, to: 8.5 },
    ];
    expect(risesText(rises)).toBe('Croissant +24 ud, Pain au chocolat +18 ud, Tomate +1,5 kg');
  });

  it('No ha llegado: Hecho was marked but nothing rose by the delivery count', () => {
    expect(recepcionEstado({ kind: 'sin_subida', hecho: marcadoLunes, rises: [] })).toEqual({
      kind: 'no_ha_llegado',
      estado: 'No ha llegado',
      productsText: 'Nada ha subido',
    });
  });

  it('Sin pedido marcado: stock rose with no Hecho', () => {
    expect(recepcionEstado({ kind: 'subida', hecho: null, rises: [{ name: 'Tomate', unit: 'kg', delta: 7, from: 1, to: 8 }] })).toEqual({
      kind: 'sin_pedido',
      estado: 'Sin pedido marcado',
      productsText: 'Tomate de 1 a 8 kg',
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

  it('labels the days by weekday, with no dates', () => {
    expect(weekdayShort('2026-12-16')).toBe('Mié');
    expect(weekdayShort('2026-12-19')).toBe('Sáb');
    expect(weekdayLong('2026-12-14')).toBe('Lunes');
  });
});

describe('Tendencias charts', () => {
  it('rotura: day-end counts below the minimum in the last 4 weeks', () => {
    const dayEnd = [
      { day: '2026-11-10', qty: 0 }, // outside the window
      { day: '2026-11-20', qty: 3 },
      { day: '2026-11-21', qty: 9 },
      { day: '2026-12-10', qty: 8 }, // at the minimum: casi, not rotura
      { day: '2026-12-11', qty: 1 },
    ];
    expect(roturaDays(dayEnd, 8, null, '2026-12-11')).toEqual({ days: 2, total: 4 });
  });

  it('uso por día de la semana: the average of one-day intervals per weekday', () => {
    const intervals = [
      { toDay: '2026-12-05', days: 1, use: 30, skipped: null }, // sábado
      { toDay: '2026-11-28', days: 1, use: 34, skipped: null }, // sábado
      { toDay: '2026-12-07', days: 2, use: 40, skipped: null }, // two days: total only
      { toDay: '2026-12-08', days: 1, use: 16, skipped: null }, // martes
      { toDay: '2026-12-09', days: 1, use: 99, skipped: 'hecho' }, // skipped
      { toDay: '2026-10-01', days: 1, use: 50, skipped: null }, // outside the window
    ];
    const r = weekdayAverages(intervals, '2026-12-11');
    expect(r.total).toBe(120);
    expect(r.byWeekday).toEqual([null, 16, null, null, null, 32, null]);
  });

  it('highlights the busiest day only at 15 % above the weekly average and never on ties', () => {
    // Average 20; Sábado 34 is 70 % above.
    expect(weekdayPeak([18, 16, 17, 20, 26, 34, 9])).toEqual({ score: 0.7, peakIndex: 5 });
    // Harina de fuerza: 3 on five days, no single busiest day.
    expect(weekdayPeak([3, 3, 3, 2.3, 3, 3, 3]).peakIndex).toBeNull();
    // A single busiest day under 15 % above the average.
    expect(weekdayPeak([10, 10, 10, 10, 10, 10, 11]).peakIndex).toBeNull();
    // "Sin dato" days are left out of the average.
    expect(weekdayPeak([null, 1, 1, 1, 1, 6, null])).toEqual({ score: 2, peakIndex: 5 });
  });
});
