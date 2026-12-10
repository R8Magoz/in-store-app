import { describe, expect, it } from 'vitest';
import {
  countEmailDueAt,
  defaultTimes,
  isCountEmailDue,
  isNoCountEmailDue,
  isValidTime,
  madridWallTimeToUtc,
  normaliseTimes,
} from '../src/services/dailyEmailSchedule.js';

// Fixed Madrid clocks. Winter is UTC+1, summer UTC+2.
// 2026-12-10 is a jueves (4). 2026-03-29 and 2026-10-25 are the clock-change Sundays.
const on = (overrides = {}) => ({ enabled: true, times: { ...defaultTimes(), ...overrides } });
const iso = (s) => new Date(s);

describe('Madrid wall clock', () => {
  it('converts 22:00 Madrid in winter, summer and on both clock-change days', () => {
    expect(madridWallTimeToUtc('2026-12-10', '22:00').toISOString()).toBe('2026-12-10T21:00:00.000Z');
    expect(madridWallTimeToUtc('2026-03-28', '22:00').toISOString()).toBe('2026-03-28T21:00:00.000Z');
    expect(madridWallTimeToUtc('2026-03-29', '22:00').toISOString()).toBe('2026-03-29T20:00:00.000Z');
    expect(madridWallTimeToUtc('2026-10-24', '22:00').toISOString()).toBe('2026-10-24T20:00:00.000Z');
    expect(madridWallTimeToUtc('2026-10-25', '22:00').toISOString()).toBe('2026-10-25T21:00:00.000Z');
  });
});

describe('count email send time', () => {
  it('before the time: goes out at the time', () => {
    const session = { startedAt: iso('2026-12-10T19:00:00Z'), submittedAt: iso('2026-12-10T20:48:00Z'), correction: false };
    const { dueAt, reason } = countEmailDueAt(on(), session);
    expect(reason).toBe('a_la_hora');
    expect(dueAt.toISOString()).toBe('2026-12-10T21:00:00.000Z'); // 22:00 Madrid
    expect(isCountEmailDue(on(), session, iso('2026-12-10T20:59:00Z'))).toBe(false);
    expect(isCountEmailDue(on(), session, iso('2026-12-10T21:00:00Z'))).toBe(true);
  });

  it('exactly at the time counts as before', () => {
    const session = { startedAt: iso('2026-12-10T19:00:00Z'), submittedAt: iso('2026-12-10T21:00:00Z'), correction: false };
    expect(countEmailDueAt(on(), session).dueAt.toISOString()).toBe('2026-12-10T21:00:00.000Z');
  });

  it('after the time: 15 minutes after the count was sent', () => {
    const session = { startedAt: iso('2026-12-10T20:30:00Z'), submittedAt: iso('2026-12-10T21:12:00Z'), correction: false };
    const { dueAt, reason } = countEmailDueAt(on(), session);
    expect(reason).toBe('tarde');
    expect(dueAt.toISOString()).toBe('2026-12-10T21:27:00.000Z'); // 22:27 Madrid
  });

  it('a correction: 15 minutes after the correction, whatever the time', () => {
    const session = { startedAt: iso('2026-12-10T19:00:00Z'), submittedAt: iso('2026-12-10T21:55:00Z'), correction: true };
    const { dueAt, reason } = countEmailDueAt(on(), session);
    expect(reason).toBe('correccion');
    expect(dueAt.toISOString()).toBe('2026-12-10T22:10:00.000Z');
  });

  it('Sin email day: nothing', () => {
    const session = { startedAt: iso('2026-12-10T19:00:00Z'), submittedAt: iso('2026-12-10T20:00:00Z'), correction: false };
    const settings = on({ 4: null });
    expect(countEmailDueAt(settings, session)).toEqual({ dueAt: null, reason: 'sin_email' });
    expect(isCountEmailDue(settings, session, iso('2026-12-11T09:00:00Z'))).toBe(false);
  });

  it('switch off: nothing, not even corrections', () => {
    const settings = { enabled: false, times: defaultTimes() };
    const session = { startedAt: iso('2026-12-10T19:00:00Z'), submittedAt: iso('2026-12-10T20:00:00Z'), correction: true };
    expect(countEmailDueAt(settings, session).dueAt).toBeNull();
  });

  it('late March clock change: 22:00 is 20:00 UTC that Sunday', () => {
    const session = { startedAt: iso('2026-03-29T17:00:00Z'), submittedAt: iso('2026-03-29T19:30:00Z'), correction: false };
    expect(countEmailDueAt(on(), session).dueAt.toISOString()).toBe('2026-03-29T20:00:00.000Z');
    // 20:30 UTC is 22:30 Madrid: after the time, so 15 minutes later.
    const late = { ...session, submittedAt: iso('2026-03-29T20:30:00Z') };
    expect(countEmailDueAt(on(), late)).toMatchObject({ reason: 'tarde' });
  });

  it('late October clock change: 22:00 is 21:00 UTC that Sunday', () => {
    const session = { startedAt: iso('2026-10-25T18:00:00Z'), submittedAt: iso('2026-10-25T20:30:00Z'), correction: false };
    // 20:30 UTC is 21:30 Madrid after the change: before the time.
    expect(countEmailDueAt(on(), session)).toMatchObject({ reason: 'a_la_hora' });
    expect(countEmailDueAt(on(), session).dueAt.toISOString()).toBe('2026-10-25T21:00:00.000Z');
  });

  it('a count belongs to the day it started on', () => {
    // Started jueves 23:40 Madrid, sent viernes 00:10: late for the jueves time.
    const session = { startedAt: iso('2026-12-10T22:40:00Z'), submittedAt: iso('2026-12-10T23:10:00Z'), correction: false };
    const { dueAt, reason } = countEmailDueAt(on({ 5: null }), session);
    expect(reason).toBe('tarde');
    expect(dueAt.toISOString()).toBe('2026-12-10T23:25:00.000Z');
  });
});

describe('"no count" email', () => {
  const now = iso('2026-12-10T21:05:00Z'); // jueves 22:05 Madrid

  it('no count closed by the time: due once the time has passed', () => {
    expect(isNoCountEmailDue(on(), { now, closedToday: [], alreadyLogged: false })).toBe(true);
    expect(isNoCountEmailDue(on(), { now: iso('2026-12-10T20:59:00Z'), closedToday: [], alreadyLogged: false })).toBe(false);
  });

  it('only once per day', () => {
    expect(isNoCountEmailDue(on(), { now, closedToday: [], alreadyLogged: true })).toBe(false);
  });

  it('a count closed before the time: no "no count" email', () => {
    const closedToday = [{ submittedAt: iso('2026-12-10T20:40:00Z') }];
    expect(isNoCountEmailDue(on(), { now, closedToday, alreadyLogged: false })).toBe(false);
  });

  it('a count closed only after the time still gets the "no count" email', () => {
    const closedToday = [{ submittedAt: iso('2026-12-10T21:02:00Z') }];
    expect(isNoCountEmailDue(on(), { now, closedToday, alreadyLogged: false })).toBe(true);
  });

  it('Sin email day or switch off: nothing', () => {
    expect(isNoCountEmailDue(on({ 4: null }), { now, closedToday: [], alreadyLogged: false })).toBe(false);
    expect(isNoCountEmailDue({ enabled: false, times: defaultTimes() }, { now, closedToday: [], alreadyLogged: false })).toBe(false);
  });
});

describe('times validation', () => {
  it('accepts 15-minute steps and Sin email; refuses anything else', () => {
    expect(isValidTime('00:00')).toBe(true);
    expect(isValidTime('23:45')).toBe(true);
    expect(isValidTime('22:10')).toBe(false);
    expect(isValidTime('24:00')).toBe(false);
    expect(isValidTime('9:00')).toBe(false);
    expect(normaliseTimes({ ...defaultTimes(), 7: null })).toMatchObject({ 7: null });
    expect(normaliseTimes({ ...defaultTimes(), 7: '' })).toMatchObject({ 7: null });
    const missing = defaultTimes();
    delete missing['3'];
    expect(normaliseTimes(missing)).toBeNull();
    expect(normaliseTimes({ ...defaultTimes(), 8: '22:00' })).toBeNull();
    expect(normaliseTimes({ ...defaultTimes(), 1: '22:07' })).toBeNull();
  });
});
