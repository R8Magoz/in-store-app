import { describe, expect, it } from 'vitest';
import { eurInput, isEurInput } from './euros';

describe('Pedido mínimo (€) in the form', () => {
  it('shows a stored amount with a comma', () => {
    expect(eurInput(150)).toBe('150');
    expect(eurInput(62.5)).toBe('62,50');
    expect(eurInput(null)).toBe('');
  });

  it('accepts amounts with a comma or a point, two decimals at most', () => {
    expect(['', '150', '62,50', '62.5', '75 €'].every(isEurInput)).toBe(true);
    expect(['-5', '1,234', '60 kg', 'abc'].some(isEurInput)).toBe(false);
  });
});
