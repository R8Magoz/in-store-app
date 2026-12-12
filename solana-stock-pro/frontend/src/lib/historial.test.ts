import { describe, expect, it } from 'vitest';
import type { CountLine } from '../api/client';
import { corregido, estadoFila, filasResumen, momentoConteo, plural } from './historial';

const line = (p: Partial<CountLine> & { productId: string }): CountLine => ({ countedQty: 0, ...p });

describe('Historial helpers', () => {
  it('phone card count uses correct plurals', () => {
    expect(plural(71, 'producto', 'productos')).toBe('71 productos');
    expect(plural(1, 'producto', 'productos')).toBe('1 producto');
    expect(plural(1200, 'producto', 'productos')).toBe('1.200 productos');
  });

  it('first send time; an abandoned count belongs to the time it was started', () => {
    const base = { startedAt: 'A', submittedAt: 'B', closedAt: 'C' };
    expect(momentoConteo({ ...base, status: 'abandonado' })).toBe('A');
    expect(momentoConteo({ ...base, status: 'cerrado' })).toBe('B');
    expect(momentoConteo({ startedAt: 'A', submittedAt: null, closedAt: 'C', status: 'cerrado' })).toBe('C');
    // A corrected count keeps the time it was first sent.
    expect(momentoConteo({ ...base, firstSubmittedAt: 'F', status: 'cerrado' })).toBe('F');
  });

  it('corrected after a reopen or with corrections', () => {
    expect(corregido({ revision: 1, correctionCount: 0 })).toBe(false);
    expect(corregido({ revision: 2 })).toBe(true);
    expect(corregido({ revision: 1, correctionCount: 1 })).toBe(true);
  });

  it('status per row, none with neither a minimum nor a maximum', () => {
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
