import { describe, expect, it } from 'vitest';
import { keepQtyTogether } from './qtyText';

describe('keepQtyTogether', () => {
  it('keeps each number with the word after it', () => {
    expect(keepQtyTogether('1 Caja de 30 ud')).toBe('1\u00a0Caja de 30\u00a0ud');
    expect(keepQtyTogether('25 Tarrinas de 500 g')).toBe('25\u00a0Tarrinas de 500\u00a0g');
    expect(keepQtyTogether('2,5 kg')).toBe('2,5\u00a0kg');
    expect(keepQtyTogether('5 kg')).toBe('5\u00a0kg');
  });
});
