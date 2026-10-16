#!/usr/bin/env node
/**
 * stop hook — if backend/ or frontend/ have changes, run npm run check.
 * On failure: followup_message with last 60 lines + Spanish fix instruction.
 * On success or no relevant changes: {}.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => chunks.push(c));
    process.stdin.on('end', () => resolve(chunks.join('')));
    process.stdin.on('error', reject);
  });
}

function out(obj) {
  process.stdout.write(JSON.stringify(obj));
}

function isAppPath(file) {
  const f = String(file || '').trim().replace(/^.* -> /, '');
  return (
    /(^|\/)(solana-stock-pro\/)?(backend|frontend)(\/|$)/.test(f) ||
    f.startsWith('backend/') ||
    f.startsWith('frontend/')
  );
}

function hasAppChanges() {
  const cwd = process.cwd();
  try {
    const status = execSync('git status --porcelain', { encoding: 'utf8', cwd });
    if (status.split('\n').filter(Boolean).some((line) => isAppPath(line.slice(3)))) {
      return true;
    }
  } catch {
    /* ignore */
  }

  // Also catch committed changes on this branch (e.g. scratch commits)
  try {
    let base = 'main';
    try {
      base = execSync('git merge-base HEAD origin/main', { encoding: 'utf8', cwd }).trim();
    } catch {
      try {
        base = execSync('git merge-base HEAD main', { encoding: 'utf8', cwd }).trim();
      } catch {
        base = 'HEAD~1';
      }
    }
    const diff = execSync(`git diff --name-only ${base}...HEAD`, { encoding: 'utf8', cwd });
    if (diff.split('\n').filter(Boolean).some(isAppPath)) return true;
  } catch {
    /* ignore */
  }
  return false;
}

function findCheckCwd() {
  const root = process.cwd();
  const nested = path.join(root, 'solana-stock-pro');
  if (fs.existsSync(path.join(nested, 'package.json'))) return nested;
  if (fs.existsSync(path.join(root, 'package.json'))) return root;
  return nested;
}

async function main() {
  let input = {};
  try {
    const raw = await readStdin();
    input = raw ? JSON.parse(raw) : {};
  } catch {
    out({});
    return;
  }

  // Only auto-follow on completed stops
  if (input.status && input.status !== 'completed') {
    out({});
    return;
  }

  if (!hasAppChanges()) {
    out({});
    return;
  }

  const cwd = findCheckCwd();
  let combined = '';
  let failed = false;
  try {
    combined = execSync('npm run check', {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });
  } catch (err) {
    failed = true;
    const stdout = err.stdout?.toString?.() || '';
    const stderr = err.stderr?.toString?.() || '';
    combined = `${stdout}\n${stderr}\n${err.message || ''}`.trim();
  }

  if (!failed) {
    out({});
    return;
  }

  const lines = combined.split(/\r?\n/);
  const last60 = lines.slice(-60).join('\n');
  const followup_message = [
    'npm run check ha fallado. Corrige la causa raíz; no desactives la comprobación.',
    '',
    'Últimas líneas de la salida:',
    '```',
    last60,
    '```',
  ].join('\n');

  out({ followup_message });
}

main().catch(() => out({}));
