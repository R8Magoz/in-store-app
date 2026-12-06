import { describe, expect, it } from 'vitest';
import { isMadridMailWindow } from '../../workers/email-cron/src/index.js';

describe('email-cron Madrid window', () => {
  it('is open at 07:00 Madrid and closed at 06:59 / 23:00', () => {
    // 2026-12-06 is Sunday; Madrid = UTC+1
    expect(isMadridMailWindow(new Date('2026-12-06T06:00:00.000Z'))).toBe(true); // 07:00
    expect(isMadridMailWindow(new Date('2026-12-06T05:59:00.000Z'))).toBe(false); // 06:59
    expect(isMadridMailWindow(new Date('2026-12-06T21:59:00.000Z'))).toBe(true); // 22:59
    expect(isMadridMailWindow(new Date('2026-12-06T22:00:00.000Z'))).toBe(false); // 23:00
  });
});
