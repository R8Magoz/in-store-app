import { describe, expect, it } from 'vitest';
import {
  defaultExportRange,
  diaYNumero,
  fechaOperativa,
  fechaOperativaConHora,
  formatExportDay,
  formatExportRangeSummary,
  horaOperativa,
  madridDayKey,
} from './fechaOperativa';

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

  it('includes Madrid time on list cards', () => {
    const withTime = fechaOperativaConHora('2026-12-06T22:24:41.196Z');
    expect(withTime).toMatch(/, \d{2}:\d{2}$/);
    expect(withTime).not.toMatch(/\u00b7/);
    expect(horaOperativa('2026-12-06T22:24:41.196Z')).toBe('23:24');
    expect(withTime).toContain('23:24');
  });

  it('madridDayKey is stable for a known instant', () => {
    expect(madridDayKey('2026-12-06T22:24:41.196Z')).toBe('2026-12-06');
  });

  it('defaultExportRange is 30 inclusive Madrid days', () => {
    const { desde, hasta } = defaultExportRange(new Date('2026-12-06T12:00:00Z'));
    expect(hasta).toBe('2026-12-06');
    expect(desde).toBe('2026-11-07');
  });

  it('formats export range summary in short Spanish', () => {
    expect(formatExportDay('2026-11-07')).toMatch(/7\s+nov\s+2026/);
    expect(formatExportDay('2026-12-06')).toMatch(/6\s+dic\s+2026/);
    expect(formatExportRangeSummary('2026-11-07', '2026-12-06')).toBe(
      `del ${formatExportDay('2026-11-07')} al ${formatExportDay('2026-12-06')}`,
    );
  });
});

describe('diaYNumero', () => {
  it('reads "viernes 11" in Madrid time, also just after midnight', () => {
    expect(diaYNumero('2026-12-11T20:41:00Z')).toBe('viernes 11');
    expect(diaYNumero('2026-12-11T23:30:00Z')).toBe('sábado 12');
  });
});
