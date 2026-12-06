import { describe, expect, it } from 'vitest';
import { defaultExportRange, fechaOperativa, madridDayKey } from './fechaOperativa';

describe('fechaOperativa', () => {
  it('formats in Europe/Madrid lowercase Spanish', () => {
    // 2026-12-06T22:24:41Z → still 6 Dec in Madrid (UTC+1)
    const label = fechaOperativa('2026-12-06T22:24:41.196Z');
    expect(label).toMatch(/^domingo/);
    expect(label).toMatch(/6/);
    expect(label).toMatch(/diciembre/);
    expect(label).toMatch(/2026/);
    expect(label).toBe(label.toLowerCase());
  });

  it('madridDayKey is stable for a known instant', () => {
    expect(madridDayKey('2026-12-06T22:24:41.196Z')).toBe('2026-12-06');
  });

  it('defaultExportRange is 30 inclusive Madrid days', () => {
    const { desde, hasta } = defaultExportRange(new Date('2026-12-06T12:00:00Z'));
    expect(hasta).toBe('2026-12-06');
    expect(desde).toBe('2026-11-07');
  });
});
