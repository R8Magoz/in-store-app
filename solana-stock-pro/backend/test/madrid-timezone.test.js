import { describe, expect, it } from 'vitest';
import { isMadridSummarySunday } from '../src/services/notifications.js';
import { isCompulsoryOn, madridIsoWeekday, madridWeekday } from '../src/services/stock.js';

describe('Europe/Madrid count day', () => {
  it('at 00:30 Madrid uses the Madrid calendar weekday, not UTC', () => {
    // sábado 5 de diciembre de 2026, 00:30 Europe/Madrid (CET = UTC+1)
    const at = new Date('2026-12-04T23:30:00.000Z');
    expect(madridWeekday(at)).toBe(6); // Saturday in Madrid

    // Same instant is still Friday in UTC — weekday must not follow UTC.
    expect(at.getUTCDay()).toBe(5);

    // ISO weekday for compulsory days: sábado = 6 (lunes = 1 ... domingo = 7).
    expect(madridIsoWeekday(at)).toBe(6);
    expect(isCompulsoryOn({ compulsoryDays: [6] }, madridIsoWeekday(at))).toBe(true);
    expect(isCompulsoryOn({ compulsoryDays: [5] }, madridIsoWeekday(at))).toBe(false);
    expect(isCompulsoryOn({ compulsoryDays: [1, 2, 3, 4, 5, 6, 7] }, madridIsoWeekday(at))).toBe(true);
    expect(isCompulsoryOn({ compulsoryDays: [] }, madridIsoWeekday(at))).toBe(false);
  });

  it('domingo is ISO 7 and 23:30 Madrid stays on the same day', () => {
    // domingo 6 de diciembre de 2026, 23:30 Europe/Madrid = 22:30 UTC
    expect(madridIsoWeekday(new Date('2026-12-06T22:30:00.000Z'))).toBe(7);
    // lunes 7 de diciembre, 00:30 Madrid = domingo 23:30 UTC
    expect(madridIsoWeekday(new Date('2026-12-06T23:30:00.000Z'))).toBe(1);
  });

  it('full email summary is fixed on Sunday Madrid', () => {
    expect(isMadridSummarySunday(new Date('2026-12-05T23:30:00.000Z'))).toBe(true);
    expect(isMadridSummarySunday(new Date('2026-12-04T23:30:00.000Z'))).toBe(false);
  });
});
