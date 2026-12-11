import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  SHEET_NAMES,
  buildExportWorkbook,
  exportFileName,
  exportMode,
  exportPreview,
  periodColumns,
  periodText,
} from '../src/services/excelExport.js';
import { addDays } from '../src/services/panelRules.js';

/**
 * Fixed data: three products counted every day from `first` to `last` at 21:52 Madrid.
 * Tomate (daily, min 8) falls 2 kg a day from 40 and is restocked to 40 every 7 days;
 * Croissant (counted only on lunes) is 14 then 0; Harina (min 10, max 50) is always 12.
 */
function data(desde, hasta, first = desde, last = hasta) {
  const products = [
    { id: 't', name: 'Tomate', family: 'Frescos', unit: 'kg', min: 8, max: 25, compulsoryDays: [1, 2, 3, 4, 5, 6, 7], supplierId: 's1', supplierName: 'Asentador Mercabarna', isActive: true },
    { id: 'c', name: 'Croissant', family: 'Bollería y pan', unit: 'ud', min: 10, max: null, compulsoryDays: [1], supplierId: 's2', supplierName: 'Distribuidor panadería', isActive: true },
    { id: 'h', name: 'Harina de fuerza', family: 'Despensa seca', unit: 'kg', min: 10, max: 50, compulsoryDays: [], supplierId: null, supplierName: null, isActive: true },
  ];
  const sessions = [];
  const series = new Map(products.map((p) => [p.id, []]));
  let i = 0;
  for (let d = first; d <= last; d = addDays(d, 1)) {
    const id = `s-${d}`;
    sessions.push({ id, day: d, time: '21:52', sentAt: `${d}T20:52:00.000Z`, by: i % 2 ? 'Laia' : 'Ana' });
    series.get('t').push({ day: d, qty: 40 - (i % 7) * 2, sessionId: id });
    series.get('h').push({ day: d, qty: 12, sessionId: id });
    if (new Date(`${d}T12:00:00Z`).getUTCDay() === 1) series.get('c').push({ day: d, qty: series.get('c').length % 2 ? 0 : 14, sessionId: id });
    i += 1;
  }
  return {
    desde,
    hasta,
    generatedAt: new Date('2026-12-10T21:40:00Z'),
    generatedBy: 'Marc',
    products,
    sessions,
    series,
    corrections: new Map([[`s-${last}|h`, 'Sergio']]),
    hechoDates: new Map(),
  };
}

async function roundTrip(d) {
  const buffer = await buildExportWorkbook(d).xlsx.writeBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  return wb;
}

const headers = (ws, row = 1) => ws.getRow(row).values.slice(1);

describe('Excel export', () => {
  it('names the file and the period', () => {
    expect(exportFileName('2026-12-10', '2026-12-10')).toBe('Solana conteo 10 dic 2026.xlsx');
    expect(exportFileName('2026-11-01', '2026-11-30')).toBe('Solana conteos 1 a 30 nov 2026.xlsx');
    expect(exportFileName('2026-11-28', '2026-12-05')).toBe('Solana conteos 28 nov a 5 dic 2026.xlsx');
    expect(exportFileName('2026-12-28', '2027-01-03')).toBe('Solana conteos 28 dic 2026 a 3 ene 2027.xlsx');
    expect(periodText('2026-11-01', '2026-11-30')).toBe('del 1 al 30 de noviembre de 2026');
  });

  it('1 day: four sheets, one day column, the counted row', async () => {
    const wb = await roundTrip(data('2026-11-30', '2026-11-30', '2026-11-23'));
    expect(wb.worksheets.map((w) => w.name)).toEqual(SHEET_NAMES);
    expect(headers(wb.getWorksheet('Conteos'))).toEqual([
      'Fecha', 'Día', 'Hora', 'Turno', 'Contado por', 'Familia', 'Producto', 'Unidad', 'Antes', 'Ahora', 'Diferencia', 'Mínimo', 'Estado', 'Proveedor', 'Corregido por',
    ]);
    expect(headers(wb.getWorksheet('Por producto'))).toEqual(['Producto', 'Unidad', 'Mínimo', 'lun 30']);
    const conteos = wb.getWorksheet('Conteos');
    // lunes 30: Croissant 0 after 14 (En rotura), Harina 12 corrected by Sergio, Tomate 40 after 28.
    const rows = conteos.getSheetValues().slice(2).map((r) => r.slice(1));
    const croissant = rows.find((r) => r[6] === 'Croissant');
    expect([croissant[1], croissant[2], croissant[4]]).toEqual(['lunes', '21:52', 'Laia']);
    // One count that day: the Turno cell is empty.
    expect(croissant[3] ?? null).toBeNull();
    expect(croissant[0]).toEqual(new Date(Date.UTC(2026, 10, 30)));
    expect(croissant.slice(8, 13)).toEqual([14, 0, -14, 10, 'En rotura']);
    expect(rows.find((r) => r[5] === 'Harina de fuerza')[13]).toBe('Sergio');
    expect(conteos.getCell('A2').numFmt).toBe('dd/mm/yyyy');
    expect(conteos.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    expect(conteos.autoFilter).toBeTruthy();
    const resumen = wb.getWorksheet('Resumen');
    expect(resumen.getCell('B2').value).toBe('30 de noviembre de 2026');
    expect(resumen.getCell('B3').value).toBe('10 de diciembre de 2026, 22:40, por Marc');
    expect(resumen.getCell('B4').value).toBe('1 de 1 día');
    const inc = wb.getWorksheet('Incidencias');
    expect(headers(inc)).toEqual(['Fecha', 'Producto', 'Tipo', 'Detalle']);
    const incRows = inc.getSheetValues().slice(2).map((r) => r.slice(2));
    expect(incRows).toContainEqual(['Croissant', 'En rotura', 'Contado 0 ud, mínimo 10 ud, sin stock']);
    expect(incRows).toContainEqual(['Croissant', 'Valor inusual', 'De 14 a 0 ud entre dos conteos seguidos']);
  });

  it('"Correcto" in its colour (#2F6B3F) in Conteos; no "OK" anywhere', async () => {
    const d = data('2026-11-30', '2026-11-30', '2026-11-23');
    d.products.find((p) => p.id === 't').max = 50; // Tomate 40 is then between the band and the maximum.
    const wb = await roundTrip(d);
    const conteos = wb.getWorksheet('Conteos');
    const estadoCol = headers(conteos).indexOf('Estado') + 1;
    const row = conteos.getRows(2, conteos.rowCount - 1).find((r) => r.getCell(7).value === 'Tomate');
    expect(row.getCell(estadoCol).value).toBe('Correcto');
    expect(row.getCell(estadoCol).font?.color?.argb).toBe('FF2F6B3F');
    // Por producto holds values only; Incidencias lists only what needs attention. No sheet says "OK".
    const inc = wb.getWorksheet('Incidencias').getSheetValues().slice(2).map((r) => r[3]);
    expect(inc).not.toContain('Correcto');
    for (const ws of wb.worksheets) {
      ws.eachRow((r) => r.eachCell((c) => expect(c.value, `${ws.name} ${c.address}`).not.toBe('OK')));
    }
  });

  it('7 days: one column per day', async () => {
    const wb = await roundTrip(data('2026-11-24', '2026-11-30'));
    expect(headers(wb.getWorksheet('Por producto'))).toEqual([
      'Producto', 'Unidad', 'Mínimo', 'mar 24', 'mié 25', 'jue 26', 'vie 27', 'sáb 28', 'dom 29', 'lun 30',
    ]);
    // Products sorted by name: Croissant, Harina de fuerza, Tomate. Tomate on mar 24 (first day): 40.
    expect(wb.getWorksheet('Por producto').getCell('D4').value).toBe(40);
    // Croissant is blank on the days it was not counted.
    expect(wb.getWorksheet('Por producto').getCell('E2').value).toBeNull();
  });

  it('31 days: still one column per day; across two months the day headers include the month', async () => {
    const wb = await roundTrip(data('2026-10-31', '2026-11-30'));
    const h = headers(wb.getWorksheet('Por producto'));
    expect(h).toHaveLength(3 + 31);
    expect(h[3]).toBe('sáb 31 oct');
    expect(h[4]).toBe('dom 1 nov');
    expect(h[33]).toBe('lun 30 nov');
    expect(wb.getWorksheet('Resumen').getCell('B4').value).toBe('31 de 31 días');
  });

  it('32 days: one column per ISO week, then Media semanal and Stock al final', async () => {
    expect(exportMode('2026-10-30', '2026-11-30')).toBe('week');
    const wb = await roundTrip(data('2026-10-30', '2026-11-30'));
    const ws = wb.getWorksheet('Por producto');
    expect(String(ws.getCell('A1').value)).toMatch(/^Uso de cada semana/);
    expect(headers(ws, 2)).toEqual([
      'Producto', 'Unidad', 'Mínimo',
      'Semana 44, 26 oct a 1 nov', 'Semana 45, 2 a 8 nov', 'Semana 46, 9 a 15 nov', 'Semana 47, 16 a 22 nov',
      'Semana 48, 23 a 29 nov', 'Semana 49, 30 nov a 6 dic',
      'Media semanal', 'Stock al final',
    ]);
    // Tomate (row 5): 2 kg a day on the 6 falling days of each restock cycle = 12 kg a full week.
    expect(ws.getCell('F5').value).toBe(12);
    // Croissant, counted only on lunes: stock at the last count of the column, marked as such.
    expect(ws.getCell('A3').value).toBe('Croissant (stock contado)');
    expect(ws.views[0]).toMatchObject({ state: 'frozen', ySplit: 2 });
  });

  it('6 months: weeks; 7 months: one column per month', async () => {
    expect(exportMode('2026-06-01', '2026-11-30')).toBe('week');
    expect(exportMode('2026-05-01', '2026-11-30')).toBe('month');
    const six = await roundTrip(data('2026-06-01', '2026-11-30', '2026-10-01'));
    expect(headers(six.getWorksheet('Por producto'), 2)[3]).toBe('Semana 23, 1 a 7 jun');
    const seven = await roundTrip(data('2026-05-01', '2026-11-30', '2026-10-01'));
    const ws = seven.getWorksheet('Por producto');
    expect(headers(ws, 2)).toEqual([
      'Producto', 'Unidad', 'Mínimo', 'may 2026', 'jun 2026', 'jul 2026', 'ago 2026', 'sept 2026', 'oct 2026', 'nov 2026',
      'Media mensual', 'Stock al final',
    ]);
    // No counts before October: blank; Harina never drops: 0 use in November.
    expect(ws.getCell('D4').value).toBeNull();
    expect(ws.getCell('J4').value).toBe(0);
    expect(String(ws.getCell('A1').value)).toMatch(/^Uso de cada mes/);
  });

  it('an empty period gives a valid file with headers only', async () => {
    const empty = { ...data('2026-11-01', '2026-11-30'), sessions: [], series: new Map() };
    const wb = await roundTrip(empty);
    expect(wb.worksheets.map((w) => w.name)).toEqual(SHEET_NAMES);
    expect(wb.getWorksheet('Conteos').rowCount).toBe(1);
    expect(wb.getWorksheet('Incidencias').rowCount).toBe(1);
    expect(wb.getWorksheet('Resumen').getCell('B4').value).toBe('0 de 30 días');
  });

  it('preview counts what the file will hold', () => {
    const p = exportPreview(data('2026-11-01', '2026-11-30'));
    expect(p).toMatchObject({ fileName: 'Solana conteos 1 a 30 nov 2026.xlsx', mode: 'day', days: 30, counts: 30, sentDays: 30, products: 3, columns: 30 });
    // Tomate and Harina every day, Croissant on the 5 lunes.
    expect(p.rows).toBe(30 * 2 + 5);
  });

  it('week columns are clipped to the period', () => {
    const cols = periodColumns('2026-10-30', '2026-11-30', 'week');
    expect(cols[0]).toMatchObject({ from: '2026-10-30', to: '2026-11-01' });
    expect(cols[cols.length - 1]).toMatchObject({ from: '2026-11-30', to: '2026-11-30' });
  });
  it('two counts a day: Conteos names the turn, Por producto takes the night count', async () => {
    const d = data('2026-11-30', '2026-11-30', '2026-11-23');
    // lunes 30: a midday count (Tomate 20) before the night one (Tomate 40).
    d.sessions.push({ id: 'm-30', day: '2026-11-30', time: '15:47', sentAt: '2026-11-30T14:47:00.000Z', by: 'Jordi', turno: 'mediodia' });
    d.sessions.find((x) => x.id === 's-2026-11-30').turno = 'noche';
    const tomate = d.series.get('t');
    tomate.splice(tomate.length - 1, 0, { day: '2026-11-30', qty: 20, sessionId: 'm-30', turno: 'mediodia' });
    tomate[tomate.length - 1].turno = 'noche';
    const wb = await roundTrip(d);
    const rows = wb.getWorksheet('Conteos').getSheetValues().slice(2).map((r) => r.slice(1));
    const tomateRows = rows.filter((r) => r[6] === 'Tomate');
    expect(tomateRows.map((r) => [r[2], r[3]])).toEqual([
      ['21:52', 'Noche'],
      ['15:47', 'Mediodía'],
    ]);
    const porProducto = wb.getWorksheet('Por producto');
    const tomateRow = porProducto.getRows(2, porProducto.rowCount - 1).find((r) => r.getCell(1).value === 'Tomate');
    expect(tomateRow.getCell(4).value).toBe(40);
  });
});
