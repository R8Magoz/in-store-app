import { describe, expect, it } from 'vitest';
import { headerDate, msToNextMinute } from './headerDate';

describe('headerDate', () => {
  it('reads the Madrid day and time', () => {
    // 21:48 UTC on Friday 11 December 2026 is 22:48 in Madrid (CET).
    expect(headerDate(new Date('2026-12-11T21:48:30Z'))).toEqual({ long: 'Viernes 11 dic, 22:48', short: 'Vie 11 dic', tiny: '11 dic' });
    // 22:30 UTC on Saturday 4 July is already Sunday 5 July in Madrid (CEST).
    expect(headerDate(new Date('2026-07-04T22:30:00Z'))).toEqual({ long: 'Domingo 5 jul, 00:30', short: 'Dom 5 jul', tiny: '5 jul' });
    expect(headerDate(new Date('2026-09-16T07:05:00Z')).long).toBe('Miércoles 16 sep, 09:05');
  });

  it('turns over on the minute', () => {
    expect(msToNextMinute(new Date('2026-12-11T21:48:30Z'))).toBe(30_000);
  });
});
