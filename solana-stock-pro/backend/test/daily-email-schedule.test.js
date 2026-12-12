import { describe, expect, it } from 'vitest';
import {
  countEmailDueAt,
  currentSlot,
  defaultSlots,
  isCountEmailDue,
  isNoCountAtSlot,
  isValidTime,
  lastSlotForDay,
  madridWallTimeToUtc,
  normaliseSlots,
  slotSends,
  slotsFromTimes,
} from '../src/services/dailyEmailSchedule.js';

// Fixed Madrid clocks. Winter is UTC+1, summer UTC+2.
// 2026-12-10 is a jueves (4). 2026-03-29 and 2026-10-25 are the clock-change Sundays.
const on = (overrides = {}) => ({ enabled: true, slots: { ...defaultSlots(), ...overrides } });
const iso = (s) => new Date(s);
// Jueves 10 with four send times: 06:00, 08:00, 10:00 and 16:00 Madrid (05, 07, 09, 15 UTC).
const four = { ...defaultSlots(), 4: ['06:00', '08:00', '10:00', '16:00'] };

describe('Madrid wall clock', () => {
  it('converts 22:00 Madrid in winter, summer and on both clock-change days', () => {
    expect(madridWallTimeToUtc('2026-12-10', '22:00').toISOString()).toBe('2026-12-10T21:00:00.000Z');
    expect(madridWallTimeToUtc('2026-03-28', '22:00').toISOString()).toBe('2026-03-28T21:00:00.000Z');
    expect(madridWallTimeToUtc('2026-03-29', '22:00').toISOString()).toBe('2026-03-29T20:00:00.000Z');
    expect(madridWallTimeToUtc('2026-10-24', '22:00').toISOString()).toBe('2026-10-24T20:00:00.000Z');
    expect(madridWallTimeToUtc('2026-10-25', '22:00').toISOString()).toBe('2026-10-25T21:00:00.000Z');
  });
});

describe('the current send time (slot)', () => {
  it('is the latest send time that has passed today, with first and last flags', () => {
    expect(currentSlot(four, iso('2026-12-10T04:59:00Z'))?.day).not.toBe('2026-12-10');
    expect(currentSlot(four, iso('2026-12-10T05:00:00Z'))).toEqual({
      slotAt: iso('2026-12-10T05:00:00Z'),
      day: '2026-12-10',
      isFirst: true,
      isLast: false,
    });
    expect(currentSlot(four, iso('2026-12-10T09:20:00Z'))).toMatchObject({ slotAt: iso('2026-12-10T09:00:00Z'), isFirst: false, isLast: false });
    expect(currentSlot(four, iso('2026-12-10T22:30:00Z'))).toMatchObject({ slotAt: iso('2026-12-10T15:00:00Z'), isFirst: false, isLast: true });
  });

  it('a send time missed during an outage is not sent late: only the latest one', () => {
    // At 12:00 Madrid the 06:00 and 08:00 slots were missed: the cron handles 10:00 only.
    expect(currentSlot(four, iso('2026-12-10T11:00:00Z'))?.slotAt).toEqual(iso('2026-12-10T09:00:00Z'));
  });

  it("yesterday's last send time, up to 60 minutes after it", () => {
    const late = { ...defaultSlots(), 3: ['23:45'], 4: ['22:00'] };
    expect(currentSlot(late, iso('2026-12-09T23:30:00Z'))).toMatchObject({ day: '2026-12-09', isLast: true });
    expect(currentSlot(late, iso('2026-12-09T23:46:00Z'))).toBeNull();
  });

  it('uses the Madrid clock on the clock-change days', () => {
    const s = { ...defaultSlots(), 7: ['06:00', '22:00'] };
    expect(currentSlot(s, iso('2026-03-29T20:00:00Z'))).toMatchObject({ day: '2026-03-29', isLast: true });
    expect(currentSlot(s, iso('2026-10-25T21:00:00Z'))).toMatchObject({ day: '2026-10-25', isLast: true });
  });

  it('Sin email day: no slot', () => {
    const none = { ...defaultSlots(), 4: [], 3: [] };
    expect(currentSlot(none, iso('2026-12-10T22:00:00Z'))).toBeNull();
    expect(lastSlotForDay(none, '2026-12-10')).toBeNull();
  });
});

describe('no identical emails: "Sin cambios"', () => {
  const count = { id: 'a', revision: 1 };
  it('the first send time of the day always sends', () => {
    expect(slotSends({ isFirst: true, latest: count, previous: { sessionId: 'a', revision: 1 } })).toBe(true);
  });

  it('a later send time with nothing new since the previous email of that day sends nothing', () => {
    expect(slotSends({ isFirst: false, latest: count, previous: { sessionId: 'a', revision: 1 } })).toBe(false);
  });

  it('a new count or a correction sends', () => {
    expect(slotSends({ isFirst: false, latest: { id: 'b', revision: 1 }, previous: { sessionId: 'a', revision: 1 } })).toBe(true);
    expect(slotSends({ isFirst: false, latest: { id: 'a', revision: 2 }, previous: { sessionId: 'a', revision: 1 } })).toBe(true);
  });

  it('no previous email that day sends; no count at all sends nothing', () => {
    expect(slotSends({ isFirst: false, latest: count, previous: null })).toBe(true);
    expect(slotSends({ isFirst: true, latest: null, previous: null })).toBe(false);
  });
});

describe('"no se ha enviado el conteo" at the last send time', () => {
  const slotAt = iso('2026-12-10T21:00:00Z');
  it('no night count (or only count) sent by the last send time', () => {
    expect(isNoCountAtSlot(slotAt, [])).toBe(true);
    expect(isNoCountAtSlot(slotAt, [{ submittedAt: '2026-12-10T14:47:00Z', turno: 'mediodia' }])).toBe(true);
    expect(isNoCountAtSlot(slotAt, [{ submittedAt: '2026-12-10T21:12:00Z', turno: null }])).toBe(true);
  });

  it('the night count, or the only count, sent in time', () => {
    expect(isNoCountAtSlot(slotAt, [{ submittedAt: '2026-12-10T20:48:00Z', turno: 'noche' }])).toBe(false);
    expect(isNoCountAtSlot(slotAt, [{ submittedAt: '2026-12-10T20:48:00Z', turno: null }])).toBe(false);
  });
});

describe('a count with its own email', () => {
  it('sent by the last send time: the slot email carries it', () => {
    const session = { startedAt: iso('2026-12-10T19:00:00Z'), submittedAt: iso('2026-12-10T20:48:00Z'), correction: false };
    expect(countEmailDueAt(on(), session)).toEqual({ dueAt: null, reason: 'en_hora' });
  });

  it('sent after the last send time: 15 minutes after it was sent', () => {
    const session = { startedAt: iso('2026-12-10T19:00:00Z'), submittedAt: iso('2026-12-10T21:12:00Z'), correction: false };
    expect(countEmailDueAt(on(), session)).toEqual({ dueAt: iso('2026-12-10T21:27:00Z'), reason: 'tarde' });
    expect(isCountEmailDue(on(), session, iso('2026-12-10T21:26:00Z'))).toBe(false);
    expect(isCountEmailDue(on(), session, iso('2026-12-10T21:27:00Z'))).toBe(true);
  });

  it('several send times: only after the last one is it late', () => {
    const session = { startedAt: iso('2026-12-10T08:00:00Z'), submittedAt: iso('2026-12-10T12:00:00Z'), correction: false };
    expect(countEmailDueAt({ enabled: true, slots: four }, session).reason).toBe('en_hora');
  });

  it('a correction: 15 minutes after the correction, whatever the time', () => {
    const session = { startedAt: iso('2026-12-10T19:00:00Z'), submittedAt: iso('2026-12-10T22:30:00Z'), correction: true };
    expect(countEmailDueAt(on(), session)).toEqual({ dueAt: iso('2026-12-10T22:45:00Z'), reason: 'correccion' });
  });

  it('Sin email day or switch off: nothing', () => {
    const session = { startedAt: iso('2026-12-10T19:00:00Z'), submittedAt: iso('2026-12-10T21:12:00Z'), correction: false };
    expect(countEmailDueAt(on({ 4: [] }), session).dueAt).toBeNull();
    expect(countEmailDueAt({ enabled: false, slots: defaultSlots() }, { ...session, correction: true }).dueAt).toBeNull();
  });

  it('a count belongs to the day it started on', () => {
    // Started jueves 23:50 Madrid, sent viernes 00:20: jueves's 22:00 has passed, so it is late.
    const session = { startedAt: iso('2026-12-10T22:50:00Z'), submittedAt: iso('2026-12-10T23:20:00Z'), correction: false };
    expect(countEmailDueAt(on(), session).reason).toBe('tarde');
  });
});

describe('send times validation', () => {
  it('accepts lists of 15-minute steps, sorts them, and refuses anything else', () => {
    expect(isValidTime('06:15')).toBe(true);
    expect(isValidTime('06:10')).toBe(false);
    const ok = normaliseSlots({ ...defaultSlots(), 1: ['16:00', '06:00', '08:00'], 7: [] });
    expect(ok['1']).toEqual(['06:00', '08:00', '16:00']);
    expect(ok['7']).toEqual([]);
    expect(normaliseSlots({ ...defaultSlots(), 1: ['06:00', '06:00'] })).toBeNull();
    expect(normaliseSlots({ ...defaultSlots(), 1: ['06:10'] })).toBeNull();
    expect(normaliseSlots({ 1: ['06:00'] })).toBeNull();
    expect(normaliseSlots({ ...defaultSlots(), 8: [] })).toBeNull();
    const many = Array.from({ length: 25 }, (_, i) => `${String(i % 24).padStart(2, '0')}:${i < 24 ? '00' : '15'}`);
    expect(normaliseSlots({ ...defaultSlots(), 1: many })).toBeNull();
    expect(normaliseSlots({ ...defaultSlots(), 1: many.slice(0, 24) })?.['1']).toHaveLength(24);
  });

  it('the old one time per day becomes one-item lists, "Sin email" an empty list', () => {
    expect(slotsFromTimes({ 1: '22:00', 2: null, 3: '06:15', 4: '22:00', 5: '22:00', 6: '22:00', 7: '' })).toEqual({
      1: ['22:00'], 2: [], 3: ['06:15'], 4: ['22:00'], 5: ['22:00'], 6: ['22:00'], 7: [],
    });
  });
});
