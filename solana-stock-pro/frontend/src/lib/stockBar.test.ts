import { describe, expect, it } from 'vitest';
import { barGeometry, statusText } from './stockBar';

const kg = (n: number) => `${String(n).replace('.', ',')} kg`;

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

describe('Conteo card status', () => {
  it('names the status and what is missing or left over', () => {
    expect(statusText(5.5, 8, 25, kg)).toEqual({ level: 'en_rotura', text: 'En rotura, faltan 2,5 kg' });
    expect(statusText(9, 8, 25, kg)).toEqual({ level: 'casi_minimo', text: 'Casi en el mínimo' });
    expect(statusText(14, 6, 28, kg)).toEqual({ level: 'ok', text: 'Correcto' });
    expect(statusText(28, 8, 25, kg)).toEqual({ level: 'encima_maximo', text: 'Por encima del máximo, sobran 3 kg' });
    expect(statusText(7.9, 8, null, kg).text).toBe('En rotura, faltan 0,1 kg');
  });
});
