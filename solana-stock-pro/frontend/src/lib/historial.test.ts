import { describe, expect, it } from 'vitest';
import type { CountLine } from '../api/client';
import { corregido, estadoFila, filasResumen, momentoConteo, resumenConteo } from './historial';

const line = (p: Partial<CountLine> & { productId: string }): CountLine => ({ countedQty: 0, ...p });

describe('Historial helpers', () => {
  it('phone card line uses correct plurals', () => {
    expect(resumenConteo(71, 3)).toBe('71 productos, 3 en rotura');
    expect(resumenConteo(1, 0)).toBe('1 producto, 0 en rotura');
    expect(resumenConteo(1200, 1)).toBe('1.200 productos, 1 en rotura');
  });

  it('an abandoned count belongs to the day it was started', () => {
    const base = { startedAt: 'A', submittedAt: 'B', closedAt: 'C' };
    expect(momentoConteo({ ...base, status: 'abandonado' })).toBe('A');
    expect(momentoConteo({ ...base, status: 'cerrado' })).toBe('B');
    expect(momentoConteo({ startedAt: 'A', submittedAt: null, closedAt: 'C', status: 'cerrado' })).toBe('C');
  });

  it('corrected after a reopen or with corrections', () => {
    expect(corregido({ revision: 1, correctionCount: 0 })).toBe(false);
    expect(corregido({ revision: 2 })).toBe(true);
    expect(corregido({ revision: 1, correctionCount: 1 })).toBe(true);
  });

  it('status per row, "Sin mínimo" with neither a minimum nor a maximum', () => {
    expect(estadoFila({ countedQty: 2, minStock: 6 })).toBe('en_rotura');
    expect(estadoFila({ countedQty: 7, minStock: 6 })).toBe('casi_minimo');
    expect(estadoFila({ countedQty: 30, minStock: 6, maxStock: 25 })).toBe('encima_maximo');
    expect(estadoFila({ countedQty: 10, minStock: 6 })).toBe('ok');
    expect(estadoFila({ countedQty: 10, minStock: 0, maxStock: 20 })).toBe('ok');
    expect(estadoFila({ countedQty: 10, minStock: 0, maxStock: null })).toBe('sin_limites');
  });

  it('compulsory products first, each group in API order; abandoned keeps only saved ones', () => {
    const lines = [
      line({ productId: 'a', productName: 'Aceite', compulsory: false, reviewed: true }),
      line({ productId: 'b', productName: 'Burrata', compulsory: true, reviewed: false }),
      line({ productId: 'c', productName: 'Cebolla', compulsory: null, reviewed: true }),
      line({ productId: 'd', productName: 'Dátiles', compulsory: true, reviewed: true }),
    ];
    expect(filasResumen(lines).map((r) => r.productId)).toEqual(['b', 'd', 'a', 'c']);
    expect(filasResumen(lines, { soloGuardados: true }).map((r) => r.productId)).toEqual(['d', 'a', 'c']);
  });
});
