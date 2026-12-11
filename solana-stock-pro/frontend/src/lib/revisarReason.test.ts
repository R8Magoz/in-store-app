import { describe, expect, it } from 'vitest';
import { revisarReason } from './revisarReason';

const kg = (n: number) => `${String(n).replace('.', ',')} kg`;

describe('Revisar y enviar: Revisa estos productos', () => {
  it('Valor inusual comes first, with Antes', () => {
    expect(revisarReason({ lastCountedQty: 22, minStock: 2, maxStock: null }, 6, kg)?.text).toBe(
      'Valor inusual, antes 22 kg',
    );
  });

  it('En rotura names the minimum', () => {
    expect(revisarReason({ lastCountedQty: 2, minStock: 2, maxStock: null }, 1, kg)?.text).toBe('En rotura, mínimo 2 kg');
  });

  it('Por encima del máximo names the maximum', () => {
    expect(revisarReason({ lastCountedQty: 48, minStock: 10, maxStock: 50 }, 52, kg)?.text).toBe(
      'Por encima del máximo, 50 kg',
    );
  });

  it('a correct or nearly minimum value needs no second look', () => {
    expect(revisarReason({ lastCountedQty: 12, minStock: 6, maxStock: 28 }, 12, kg)).toBeNull();
    expect(revisarReason({ lastCountedQty: 9, minStock: 8, maxStock: 25 }, 9, kg)).toBeNull();
    expect(revisarReason({ lastCountedQty: null, minStock: 0, maxStock: null }, 4, kg)).toBeNull();
  });
});
