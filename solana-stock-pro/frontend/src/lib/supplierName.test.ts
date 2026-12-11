import { describe, expect, it } from 'vitest';
import { supplierDisplay } from './supplierName';

describe('supplierDisplay', () => {
  it('keeps "B-Grup" on one line with a non-breaking hyphen', () => {
    expect(supplierDisplay('Almazara catalana / B-Grup')).toBe('Almazara catalana / B‑Grup');
    expect(supplierDisplay('B-Grup / GM Cash')).toBe('B‑Grup / GM Cash');
  });

  it('leaves names without a hyphen, and empty values, as they are', () => {
    expect(supplierDisplay('Obrador local')).toBe('Obrador local');
    expect(supplierDisplay(null)).toBe('');
  });
});
