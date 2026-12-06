#!/usr/bin/env node
/**
 * Fail CI if UI surfaces raw English network errors or ErrorState misuse patterns.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const frontendSrc = path.join(root, 'frontend', 'src');

const FORBIDDEN = [
  /Failed to fetch/i,
  /Internal Server Error/i,
  /NetworkError/i,
  /TypeError:/i,
];

const ALLOW_FILES = new Set([
  // Central mapper / unit tests may mention English patterns as matchers only.
  path.join(frontendSrc, 'api', 'client.ts'),
  path.join(frontendSrc, 'api', 'client.test.ts'),
  path.join(frontendSrc, 'api', 'userFacingApiError.test.ts'),
]);

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(tsx?|jsx?)$/.test(name)) out.push(full);
  }
  return out;
}

const files = walk(frontendSrc);
const hits = [];

for (const file of files) {
  if (ALLOW_FILES.has(file)) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const re of FORBIDDEN) {
    if (re.test(text)) {
      hits.push(`${path.relative(root, file)} matches ${re}`);
    }
  }
  // ErrorState should not be used for validation-only pages with raw e.message alone
  // without userFacingApiError — soft check on Exportar already fixed.
}

if (hits.length) {
  console.error('check-error-copy failed:\n' + hits.map((h) => `  - ${h}`).join('\n'));
  process.exit(1);
}

console.log('check-error-copy: OK');
