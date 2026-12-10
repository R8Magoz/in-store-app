import { describe, expect, it } from 'vitest';
import { CASI_MINIMO_MARGIN, stockLevel } from './stockLevel';

describe('stockLevel (minimum 10, maximum 20)', () => {
  const s = (q: number) => stockLevel(q, 10, 20);
  it('0 is En rotura', () => expect(s(0)).toBe('en_rotura'));
  it('just below the minimum is En rotura', () => expect(s(9.9)).toBe('en_rotura'));
  it('exactly at the minimum is Casi en el mínimo', () => expect(s(10)).toBe('casi_minimo'));
  it('at minimum + 20 % is Casi en el mínimo', () => {
    expect(CASI_MINIMO_MARGIN).toBe(0.2);
    expect(s(12)).toBe('casi_minimo');
  });
  it('just above minimum + 20 % is OK', () => expect(s(12.1)).toBe('ok'));
  it('at the maximum is OK, above it is Por encima del máximo', () => {
    expect(s(20)).toBe('ok');
    expect(s(20.1)).toBe('encima_maximo');
    expect(s(25)).toBe('encima_maximo');
  });
});

describe('stockLevel without a minimum or a maximum', () => {
  it('no minimum: never En rotura or Casi en el mínimo', () => {
    expect(stockLevel(0, 0)).toBe('ok');
    expect(stockLevel(0, 0, 5)).toBe('ok');
    expect(stockLevel(6, 0, 5)).toBe('encima_maximo');
  });
  it('no maximum: never Por encima del máximo', () => {
    expect(stockLevel(1000, 10)).toBe('ok');
    expect(stockLevel(1000, 10, null)).toBe('ok');
    expect(stockLevel(11, 10, null)).toBe('casi_minimo');
  });
});
