#!/usr/bin/env node
/**
 * Contrast check for Solana Stock text token pairs.
 * Reads colour values from :root in frontend/src/index.css (no duplicated hex).
 * Fails npm run check when a required pair is below WCAG AA
 * (4.5:1 for text, 3:1 for large text / UI graphics), or when a named token is missing.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const cssPath = path.join(rootDir, '../frontend/src/index.css');
const css = fs.readFileSync(cssPath, 'utf8');

const rootBlockMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
if (!rootBlockMatch) {
  console.error('FAIL  could not find :root block in frontend/src/index.css');
  process.exit(1);
}
const rootBlock = rootBlockMatch[1];

/** @type {Map<string, string>} */
const cssVars = new Map();
for (const match of rootBlock.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
  cssVars.set(match[1], match[2].trim());
}

/**
 * @param {string} tokenName CSS custom property without leading --
 * @returns {string} normalised #rrggbb
 */
function token(tokenName) {
  const raw = cssVars.get(tokenName);
  if (!raw) {
    throw new Error(`missing CSS token --${tokenName}`);
  }
  const hex = raw.trim();
  if (!/^#([0-9a-fA-F]{6})$/.test(hex)) {
    throw new Error(`token --${tokenName} is not a 6-digit hex colour: ${raw}`);
  }
  return `#${hex.slice(1).toLowerCase()}`;
}

function lin(c) {
  const x = c / 255;
  return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
}

function lum(hex) {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

function ratio(a, b) {
  const L1 = lum(a);
  const L2 = lum(b);
  const hi = Math.max(L1, L2);
  const lo = Math.min(L1, L2);
  return (hi + 0.05) / (lo + 0.05);
}

/** Pair defs name CSS tokens (without --) used as fg/bg. */
const pairDefs = [
  { name: 'ink on harina', fg: 'color-text', bg: 'color-harina', min: 4.5, role: 'text' },
  { name: 'muted on harina', fg: 'color-text-muted', bg: 'color-harina', min: 4.5, role: 'text' },
  { name: 'muted on surface-warm (conteo CTA disabled)', fg: 'color-text-muted', bg: 'color-surface-warm', min: 4.5, role: 'text' },
  { name: 'disabled Enviar text on surface-warm', fg: 'color-text-muted', bg: 'color-surface-warm', min: 4.5, role: 'text' },
  { name: 'faint on harina', fg: 'color-text-faint', bg: 'color-harina', min: 4.5, role: 'text' },
  { name: 'faint on white', fg: 'color-text-faint', bg: 'color-sal', min: 4.5, role: 'text' },
  { name: 'link on harina', fg: 'color-link', bg: 'color-harina', min: 4.5, role: 'text' },
  { name: 'link on white', fg: 'color-link', bg: 'color-sal', min: 4.5, role: 'text' },
  { name: 'approved text on bg', fg: 'color-approved-text', bg: 'color-approved-bg', min: 4.5, role: 'text' },
  { name: 'rejected text on bg', fg: 'color-rejected-text', bg: 'color-rejected-bg', min: 4.5, role: 'text' },
  { name: 'pending text on bg', fg: 'color-pending-text', bg: 'color-pending-bg', min: 4.5, role: 'text' },
  // Status is plain coloured text now (no pill), so it sits on the card or the page.
  { name: 'approved status text on white', fg: 'color-approved-text', bg: 'color-sal', min: 4.5, role: 'text' },
  { name: 'approved status text on harina', fg: 'color-approved-text', bg: 'color-harina', min: 4.5, role: 'text' },
  { name: 'pending status text on white', fg: 'color-pending-text', bg: 'color-sal', min: 4.5, role: 'text' },
  { name: 'pending status text on harina', fg: 'color-pending-text', bg: 'color-harina', min: 4.5, role: 'text' },
  { name: 'rejected status text on white', fg: 'color-rejected-text', bg: 'color-sal', min: 4.5, role: 'text' },
  { name: 'rejected status text on harina', fg: 'color-rejected-text', bg: 'color-harina', min: 4.5, role: 'text' },
  // Table header text on the table header background.
  { name: 'table header text on its background', fg: 'color-table-head-text', bg: 'color-table-head-bg', min: 4.5, role: 'text' },
  // The three stock statuses and the Valor inusual flag, as plain text on cards and the page.
  { name: 'En rotura on white', fg: 'color-status-rotura', bg: 'color-sal', min: 4.5, role: 'text' },
  { name: 'En rotura on harina', fg: 'color-status-rotura', bg: 'color-harina', min: 4.5, role: 'text' },
  { name: 'Casi en el mínimo on white', fg: 'color-status-casi', bg: 'color-sal', min: 4.5, role: 'text' },
  { name: 'Casi en el mínimo on harina', fg: 'color-status-casi', bg: 'color-harina', min: 4.5, role: 'text' },
  { name: 'Por encima del máximo on white', fg: 'color-status-maximo', bg: 'color-sal', min: 4.5, role: 'text' },
  { name: 'Por encima del máximo on harina', fg: 'color-status-maximo', bg: 'color-harina', min: 4.5, role: 'text' },
  { name: 'Correcto on white', fg: 'color-status-ok', bg: 'color-sal', min: 4.5, role: 'text' },
  { name: 'Correcto on harina', fg: 'color-status-ok', bg: 'color-harina', min: 4.5, role: 'text' },
  { name: 'Valor inusual flag on white', fg: 'color-flag', bg: 'color-sal', min: 4.5, role: 'text' },
  { name: 'Valor inusual flag on harina', fg: 'color-flag', bg: 'color-harina', min: 4.5, role: 'text' },
  // Tinted figure cards, Estado rows and Stock cells: the strong status colour and ink on the tint.
  { name: 'En rotura on its tint', fg: 'color-status-rotura', bg: 'color-tint-rotura', min: 4.5, role: 'text' },
  { name: 'Casi en el mínimo on its tint', fg: 'color-status-casi', bg: 'color-tint-casi', min: 4.5, role: 'text' },
  { name: 'Por encima del máximo on its tint', fg: 'color-status-maximo', bg: 'color-tint-maximo', min: 4.5, role: 'text' },
  { name: 'ink on the rotura tint', fg: 'color-text', bg: 'color-tint-rotura', min: 4.5, role: 'text' },
  { name: 'muted on the rotura tint (supplier under the name)', fg: 'color-text-muted', bg: 'color-tint-rotura', min: 4.5, role: 'text' },
  { name: 'muted on the casi tint', fg: 'color-text-muted', bg: 'color-tint-casi', min: 4.5, role: 'text' },
  { name: 'muted on the máximo tint', fg: 'color-text-muted', bg: 'color-tint-maximo', min: 4.5, role: 'text' },
  { name: 'Valor inusual flag on the rotura tint', fg: 'color-flag', bg: 'color-tint-rotura', min: 4.5, role: 'text' },
  { name: 'ink on Sugerido (surface-warm)', fg: 'color-text', bg: 'color-surface-warm', min: 4.5, role: 'text' },
  { name: 'ink on the busiest weekday (Uso por día de la semana)', fg: 'color-text', bg: 'color-azulejo-soft', min: 4.5, role: 'text' },
  { name: 'muted weekday label on the busiest weekday', fg: 'color-text-muted', bg: 'color-azulejo-soft', min: 4.5, role: 'text' },
  { name: 'rotura bar fill on its track (graphic)', fg: 'color-status-rotura', bg: 'color-tint-rotura', min: 3, role: 'graphic' },
  { name: 'Conteo sin enviar warning text on its box', fg: 'color-aviso-text', bg: 'color-aviso-bg', min: 4.5, role: 'text' },
  { name: 'ink on the warning box', fg: 'color-text', bg: 'color-aviso-bg', min: 4.5, role: 'text' },
  { name: 'ink on sol (Admin tab selected)', fg: 'color-text', bg: 'color-sol', min: 4.5, role: 'text' },
  { name: 'Conteo − and + glyph on their fill', fg: 'color-azulejo-strong', bg: 'color-azulejo-soft', min: 4.5, role: 'text' },
  { name: 'muted text on a compulsory card', fg: 'color-text-muted', bg: 'color-obligatorio-bg', min: 4.5, role: 'text' },
  { name: 'link (Cambiar) on a compulsory card', fg: 'color-link', bg: 'color-obligatorio-bg', min: 4.5, role: 'text' },
  { name: 'Valor inusual flag on a compulsory card', fg: 'color-flag', bg: 'color-obligatorio-bg', min: 4.5, role: 'text' },
  { name: 'Guardado on a compulsory card', fg: 'color-status-ok', bg: 'color-obligatorio-bg', min: 4.5, role: 'text' },
  { name: 'En rotura reason in Revisar', fg: 'color-status-rotura', bg: 'color-obligatorio-bg', min: 4.5, role: 'text' },
  { name: 'Por encima del máximo reason in Revisar', fg: 'color-status-maximo', bg: 'color-obligatorio-bg', min: 4.5, role: 'text' },
  { name: 'Obligatorios hoy heading on harina', fg: 'color-azulejo-strong', bg: 'color-harina', min: 4.5, role: 'text' },
  { name: 'Obligatorios completos on white', fg: 'color-status-ok', bg: 'color-sal', min: 4.5, role: 'text' },
  { name: 'sal on azulejo-strong (segment selected)', fg: 'color-sal', bg: 'color-azulejo-strong', min: 4.5, role: 'text' },
  { name: 'teja on harina (forbid text)', fg: 'color-teja', bg: 'color-harina', min: 4.5, role: 'forbid-text' },
  { name: 'oliva on white (forbid text)', fg: 'color-oliva', bg: 'color-sal', min: 4.5, role: 'forbid-text' },
];

let failed = false;
const lines = [];

/** @type {{ name: string, fg: string, bg: string, min: number, role: string }[]} */
const pairs = [];
for (const def of pairDefs) {
  try {
    pairs.push({
      name: def.name,
      fg: token(def.fg),
      bg: token(def.bg),
      min: def.min,
      role: def.role,
    });
  } catch (err) {
    failed = true;
    lines.push(`FAIL  ${def.name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

for (const pair of pairs) {
  const r = ratio(pair.fg, pair.bg);
  const ok = r + 1e-9 >= pair.min;
  if (pair.role === 'forbid-text') {
    if (ok) {
      lines.push(`WARN  ${pair.name}: ${r.toFixed(2)}:1 — still do not use as body text; prefer --color-link`);
    } else {
      lines.push(`OK    ${pair.name}: ${r.toFixed(2)}:1 below ${pair.min} (must not be used as text)`);
    }
    continue;
  }
  if (!ok) {
    failed = true;
    lines.push(`FAIL  ${pair.name}: ${r.toFixed(2)}:1 < ${pair.min}:1`);
  } else {
    lines.push(`OK    ${pair.name}: ${r.toFixed(2)}:1`);
  }
}

// Fixture that must fail: intentionally bad brand fill as text (reads tokens, no hard-coded hex).
try {
  const fixtureBad = ratio(token('color-teja'), token('color-harina'));
  if (fixtureBad >= 4.5) {
    failed = true;
    lines.push(`FAIL  fixture teja/harina unexpectedly passes (${fixtureBad.toFixed(2)})`);
  } else {
    lines.push(`OK    fixture teja/harina fails as expected (${fixtureBad.toFixed(2)}:1)`);
  }
} catch (err) {
  failed = true;
  lines.push(`FAIL  fixture teja/harina: ${err instanceof Error ? err.message : String(err)}`);
}

console.log(lines.join('\n'));
if (failed) {
  console.error('\nContrast check failed.');
  process.exit(1);
}
console.log('\nContrast check passed.');
