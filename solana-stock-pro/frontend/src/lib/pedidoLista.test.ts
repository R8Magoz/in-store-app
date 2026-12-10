import { describe, expect, it } from 'vitest';
import {
  formatPackPhrase,
  formatResumenLine,
  formatSupplierOrderMessage,
  parsePurchaseFormat,
  type PedidoLine,
} from './pedidoLista';

const harina: PedidoLine = {
  productName: 'Harina de fuerza',
  unitAbrev: 'kg',
  registrado: 8,
  minStock: 10,
  shortfallBase: 2,
  pedir: 1,
  purchaseFormat: 'Saco 25 kg',
  conversionToBase: 25,
};

const huevos: PedidoLine = {
  productName: 'Huevos',
  unitAbrev: 'ud',
  registrado: 6,
  minStock: 10,
  shortfallBase: 4,
  pedir: 1,
  purchaseFormat: 'Bandeja 30 ud',
  conversionToBase: 30,
};

const levadura: PedidoLine = {
  productName: 'Levadura fresca',
  unitAbrev: 'kg',
  registrado: 6,
  minStock: 10,
  shortfallBase: 4,
  pedir: 8,
  purchaseFormat: 'Bloque 500 g',
  conversionToBase: 0.5,
};

describe('pedidoLista', () => {
  it('parses purchase format noun and size', () => {
    expect(parsePurchaseFormat('Saco 25 kg')).toEqual({ noun: 'saco', size: '25 kg' });
    expect(parsePurchaseFormat('Bandeja 30 ud')).toEqual({ noun: 'bandeja', size: '30 ud' });
  });

  it('formats on-screen resumen line with base shortfall and pack to order', () => {
    expect(formatResumenLine(harina)).toBe(
      'Registrado 8 kg · Mínimo 10 kg · Faltan 2 kg · Pedir 1 saco (25 kg)',
    );
  });

  it('formats supplier-facing pack phrases without internal stock', () => {
    expect(formatPackPhrase(harina)).toBe('1 saco de 25 kg de harina de fuerza');
    expect(formatPackPhrase(huevos)).toBe('1 bandeja de 30 huevos');
    expect(formatPackPhrase(levadura)).toBe('8 bloques de 500 g de levadura fresca');
  });

  it('builds Copiar lista supplier message', () => {
    const text = formatSupplierOrderMessage('Solana (Vilanova)', [harina, huevos, levadura]);
    expect(text).toBe(
      'Hola, pedido de Solana (Vilanova): • 1 saco de 25 kg de harina de fuerza • 1 bandeja de 30 huevos • 8 bloques de 500 g de levadura fresca. Gracias.',
    );
  });
});
