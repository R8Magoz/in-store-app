import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { stockStatus } from '../src/services/stockLevel.js';

const fixture = JSON.parse(
  readFileSync(new URL('../../shared/stock-status-cases.json', import.meta.url), 'utf8'),
);

describe('stock status parity (shared fixture, backend copy)', () => {
  it.each(fixture.cases)('$quantity with min $min and max $max is $expected', (c) => {
    expect(stockStatus(c.quantity, c.min, c.max)).toBe(c.expected);
  });
});
