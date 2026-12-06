import { describe, expect, it } from 'vitest';
import { isMadridSummarySunday } from '../src/services/notifications.js';
import { isProductDueToday, madridWeekday } from '../src/services/stock.js';

describe('Europe/Madrid count day', () => {
  it('at 00:30 Madrid uses the Madrid calendar weekday, not UTC', () => {
    // sábado 5 de diciembre de 2026, 00:30 Europe/Madrid (CET = UTC+1)
    const at = new Date('2026-12-04T23:30:00.000Z');
    expect(madridWeekday(at)).toBe(6); // Saturday in Madrid

    // Same instant is still Friday in UTC — weekday must not follow UTC.
    expect(at.getUTCDay()).toBe(5);

    expect(
      isProductDueToday({ countFrequency: 'weekly', countWeekday: 6 }, madridWeekday(at)),
    ).toBe(true);
    expect(
      isProductDueToday({ countFrequency: 'weekly', countWeekday: 5 }, madridWeekday(at)),
    ).toBe(false);
    expect(isProductDueToday({ countFrequency: 'daily' }, madridWeekday(at))).toBe(true);
  });

  it('full email summary is fixed on Sunday Madrid', () => {
    expect(isMadridSummarySunday(new Date('2026-12-05T23:30:00.000Z'))).toBe(true);
    expect(isMadridSummarySunday(new Date('2026-12-04T23:30:00.000Z'))).toBe(false);
  });
});
