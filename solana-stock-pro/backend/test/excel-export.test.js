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

  it('1 day: two sheets; Conteos is a log of counts, Por producto starts with Proveedor', async () => {
    const d = data('2026-11-30', '2026-11-30', '2026-11-23');
    d.sessions.find((x) => x.id === 's-2026-11-29').revision = 2;
    const wb = await roundTrip(d);
    expect(SHEET_NAMES).toEqual(['Conteos', 'Por producto']);
    expect(wb.worksheets.map((w) => w.name)).toEqual(SHEET_NAMES);
    const conteos = wb.getWorksheet('Conteos');
    expect(headers(conteos)).toEqual(['Fecha', 'Día', 'Hora', 'Turno', 'Contado por', 'Productos contados', 'En rotura', 'Corregido']);
    const rows = conteos.getSheetValues().slice(2).map((r) => r.slice(1));
    // One row per count of the period: lunes 30, with Croissant 0 (en rotura), Harina and Tomate.
    // Harina was corrected by Sergio in that count.
    expect(rows).toHaveLength(1);
    expect(rows[0][0]).toEqual(new Date(Date.UTC(2026, 10, 30)));
    expect(rows[0].slice(1)).toEqual(['lunes', '21:52', undefined, 'Laia', 3, 1, 'Sí']);
    expect(conteos.getCell('A2').numFmt).toBe('dd/mm/yyyy');
    expect(conteos.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    expect(conteos.autoFilter).toBeTruthy();
    const pp = wb.getWorksheet('Por producto');
    expect(headers(pp)).toEqual(['Proveedor', 'Producto', 'Unidad', 'Mínimo', 'lun 30']);
    const ppRows = pp.getSheetValues().slice(2).map((r) => r.slice(1, 3));
    expect(ppRows).toEqual([
      ['Distribuidor panadería', 'Croissant'],
      ['Sin proveedor', 'Harina de fuerza'],
      ['Asentador Mercabarna', 'Tomate'],
    ]);
    expect(pp.views[0]).toMatchObject({ state: 'frozen', xSplit: 2 });
  });

  it('Corregido: blank for a count never corrected, "Sí" after a correction', async () => {
    const d = data('2026-11-28', '2026-11-29', '2026-11-23');
    d.corrections = new Map();
    d.sessions.find((x) => x.id === 's-2026-11-28').revision = 2;
    const wb = await roundTrip(d);
    const rows = wb.getWorksheet('Conteos').getSheetValues().slice(2).map((r) => r.slice(1));
    // Newest first: domingo 29 (not corrected), then sábado 28 (corrected).
    expect(rows.map((r) => [r[1], r[7] ?? null])).toEqual([
      ['domingo', null],
      ['sábado', 'Sí'],
    ]);
    for (const ws of wb.worksheets) {
      ws.eachRow((r) => r.eachCell((c) => expect(c.value, `${ws.name} ${c.address}`).not.toBe('OK')));
    }
  });

  it('7 days: one column per day', async () => {
    const wb = await roundTrip(data('2026-11-24', '2026-11-30'));
    expect(headers(wb.getWorksheet('Por producto'))).toEqual([
      'Proveedor', 'Producto', 'Unidad', 'Mínimo', 'mar 24', 'mié 25', 'jue 26', 'vie 27', 'sáb 28', 'dom 29', 'lun 30',
    ]);
    // Products sorted by name: Croissant, Harina de fuerza, Tomate. Tomate on mar 24 (first day): 40.
    expect(wb.getWorksheet('Por producto').getCell('E4').value).toBe(40);
    // Croissant is blank on the days it was not counted.
    expect(wb.getWorksheet('Por producto').getCell('F2').value).toBeNull();
    // Conteos: one row per day of the period.
    expect(wb.getWorksheet('Conteos').rowCount).toBe(1 + 7);
  });

  it('31 days: still one column per day; across two months the day headers include the month', async () => {
    const wb = await roundTrip(data('2026-10-31', '2026-11-30'));
    const h = headers(wb.getWorksheet('Por producto'));
    expect(h).toHaveLength(4 + 31);
    expect(h[4]).toBe('sáb 31 oct');
    expect(h[5]).toBe('dom 1 nov');
    expect(h[34]).toBe('lun 30 nov');
    expect(wb.getWorksheet('Conteos').rowCount).toBe(1 + 31);
  });

  it('32 days: one column per ISO week, then Media semanal and Stock al final', async () => {
    expect(exportMode('2026-10-30', '2026-11-30')).toBe('week');
    const wb = await roundTrip(data('2026-10-30', '2026-11-30'));
    const ws = wb.getWorksheet('Por producto');
    expect(String(ws.getCell('A1').value)).toMatch(/^Uso de cada semana/);
    expect(headers(ws, 2)).toEqual([
      'Proveedor', 'Producto', 'Unidad', 'Mínimo',
      'Semana 44, 26 oct a 1 nov', 'Semana 45, 2 a 8 nov', 'Semana 46, 9 a 15 nov', 'Semana 47, 16 a 22 nov',
      'Semana 48, 23 a 29 nov', 'Semana 49, 30 nov a 6 dic',
      'Media semanal', 'Stock al final',
    ]);
    // Tomate (row 5): 2 kg a day on the 6 falling days of each restock cycle = 12 kg a full week.
    expect(ws.getCell('G5').value).toBe(12);
    // Croissant, counted only on lunes: stock at the last count of the column, marked as such.
    expect(ws.getCell('B3').value).toBe('Croissant (stock contado)');
    expect(ws.views[0]).toMatchObject({ state: 'frozen', ySplit: 2 });
  });

  it('6 months: weeks; 7 months: one column per month', async () => {
    expect(exportMode('2026-06-01', '2026-11-30')).toBe('week');
    expect(exportMode('2026-05-01', '2026-11-30')).toBe('month');
    const six = await roundTrip(data('2026-06-01', '2026-11-30', '2026-10-01'));
    expect(headers(six.getWorksheet('Por producto'), 2)[4]).toBe('Semana 23, 1 a 7 jun');
    const seven = await roundTrip(data('2026-05-01', '2026-11-30', '2026-10-01'));
    const ws = seven.getWorksheet('Por producto');
    expect(headers(ws, 2)).toEqual([
      'Proveedor', 'Producto', 'Unidad', 'Mínimo', 'may 2026', 'jun 2026', 'jul 2026', 'ago 2026', 'sept 2026', 'oct 2026', 'nov 2026',
      'Media mensual', 'Stock al final',
    ]);
    // No counts before October: blank; Harina never drops: 0 use in November.
    expect(ws.getCell('E4').value).toBeNull();
    expect(ws.getCell('K4').value).toBe(0);
    expect(String(ws.getCell('A1').value)).toMatch(/^Uso de cada mes/);
  });

  it('an empty period gives a valid file with headers only', async () => {
    const empty = { ...data('2026-11-01', '2026-11-30'), sessions: [], series: new Map() };
    const wb = await roundTrip(empty);
    expect(wb.worksheets.map((w) => w.name)).toEqual(SHEET_NAMES);
    expect(wb.getWorksheet('Conteos').rowCount).toBe(1);
  });

  it('preview counts what the file will hold', () => {
    const p = exportPreview(data('2026-11-01', '2026-11-30'));
    expect(p).toEqual({
      desde: '2026-11-01',
      hasta: '2026-11-30',
      fileName: 'Solana conteos 1 a 30 nov 2026.xlsx',
      mode: 'day',
      days: 30,
      counts: 30,
      sentDays: 30,
      products: 3,
      columns: 30,
    });
  });

  it('week columns are clipped to the period', () => {
    const cols = periodColumns('2026-10-30', '2026-11-30', 'week');
    expect(cols[0]).toMatchObject({ from: '2026-10-30', to: '2026-11-01' });
    expect(cols[cols.length - 1]).toMatchObject({ from: '2026-11-30', to: '2026-11-30' });
  });
  it('two counts a day: Conteos names the turn, Por producto takes the night count', async () => {
    const d = data('2026-11-30', '2026-11-30', '2026-11-23');
    // lunes 30: a midday count (Tomate 20, Jordi) before the night one (Tomate 40).
    d.sessions.push({ id: 'm-30', day: '2026-11-30', time: '15:47', sentAt: '2026-11-30T14:47:00.000Z', by: 'Jordi', turno: 'mediodia' });
    d.sessions.find((x) => x.id === 's-2026-11-30').turno = 'noche';
    const tomate = d.series.get('t');
    tomate.splice(tomate.length - 1, 0, { day: '2026-11-30', qty: 20, sessionId: 'm-30', turno: 'mediodia' });
    tomate[tomate.length - 1].turno = 'noche';
    const wb = await roundTrip(d);
    const rows = wb.getWorksheet('Conteos').getSheetValues().slice(2).map((r) => r.slice(1));
    expect(rows.map((r) => [r[2], r[3], r[4], r[5]])).toEqual([
      ['21:52', 'Noche', 'Laia', 3],
      ['15:47', 'Mediodía', 'Jordi', 1],
    ]);
    const porProducto = wb.getWorksheet('Por producto');
    const tomateRow = porProducto.getRows(2, porProducto.rowCount - 1).find((r) => r.getCell(2).value === 'Tomate');
    expect(tomateRow.getCell(5).value).toBe(40);
  });
});
