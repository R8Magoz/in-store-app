import { describe, expect, it } from 'vitest';
import type { ExportPreview } from '../api/client';
import { fileLines, fmtCount, presetRange } from './exportar';

const thursday = new Date('2026-12-10T21:00:00Z'); // jueves 10 de diciembre, Madrid

describe('Exportar a Excel', () => {
  it('presets: today, the last complete week and the last complete month', () => {
    expect(presetRange('dia', thursday)).toEqual({ desde: '2026-12-10', hasta: '2026-12-10' });
    expect(presetRange('semana', thursday)).toEqual({ desde: '2026-11-30', hasta: '2026-12-06' });
    expect(presetRange('mes', thursday)).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' });
    expect(presetRange('mes', new Date('2027-01-05T10:00:00Z'))).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' });
  });

  it('describes the file with the real counts', () => {
    const p: ExportPreview = {
      desde: '2026-11-01', hasta: '2026-11-30', fileName: 'x', mode: 'day', days: 30,
      counts: 29, sentDays: 29, rows: 2088, products: 72, columns: 30, incidencias: 1,
    };
    const lines = fileLines(p);
    expect(lines[1].text).toBe('una fila por producto y conteo, 29 conteos y 2.088 filas.');
    expect(lines[0].text).toContain('1 incidencia');
    expect(lines[2].strong).toBe('día');
    expect(fileLines({ ...p, mode: 'week' })[2].strong).toBe('semana');
    expect(fmtCount(1)).toBe('1');
  });
});
