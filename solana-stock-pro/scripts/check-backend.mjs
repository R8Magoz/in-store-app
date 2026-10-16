#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcRoot = path.join(root, 'backend', 'src');

function listJsFiles(dir, acc = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) listJsFiles(p, acc);
    else if (ent.isFile() && p.endsWith('.js')) acc.push(p);
  }
  return acc;
}

const files = listJsFiles(srcRoot).sort();
if (files.length === 0) {
  console.error('No backend src/*.js files found');
  process.exit(1);
}

for (const file of files) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}

// When backend tests exist later, wire them here if still <60s total.
console.log(`backend syntax OK (${files.length} files)`);
