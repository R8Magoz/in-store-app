import { describe, expect, it } from 'vitest';
import { barGeometry, cardValorInusual } from './stockBar';

describe('Conteo card bar', () => {
  it('scales to the maximum: 5,5 of Mín. 8 and Máx. 25 fills 22 %', () => {
    const g = barGeometry(5.5, 8, 25)!;
    expect(g.fillPct).toBeCloseTo(22, 5);
    expect(g.minPct).toBeCloseTo(32, 5);
    expect(g.maxPct).toBe(100);
    expect(g.level).toBe('en_rotura');
  });

  it('without a maximum scales to 1,5 × the minimum and has no Máx. tick', () => {
    const g = barGeometry(6, 8, null)!;
    expect(g.fillPct).toBeCloseTo(50, 5);
    expect(g.minPct).toBeCloseTo(66.667, 2);
    expect(g.maxPct).toBeNull();
  });

  it('clamps the fill to the track and has no bar without minimum or maximum', () => {
    expect(barGeometry(40, 8, 25)!.fillPct).toBe(100);
    expect(barGeometry(-1, 8, 25)!.fillPct).toBe(0);
    expect(barGeometry(5, 0, null)).toBeNull();
    expect(barGeometry(5, 0, 10)!.minPct).toBeNull();
  });
});

describe('Conteo card: Valor inusual', () => {
  it('flags a value below the minimum', () => {
    expect(cardValorInusual(6, 6, 8, 25)).toBe(true);
    expect(cardValorInusual(8, 8, 8, 25)).toBe(false);
  });

  it('flags a value above the maximum', () => {
    expect(cardValorInusual(26, 24, 8, 25)).toBe(true);
    expect(cardValorInusual(25, 24, 8, 25)).toBe(false);
  });

  it('flags more than 3 times up from Antes', () => {
    expect(cardValorInusual(31, 10, 0, null)).toBe(true);
    expect(cardValorInusual(30, 10, 0, null)).toBe(false);
  });

  it('flags more than 3 times down from Antes', () => {
    expect(cardValorInusual(3, 10, 0, null)).toBe(true);
    expect(cardValorInusual(4, 10, 0, null)).toBe(false);
  });

  it('without Antes only the minimum and the maximum apply', () => {
    expect(cardValorInusual(500, null, 8, null)).toBe(false);
    expect(cardValorInusual(12, undefined, 8, 25)).toBe(false);
    expect(cardValorInusual(2, null, 8, 25)).toBe(true);
    expect(cardValorInusual(0, null, 0, null)).toBe(false);
  });
});
