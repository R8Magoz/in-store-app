import { describe, expect, it } from 'vitest';
import { countStepOf, draftFromQty, fmtQty, ONE_DECIMAL_MESSAGE, parseCountInput, stepQty } from './conteoScope';

describe('stepQty with step 0.5', () => {
  const cases: [number | null, number, number][] = [
    // value, after +, after −
    [null, 0.5, 0],
    [0, 0.5, 0],
    [0.2, 0.5, 0],
    [0.5, 1, 0],
    [1.5, 2, 1],
  ];
  for (const [value, up, down] of cases) {
    it(`${value === null ? 'empty' : value}: + gives ${up}, − gives ${down}`, () => {
      expect(stepQty(value, 0.5, 1)).toBe(up);
      expect(stepQty(value, 0.5, -1)).toBe(down);
    });
  }
});

describe('stepQty with step 1', () => {
  it('0: + gives 1, − stays at 0', () => {
    expect(stepQty(0, 1, 1)).toBe(1);
    expect(stepQty(0, 1, -1)).toBe(0);
  });
  it('3: + gives 4, − gives 2', () => {
    expect(stepQty(3, 1, 1)).toBe(4);
    expect(stepQty(3, 1, -1)).toBe(2);
  });
  it('a typed 0.5 (half a bottle) snaps to 1 and 0', () => {
    expect(stepQty(0.5, 1, 1)).toBe(1);
    expect(stepQty(0.5, 1, -1)).toBe(0);
  });
});

describe('stepQty is never negative', () => {
  it('for every start value and step', () => {
    for (const step of [0.5, 1]) {
      for (const v of [null, 0, 0.1, 0.2, 0.4, 0.5, 0.9, 1]) {
        expect(stepQty(v, step, -1)).toBeGreaterThanOrEqual(0);
        expect(stepQty(stepQty(v, step, -1), step, -1)).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe('countStepOf', () => {
  it('uses 0.5 only when the unit says so', () => {
    expect(countStepOf({ unitCountStep: 0.5 })).toBe(0.5);
    expect(countStepOf({ unitCountStep: 1 })).toBe(1);
    expect(countStepOf({})).toBe(1);
  });
});

describe('parseCountInput', () => {
  it('accepts one decimal with a comma or a point', () => {
    expect(parseCountInput('0,3')).toEqual({ value: 0.3 });
    expect(parseCountInput('1.7')).toEqual({ value: 1.7 });
    expect(parseCountInput('0,5')).toEqual({ value: 0.5 });
    expect(parseCountInput('12')).toEqual({ value: 12 });
    expect(parseCountInput(',5')).toEqual({ value: 0.5 });
  });
  it('refuses a second decimal with the inline message', () => {
    expect(parseCountInput('1,25')).toEqual({ error: ONE_DECIMAL_MESSAGE });
    expect(parseCountInput('0.125')).toEqual({ error: ONE_DECIMAL_MESSAGE });
  });
  it('refuses empty, negative and non-numbers', () => {
    expect(parseCountInput('')).toEqual({ error: 'Introduce un número' });
    expect(parseCountInput('-1')).toEqual({ error: 'Introduce un número positivo' });
    expect(parseCountInput('abc')).toEqual({ error: 'Introduce un número positivo' });
  });
});

describe('display', () => {
  it('uses a decimal comma and no trailing zeros', () => {
    expect(fmtQty(0.5)).toBe('0,5');
    expect(fmtQty(2)).toBe('2');
    expect(draftFromQty(1.5)).toBe('1,5');
    expect(draftFromQty(12000)).toBe('12000');
  });
});
