#!/usr/bin/env node
/**
 * Copy rules (docs/BRAND.md): no dashes, no arrow characters and no dot separators in text.
 *
 * Fails when "—", "–", "←", "→", "↑", "↓", "▸", "▾", "▴", "»", "«", the middle dot (U+00B7) or "->" appears in:
 * - frontend/src/**\/*.{ts,tsx}: string literals and JSX text,
 * - backend/src/**\/*.js: user-facing strings (error messages, emails, export),
 * - backend/src/content/menu-v4.json.
 * Code comments, console.* lines and tests are exempt. A line can opt out with a
 * `copy-check: allow` comment (on the line or the line above). Prints file:line for every hit.
 *
 * `--self-test` runs on tests/fixtures/copy-check: every `bad-*` must fail, every `ok-*` pass.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SELF = fileURLToPath(import.meta.url);

// Built from code points so this file never contains the characters it forbids.
const CHARS = [0x2014, 0x2013, 0x2190, 0x2192, 0x2191, 0x2193, 0x25b8, 0x25be, 0x25b4, 0x00bb, 0x00ab, 0x00b7].map((c) =>
  String.fromCodePoint(c),
);
const FORBIDDEN = new RegExp(`[${CHARS.join('')}]|-${String.fromCharCode(62)}`, 'g');
const ALLOW = /copy-check:\s*allow/;
const NAMES = {
  [CHARS[0]]: 'raya (em dash)',
  [CHARS[1]]: 'guion medio (en dash)',
};

/**
 * Replace comments with spaces (keeping newlines) so only code, strings and JSX text remain.
 * Handles '…', "…", `…` (whole template treated as text), regex literals and // /* comments.
 */
export function stripComments(src) {
  let out = '';
  let i = 0;
  let prevSignificant = '';
  const n = src.length;
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  while (i < n) {
    const c = src[i];
    const next = src[i + 1];
    if (c === '/' && next === '/') {
      const end = src.indexOf('\n', i);
      const stop = end === -1 ? n : end;
      out += blank(src.slice(i, stop));
      i = stop;
      continue;
    }
    if (c === '/' && next === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end === -1 ? n : end + 2;
      out += blank(src.slice(i, stop));
      i = stop;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') j += 1;
        else if (c !== '`' && src[j] === '\n') break; // unterminated: JSX apostrophe, stop at line end
        j += 1;
      }
      out += src.slice(i, Math.min(j + 1, n));
      i = j + 1;
      prevSignificant = c;
      continue;
    }
    if (c === '/' && /^$|[(,=:[!&|?{};]$/.test(prevSignificant)) {
      // Regex literal: copy through the closing slash (outside character classes).
      let j = i + 1;
      let inClass = false;
      while (j < n && src[j] !== '\n') {
        if (src[j] === '\\') j += 1;
        else if (src[j] === '[') inClass = true;
        else if (src[j] === ']') inClass = false;
        else if (src[j] === '/' && !inClass) break;
        j += 1;
      }
      out += src.slice(i, j + 1);
      i = j + 1;
      prevSignificant = '/';
      continue;
    }
    out += c;
    if (!/\s/.test(c)) prevSignificant = c;
    i += 1;
  }
  return out;
}

/** Hits in one file's text: [{ line, char, text }]. */
export function scanText(text, { json = false } = {}) {
  const code = json ? text : stripComments(text);
  const codeLines = code.split('\n');
  const rawLines = text.split('\n');
  const hits = [];
  codeLines.forEach((line, idx) => {
    const raw = rawLines[idx] ?? '';
    if (!json && /\bconsole\.(log|info|warn|error|debug)\b/.test(raw)) return;
    if (ALLOW.test(raw) || (idx > 0 && ALLOW.test(rawLines[idx - 1]))) return;
    for (const m of line.matchAll(FORBIDDEN)) {
      hits.push({ line: idx + 1, char: m[0], text: raw.trim() });
    }
  });
  return hits;
}

function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, exts, out);
    else if (exts.test(name)) out.push(full);
  }
  return out;
}

const isTestFile = (f) => /\.(test|spec)\.[^/]+$/.test(f) || /[/\\](test|tests|__tests__)[/\\]/.test(f);

function report(file, hits) {
  for (const h of hits) {
    const label = NAMES[h.char] || `"${h.char}"`;
    console.error(`${path.relative(root, file)}:${h.line}: ${label}\n    ${h.text}`);
  }
}

if (process.argv.includes('--self-test')) {
  const dir = path.join(root, 'tests', 'fixtures', 'copy-check');
  let ok = true;
  for (const name of fs.readdirSync(dir)) {
    const hits = scanText(fs.readFileSync(path.join(dir, name), 'utf8'), { json: name.endsWith('.json') });
    const expectHit = name.startsWith('bad-');
    if (expectHit !== hits.length > 0) {
      ok = false;
      console.error(`Copy check self-test FAILED: ${name} ${expectHit ? 'was not flagged' : 'was flagged'}`);
      report(path.join(dir, name), hits);
    }
  }
  if (!ok) process.exit(1);
  console.log('Copy check self-test passed.');
} else {
  const files = [
    ...walk(path.join(root, 'frontend', 'src'), /\.(ts|tsx)$/).map((f) => ({ f, json: false })),
    ...walk(path.join(root, 'backend', 'src'), /\.js$/).map((f) => ({ f, json: false })),
    { f: path.join(root, 'backend', 'src', 'content', 'menu-v4.json'), json: true },
  ].filter(({ f }) => f !== SELF && !isTestFile(f));
  let total = 0;
  for (const { f, json } of files) {
    const hits = scanText(fs.readFileSync(f, 'utf8'), { json });
    if (hits.length) report(f, hits);
    total += hits.length;
  }
  if (total) {
    console.error(
      `\nCopy check failed: ${total} dash or arrow character(s) in text (docs/BRAND.md, "Reglas de texto"). ` +
        'Rewrite with a comma, a colon or "de ... a ...", and use Lucide icons for arrows.',
    );
    process.exit(1);
  }
  console.log(`Copy check passed (${files.length} files).`);
}
