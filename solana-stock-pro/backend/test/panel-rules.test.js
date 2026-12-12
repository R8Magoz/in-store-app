import { describe, expect, it } from 'vitest';
import {
  dailyUse,
  deliveryAfter,
  hechoDeliveryDate,
  nextDelivery,
  receptionRows,
  statusStreak,
  stuckCountWarning,
  suggestQuantity,
  trendLabel,
  useIntervals,
  useOverDays,
  usageTrend,
} from '../src/services/panelRules.js';
import { defaultSlots } from '../src/services/dailyEmailSchedule.js';
import { stockStatus } from '../src/services/stockLevel.js';
import { formatPurchase, countedOnLine, deadlineLine } from '../src/services/panelText.js';

// Fixed clocks, Madrid winter time (UTC+1). 2026-12-10 is a jueves.
const at = (s) => new Date(s);

/** Daily series from `startDay` with the given quantities. */
function series(startDay, quantities) {
  const [y, m, d] = startDay.split('-').map(Number);
  return quantities.map((qty, i) => ({
    day: new Date(Date.UTC(y, m - 1, d + i, 12)).toISOString().slice(0, 10),
    qty,
  }));
}

describe('daily use from the counts', () => {
  it('a drop counts as use', () => {
    const iv = useIntervals(series('2026-12-01', [10, 7]));
    expect(iv).toEqual([{ fromDay: '2026-12-01', toDay: '2026-12-02', days: 1, use: 3, perDay: 3, skipped: null }]);
  });

  it('an unexplained rise is skipped', () => {
    const iv = useIntervals(series('2026-12-01', [5, 12]));
    expect(iv[0].skipped).toBe('subida');
  });

  it('an interval holding a Hecho delivery date is skipped even when stock fell', () => {
    const iv = useIntervals(series('2026-12-01', [10, 8, 5]), ['2026-12-03']);
    expect(iv.map((x) => x.skipped)).toEqual([null, 'hecho']);
  });

  it('two counts on the same day are not an interval', () => {
    expect(useIntervals([{ day: '2026-12-01', qty: 5 }, { day: '2026-12-01', qty: 4 }])[0].skipped).toBe('mismo_dia');
  });

  it('fewer than 5 usable intervals: no Uso al día', () => {
    const iv = useIntervals(series('2026-12-01', [20, 18, 16, 14, 12]));
    expect(iv.filter((x) => !x.skipped)).toHaveLength(4);
    expect(dailyUse(iv, '2026-12-05')).toBeNull();
  });

  it('the median holds against an outlier', () => {
    // Uses 2, 2, 2, 30, 2 per day: the mean would be 7.6, the median is 2.
    const iv = useIntervals(series('2026-12-01', [100, 98, 96, 94, 64, 62]));
    expect(dailyUse(iv, '2026-12-06').overall).toBe(2);
  });

  it('uses the same weekday median with at least 3 usable same weekdays', () => {
    // 28 days of counts: Saturdays use 10, every other day 2.
    const qty = [500];
    for (let i = 1; i <= 28; i += 1) {
      const day = new Date(Date.UTC(2026, 10, 12 + i, 12));
      qty.push(qty[qty.length - 1] - (day.getUTCDay() === 6 ? 10 : 2));
    }
    const s = series('2026-11-12', qty);
    const daily = dailyUse(useIntervals(s), s[s.length - 1].day);
    expect(daily.overall).toBe(2);
    expect(daily.byWeekday[6]).toBe(10);
    // From viernes 11 to domingo 13: sábado 10 + domingo 2.
    expect(useOverDays(daily, '2026-12-11', '2026-12-13')).toEqual({ total: 12, days: 2 });
  });

  it('only the last 28 days count', () => {
    const s = series('2026-10-01', Array.from({ length: 40 }, (_, i) => 400 - i * 3));
    expect(dailyUse(useIntervals(s), '2026-12-31')).toBeNull();
  });
});

describe('next delivery', () => {
  const lunesJueves = { deliveryDays: [1, 4], leadDays: 1, cutoffTime: '12:00' };

  it('across a weekend, with Antelación and Hora límite', () => {
    // viernes 11, 10:00: the jueves 17 delivery needs the order by miércoles 16, 12:00,
    // but the lunes 14 delivery needs it by domingo 13, 12:00.
    const n = nextDelivery(lunesJueves, at('2026-12-11T09:00:00Z'));
    expect(n.deliveryDate).toBe('2026-12-14');
    expect(n.orderDay).toBe('2026-12-13');
    expect(n.deadline.toISOString()).toBe('2026-12-13T11:00:00.000Z');
    expect(deadlineLine(n)).toBe('Pedir antes del domingo 13 a las 12:00. Entrega el lunes 14.');
    // domingo 13 at 12:01: too late for lunes, so jueves 17.
    expect(nextDelivery(lunesJueves, at('2026-12-13T11:01:00Z')).deliveryDate).toBe('2026-12-17');
    expect(deliveryAfter(lunesJueves, '2026-12-14')).toBe('2026-12-17');
  });

  it('two days of notice by 18:00', () => {
    const s = { deliveryDays: [6], leadDays: 2, cutoffTime: '18:00' };
    const n = nextDelivery(s, at('2026-12-10T16:59:00Z')); // jueves 17:59
    expect(n).toMatchObject({ deliveryDate: '2026-12-12', orderDay: '2026-12-10' });
    expect(nextDelivery(s, at('2026-12-10T17:01:00Z')).deliveryDate).toBe('2026-12-19');
  });

  it('no delivery days: no next delivery; Hecho expects today plus Antelación', () => {
    const s = { deliveryDays: [], leadDays: 2, cutoffTime: '12:00' };
    expect(nextDelivery(s, at('2026-12-10T09:00:00Z'))).toBeNull();
    expect(hechoDeliveryDate(s, at('2026-12-10T09:00:00Z'))).toBe('2026-12-12');
    expect(hechoDeliveryDate(lunesJueves, at('2026-12-11T09:00:00Z'))).toBe('2026-12-14');
  });
});

describe('suggested quantity', () => {
  it('use until the delivery after next plus 15 % reserve, minus stock', () => {
    // 4,5 kg a day for 4 days = 18 kg, plus 15 % = 20,7, minus 3 in stock = 17,7: 18 kg.
    expect(suggestQuantity({ stock: 3, min: 8, max: null, useNeeded: 18 })).toEqual({ packs: 18, baseQty: 18 });
  });

  it('never below what reaches the minimum', () => {
    expect(suggestQuantity({ stock: 2, min: 10, useNeeded: 1 })).toEqual({ packs: 8, baseQty: 8 });
  });

  it('rounds up to the purchase multiple', () => {
    // Need 7 ud in boxes of 6: 2 boxes. With a multiple of 3 boxes: 3 boxes.
    expect(suggestQuantity({ stock: 3, min: 10, conversion: 6 })).toEqual({ packs: 2, baseQty: 12 });
    expect(suggestQuantity({ stock: 3, min: 10, conversion: 6, multiple: 3 })).toEqual({ packs: 3, baseQty: 18 });
  });

  it('is capped by the maximum, rounding down when rounding up would pass it', () => {
    expect(suggestQuantity({ stock: 3, min: 8, max: 12, useNeeded: 40 })).toEqual({ packs: 9, baseQty: 9 });
    // Room for 9, packs of 5: 2 packs would be 13 > 12, so 1 pack.
    expect(suggestQuantity({ stock: 3, min: 8, max: 12, useNeeded: 40, conversion: 5 })).toEqual({ packs: 1, baseQty: 5 });
  });

  it('nothing at or below 0 is listed', () => {
    expect(suggestQuantity({ stock: 12, min: 10, useNeeded: 5 })).toBeNull();
    expect(suggestQuantity({ stock: 30, min: 10, max: 20, useNeeded: 50 })).toBeNull();
    expect(suggestQuantity({ stock: 9, min: 0, useNeeded: null })).toBeNull();
  });

  it('pluralises the purchase format', () => {
    expect(formatPurchase(10, 'Tarrina 500 g', 'kg')).toBe('10 Tarrinas de 500 g');
    expect(formatPurchase(1, 'Caja 30 ud', 'ud')).toBe('1 Caja de 30 ud');
    expect(formatPurchase(2, 'Saco de 25 kg', 'kg')).toBe('2 Sacos de 25 kg');
    expect(formatPurchase(3, 'Pack', 'ud')).toBe('3 Packs');
    expect(formatPurchase(4.5, null, 'kg')).toBe('4,5 kg');
  });

  it('weekly-counted products say on which days', () => {
    expect(countedOnLine([1])).toBe('Se cuenta los lunes');
    expect(countedOnLine([4, 1])).toBe('Se cuenta los lunes y jueves');
  });
});

describe('statuses at their boundaries', () => {
  it('exactly at the minimum, at minimum + 20 %, above the maximum, no maximum', () => {
    expect(stockStatus(10, 10, 20)).toBe('casi_minimo');
    expect(stockStatus(12, 10, 20)).toBe('casi_minimo');
    expect(stockStatus(12.01, 10, 20)).toBe('ok');
    expect(stockStatus(20.01, 10, 20)).toBe('encima_maximo');
    expect(stockStatus(500, 10, null)).toBe('ok');
  });

  it('"Así desde" counts the consecutive counts in the same status', () => {
    expect(statusStreak(series('2026-12-06', [20, 5, 4, 3]), 10, null)).toEqual({ count: 3, sinceDay: '2026-12-07' });
    expect(statusStreak(series('2026-12-06', [5, 15]), 10, null)).toEqual({ count: 1, sinceDay: '2026-12-07' });
  });
});

describe('Recepción: one row per expected delivery', () => {
  // 2026-12-07 lunes ... 2026-12-13 domingo. Asentador delivers lunes, miércoles and viernes;
  // Panadería martes and jueves; Lácteos never (no Días de reparto).
  const suppliers = [
    { id: 'asentador', deliveryDays: [1, 3, 5] },
    { id: 'panaderia', deliveryDays: [2, 4] },
    { id: 'lacteos', deliveryDays: [] },
  ];
  const at = (entries) => entries.map(([day, qty]) => ({ day, qty }));
  const hecho = (id, supplierId, deliveryDate) => ({ id, supplierId, doneByName: 'Marc', doneAt: `${deliveryDate}T08:00:00Z`, deliveryDate });
  const days = (...list) => list;

  it('Llegó, Llegó sin pedido marcado, No ha llegado and Subida sin entrega prevista', () => {
    const products = [
      { productId: 't', name: 'Tomate', unit: 'kg', supplierIds: ['asentador'], series: at([['2026-12-08', 3], ['2026-12-09', 11], ['2026-12-10', 9], ['2026-12-11', 10]]) },
      { productId: 'c', name: 'Croissant', unit: 'ud', supplierIds: ['panaderia'], series: at([['2026-12-08', 4], ['2026-12-09', 2], ['2026-12-10', 30], ['2026-12-11', 25]]) },
      { productId: 'y', name: 'Yogur', unit: 'ud', supplierIds: ['lacteos'], series: at([['2026-12-08', 2], ['2026-12-09', 2], ['2026-12-10', 2], ['2026-12-11', 12]]) },
    ];
    const hechos = [hecho('h1', 'asentador', '2026-12-09'), hecho('h2', 'asentador', '2026-12-11')];
    const rows = receptionRows(products, suppliers, hechos, days('2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'), '2026-12-11');
    const pick = (day, supplierId) => rows.find((r) => r.day === day && r.supplierId === supplierId);
    // Miércoles 9: Hecho and Tomate rose from 3 to 11.
    expect(pick('2026-12-09', 'asentador')).toMatchObject({ kind: 'llego', hecho: { id: 'h1' } });
    expect(pick('2026-12-09', 'asentador').rises.map((r) => [r.name, r.from, r.to])).toEqual([['Tomate', 3, 11]]);
    // Jueves 10: no Hecho, Croissant rose.
    expect(pick('2026-12-10', 'panaderia')).toMatchObject({ kind: 'sin_pedido', hecho: null });
    // Viernes 11: Hecho, Tomate rose by 1 (any rise counts).
    expect(pick('2026-12-11', 'asentador')).toMatchObject({ kind: 'llego' });
    // Viernes 11: Yogur rose and Lácteos was not expected.
    expect(pick('2026-12-11', 'lacteos')).toMatchObject({ kind: 'sin_entrega', hecho: null });
    // Martes 8 is the first count (nothing to compare with); no Hecho and no rise: no row.
    expect(rows.some((r) => r.day === '2026-12-08')).toBe(false);
    expect(rows.map((r) => r.day)).toEqual(['2026-12-11', '2026-12-11', '2026-12-10', '2026-12-09']);
  });

  it('a Hecho with nothing risen is No ha llegado; a late rise the next day is its own row', () => {
    const products = [
      { productId: 't', name: 'Tomate', unit: 'kg', supplierIds: ['asentador'], series: at([['2026-12-08', 5], ['2026-12-09', 4], ['2026-12-10', 12]]) },
    ];
    const rows = receptionRows(products, suppliers, [hecho('h1', 'asentador', '2026-12-09')], days('2026-12-08', '2026-12-09', '2026-12-10'), '2026-12-10');
    expect(rows).toMatchObject([
      { day: '2026-12-10', supplierId: 'asentador', kind: 'sin_entrega' },
      { day: '2026-12-09', supplierId: 'asentador', kind: 'no_ha_llegado', rises: [] },
    ]);
  });

  it('two suppliers the same day; a product linked to two goes to the expected one, preferred first', () => {
    // Jueves 10: Panadería (weekday) and Asentador (a Hecho for that date) are both expected.
    const products = [
      { productId: 'c', name: 'Croissant', unit: 'ud', supplierIds: ['panaderia'], series: at([['2026-12-09', 2], ['2026-12-10', 20]]) },
      { productId: 'h', name: 'Harina', unit: 'kg', supplierIds: ['lacteos', 'asentador'], series: at([['2026-12-09', 1], ['2026-12-10', 25]]) },
      { productId: 'p', name: 'Pan', unit: 'ud', supplierIds: ['panaderia', 'asentador'], series: at([['2026-12-09', 3], ['2026-12-10', 9]]) },
    ];
    const rows = receptionRows(products, suppliers, [hecho('h3', 'asentador', '2026-12-10')], days('2026-12-09', '2026-12-10'), '2026-12-10');
    const pan = rows.find((r) => r.supplierId === 'panaderia');
    const asent = rows.find((r) => r.supplierId === 'asentador');
    expect(pan).toMatchObject({ day: '2026-12-10', kind: 'sin_pedido' });
    expect(pan.rises.map((r) => r.name)).toEqual(['Croissant', 'Pan']);
    // Harina: its preferred supplier (Lácteos) was not expected, Asentador was.
    expect(asent).toMatchObject({ day: '2026-12-10', kind: 'llego', hecho: { id: 'h3' } });
    expect(asent.rises.map((r) => r.name)).toEqual(['Harina']);
    expect(rows.some((r) => r.kind === 'sin_entrega')).toBe(false);
  });

  it('two counts a day: day-end to day-end, a midday count stands in until the night one', () => {
    const products = [
      {
        productId: 't',
        name: 'Tomate',
        unit: 'kg',
        supplierIds: ['asentador'],
        // dayEndSeries keeps the night count of a day, or its only count.
        series: at([['2026-12-08', 6], ['2026-12-09', 14]]),
      },
    ];
    const rows = receptionRows(products, suppliers, [hecho('h1', 'asentador', '2026-12-09')], days('2026-12-08', '2026-12-09'), '2026-12-09');
    expect(rows).toMatchObject([{ day: '2026-12-09', kind: 'llego' }]);
  });

  it('no count yet on the delivery day: no row; a missed day is seen on the next count, dated by its day', () => {
    const products = [
      { productId: 't', name: 'Tomate', unit: 'kg', supplierIds: ['asentador'], series: at([['2026-12-08', 6], ['2026-12-10', 14]]) },
    ];
    const hechos = [hecho('h1', 'asentador', '2026-12-09'), hecho('h2', 'asentador', '2026-12-11')];
    // Miércoles 9 had no count: the jueves 10 count shows the delivery, dated miércoles 9.
    const rows = receptionRows(products, suppliers, hechos, days('2026-12-08', '2026-12-10'), '2026-12-11');
    expect(rows).toMatchObject([{ day: '2026-12-09', supplierId: 'asentador', kind: 'llego' }]);
    // Viernes 11 (today) has no count yet: no row for its Hecho.
    expect(rows.some((r) => r.day === '2026-12-11')).toBe(false);
  });

  it('a product not saved in both counts takes no part; a delivery with none of its products saved has no row', () => {
    const products = [
      // Optional and saved only on the delivery day: no comparison, not a rise from zero.
      { productId: 'a', name: 'Aceite', unit: 'L', supplierIds: ['asentador'], series: at([['2026-12-09', 8]]) },
    ];
    const rows = receptionRows(products, suppliers, [hecho('h1', 'asentador', '2026-12-09')], days('2026-12-08', '2026-12-09'), '2026-12-09');
    expect(rows).toEqual([]);
  });

  it('a Hecho on a day that is not a delivery weekday still makes that day an expected delivery', () => {
    // Domingo 13 is not an Asentador day.
    const products = [
      { productId: 't', name: 'Tomate', unit: 'kg', supplierIds: ['asentador'], series: at([['2026-12-12', 2], ['2026-12-13', 2]]) },
    ];
    const rows = receptionRows(products, suppliers, [hecho('h4', 'asentador', '2026-12-13')], days('2026-12-12', '2026-12-13'), '2026-12-13');
    expect(rows).toMatchObject([{ day: '2026-12-13', kind: 'no_ha_llegado', hecho: { id: 'h4' } }]);
  });

  it('only the last 7 days', () => {
    const products = [
      { productId: 'c', name: 'Croissant', unit: 'ud', supplierIds: ['panaderia'], series: at([['2026-11-30', 1], ['2026-12-01', 9], ['2026-12-10', 2], ['2026-12-11', 8]]) },
    ];
    const rows = receptionRows(products, suppliers, [], days('2026-11-30', '2026-12-01', '2026-12-10', '2026-12-11'), '2026-12-11');
    expect(rows.map((r) => r.day)).toEqual(['2026-12-11']);
  });
});

describe('Tendencias de uso', () => {
  it('compares the last 7 days with the average of the 4 weeks before them; within 5 % is Estable', () => {
    // 28 days at 2 a day, then 7 days at 3 a day: Antes covers only the 28 days at 2.
    const qty = [1000];
    for (let i = 0; i < 35; i += 1) qty.push(qty[qty.length - 1] - (i < 28 ? 2 : 3));
    const s = series('2026-11-05', qty);
    const t = usageTrend(useIntervals(s), s[s.length - 1].day);
    expect(t.last7).toBe(21);
    expect(t.prev7).toBe(14);
    expect(t.before4w).toBe(14);
    expect(t.usableDays).toBe(28);
    expect(trendLabel(t.change)).toEqual({ text: 'Sube 50 %', highlight: true });
    expect(trendLabel(0.04)).toEqual({ text: 'Estable', highlight: false });
    expect(trendLabel(-0.09)).toEqual({ text: 'Baja 9 %', highlight: false });
  });

  it('the last 7 days never count in Antes', () => {
    // 28 days at 2 a day, then 7 days at 10 a day: Antes stays at 14 a week.
    const qty = [2000];
    for (let i = 0; i < 35; i += 1) qty.push(qty[qty.length - 1] - (i < 28 ? 2 : 10));
    const s = series('2026-11-05', qty);
    const t = usageTrend(useIntervals(s), s[s.length - 1].day);
    expect(t.before4w).toBe(14);
    expect(t.last7).toBe(70);
    expect(trendLabel(t.change).text).toBe('Sube 400 %');
  });

  it('needs at least 14 usable days', () => {
    expect(usageTrend(useIntervals(series('2026-12-01', Array.from({ length: 10 }, (_, i) => 50 - i))), '2026-12-10')).toBeNull();
  });
});

describe('"Conteo sin enviar" warning', () => {
  const settings = { enabled: true, slots: defaultSlots() };
  const open = { startedAt: '2026-12-10T19:05:00Z' }; // jueves 20:05 Madrid

  it('appears after 2 hours open', () => {
    expect(stuckCountWarning(open, at('2026-12-10T20:00:00Z'), { enabled: false })).toBeNull();
    expect(stuckCountWarning(open, at('2026-12-10T21:15:00Z'), { enabled: false })).toEqual({ reason: 'dos_horas', minutesOpen: 130 });
  });

  it('appears at the email time even before 2 hours', () => {
    expect(stuckCountWarning(open, at('2026-12-10T20:59:00Z'), settings)).toBeNull();
    expect(stuckCountWarning(open, at('2026-12-10T21:00:00Z'), settings)).toEqual({ reason: 'hora_email', minutesOpen: 115 });
  });

  it('appears for a count left open from an earlier day', () => {
    expect(stuckCountWarning(open, at('2026-12-11T07:00:00Z'), settings)?.reason).toBe('otro_dia');
  });

  it('disappears once the count is sent (no open count)', () => {
    expect(stuckCountWarning(null, at('2026-12-10T23:00:00Z'), settings)).toBeNull();
  });
});
