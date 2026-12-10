import { describe, expect, it } from 'vitest';
import fixture from '../../../shared/stock-status-cases.json';
import { stockLevel } from './stockLevel';

describe('stock status parity (shared fixture, frontend copy)', () => {
  it.each(fixture.cases)('$quantity with min $min and max $max is $expected', (c) => {
    expect(stockLevel(c.quantity, c.min, c.max)).toBe(c.expected);
  });
});
