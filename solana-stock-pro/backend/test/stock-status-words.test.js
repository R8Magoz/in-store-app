import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STOCK_STATUS_COLOURS, STOCK_STATUS_LABELS } from '../src/services/stockLevel.js';

const frontendLevel = readFileSync(new URL('../../frontend/src/lib/stockLevel.ts', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../frontend/src/index.css', import.meta.url), 'utf8');
const cssVar = (name) => css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1]?.toUpperCase();

describe('status words and colours: email, Excel and Panel match the Conteo card', () => {
  it('ok is "Correcto" in #2F6B3F', () => {
    expect(STOCK_STATUS_LABELS.ok).toBe('Correcto');
    expect(STOCK_STATUS_COLOURS.ok).toBe('#2F6B3F');
  });

  it('every label is the frontend label', () => {
    for (const [status, label] of Object.entries(STOCK_STATUS_LABELS)) {
      expect(frontendLevel, `${status} label`).toContain(`${status}: '${label}'`);
    }
  });

  it('every colour is the frontend token', () => {
    expect(STOCK_STATUS_COLOURS).toEqual({
      en_rotura: cssVar('color-status-rotura'),
      casi_minimo: cssVar('color-status-casi'),
      encima_maximo: cssVar('color-status-maximo'),
      ok: cssVar('color-status-ok'),
    });
  });
});
