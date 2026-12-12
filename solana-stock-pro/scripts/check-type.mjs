#!/usr/bin/env node
/**
 * Type scale check (BRAND.md, "Type"): only the six text styles, plus the 16px input size.
 * - frontend/src/**\/*.{ts,tsx} (tests excluded): no Tailwind default sizes (text-xs ... text-9xl),
 *   no arbitrary sizes (text-[13px], text-[1.2rem]) and no inline fontSize.
 * - frontend/src/index.css: every font-size is var(--text-page|section|card|body|kpi|secondary|input)
 *   or inherit.
 * - Every table is the shared Table: a raw <table> only in components/Table.tsx.
 * Prints file:line for every hit and fails npm run check.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../frontend/src');
const STYLES = ['page', 'section', 'card', 'body', 'kpi', 'secondary', 'input'];
const hits = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) checkSource(p);
  }
}

const DEFAULT_SIZE = /(?<![\w-])text-(xs|sm|base|lg|[2-9]?xl)(?![\w-])/;
const ARBITRARY_SIZE = /(?<![\w-])text-\[(?:length:)?[\d.]+(?:px|rem|em)\]/;
const INLINE = /\bfontSize\s*[:=]/;
const RAW_TABLE = /<table[\s>]/;

function checkSource(file) {
  const isTableComponent = file.endsWith(path.join('components', 'Table.tsx'));
  fs.readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      for (const [re, why] of [
        [DEFAULT_SIZE, 'Tailwind default size'],
        [ARBITRARY_SIZE, 'arbitrary size'],
        [INLINE, 'inline fontSize'],
        ...(isTableComponent ? [] : [[RAW_TABLE, 'raw <table>, use components/Table.tsx']]),
      ]) {
        const m = line.match(re);
        if (m) hits.push(`${path.relative(process.cwd(), file)}:${i + 1}  ${why}: ${m[0]}`);
      }
    });
}

function checkCss(file) {
  const allowed = new RegExp(`^(var\\(--text-(${STYLES.join('|')})\\)|inherit)$`);
  fs.readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      const m = line.match(/font-size:\s*([^;]+);/);
      if (m && !allowed.test(m[1].trim())) {
        hits.push(`${path.relative(process.cwd(), file)}:${i + 1}  font-size ${m[1].trim()} is not one of the text styles`);
      }
    });
}

walk(root);
checkCss(path.join(root, 'index.css'));

if (hits.length) {
  for (const h of hits) console.error(`FAIL  ${h}`);
  console.error(`\nType check failed: ${hits.length} problem(s): text styles and tables (BRAND.md, "Type" and "Tables").`);
  process.exit(1);
}
console.log('Type check passed: only the text styles are used.');
