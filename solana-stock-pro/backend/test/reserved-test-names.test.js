import { describe, expect, it } from 'vitest';
import {
  assertAllowedEntityName,
  isRenderDatabaseUrl,
  isReservedTestName,
} from '../src/services/reservedTestNames.js';

describe('reserved test names', () => {
  it('detects E2E prefixes', () => {
    expect(isReservedTestName('E2E Hist Contador 1')).toBe(true);
    expect(isReservedTestName('e2e foo')).toBe(true);
    expect(isReservedTestName('Aceite')).toBe(false);
  });

  it('detects Render hosts', () => {
    expect(isRenderDatabaseUrl('postgresql://u:p@dpg-abc.oregon-postgres.render.com/db')).toBe(true);
    expect(isRenderDatabaseUrl('postgresql://solana:solana@127.0.0.1:5432/solana_stock')).toBe(false);
  });

  it('blocks reserved names in production', () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const blocked = assertAllowedEntityName('E2E Contador');
      expect(blocked.ok).toBe(false);
      expect(blocked.status).toBe(400);
      expect(blocked.error).toBe('Nombre reservado para pruebas');
      expect(assertAllowedEntityName('Aceite').ok).toBe(true);
    } finally {
      process.env.NODE_ENV = prev;
    }
  });
});
