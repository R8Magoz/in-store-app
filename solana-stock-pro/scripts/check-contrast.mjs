#!/usr/bin/env node
/**
 * Contrast check for Solana Stock text token pairs.
 * Fails npm run check when a required pair is below WCAG AA
 * (4.5:1 for text, 3:1 for large text / UI graphics).
 */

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

const tokens = {
  oliva: '#A6B57E',
  azulejo: '#6974B7',
  teja: '#BC575D',
  link: '#9A474C',
  harina: '#F3F2EC',
  sal: '#FFFFFF',
  text: '#1F1F1F',
  muted: '#5C5A55',
  faint: '#706C65',
  approvedText: '#065F46',
  approvedBg: '#D1FAE5',
  rejectedText: '#991B1B',
  rejectedBg: '#FEE2E2',
  pendingText: '#92400E',
  pendingBg: '#FEF3C7',
};

/** @type {{ name: string, fg: string, bg: string, min: number, role: 'text' | 'forbid-text' }[]} */
const pairs = [
  { name: 'ink on harina', fg: tokens.text, bg: tokens.harina, min: 4.5, role: 'text' },
  { name: 'muted on harina', fg: tokens.muted, bg: tokens.harina, min: 4.5, role: 'text' },
  { name: 'faint on harina', fg: tokens.faint, bg: tokens.harina, min: 4.5, role: 'text' },
  { name: 'faint on white', fg: tokens.faint, bg: tokens.sal, min: 4.5, role: 'text' },
  { name: 'link on harina', fg: tokens.link, bg: tokens.harina, min: 4.5, role: 'text' },
  { name: 'link on white', fg: tokens.link, bg: tokens.sal, min: 4.5, role: 'text' },
  { name: 'approved text on bg', fg: tokens.approvedText, bg: tokens.approvedBg, min: 4.5, role: 'text' },
  { name: 'rejected text on bg', fg: tokens.rejectedText, bg: tokens.rejectedBg, min: 4.5, role: 'text' },
  { name: 'pending text on bg', fg: tokens.pendingText, bg: tokens.pendingBg, min: 4.5, role: 'text' },
  // Brand fills must not be used alone as body text on these grounds.
  { name: 'teja on harina (forbid text)', fg: tokens.teja, bg: tokens.harina, min: 4.5, role: 'forbid-text' },
  { name: 'oliva on white (forbid text)', fg: tokens.oliva, bg: tokens.sal, min: 4.5, role: 'forbid-text' },
];

let failed = false;
const lines = [];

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

// Fixture that must fail: intentionally bad pair to prove the script can fail.
const fixtureBad = ratio('#BC575D', '#F3F2EC');
if (fixtureBad >= 4.5) {
  failed = true;
  lines.push(`FAIL  fixture teja/harina unexpectedly passes (${fixtureBad.toFixed(2)})`);
} else {
  lines.push(`OK    fixture teja/harina fails as expected (${fixtureBad.toFixed(2)}:1)`);
}

console.log(lines.join('\n'));
if (failed) {
  console.error('\nContrast check failed.');
  process.exit(1);
}
console.log('\nContrast check passed.');
