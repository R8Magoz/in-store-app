#!/usr/bin/env node
/**
 * Fail CI if a literal value is committed for a secret-like key
 * (PASSWORD, PASSWD, SECRET, TOKEN, API_KEY / APIKEY).
 *
 * Scanned: render.yaml (repo root), backend/src, frontend/src, scripts.
 * Not scanned: tests, .github/workflows, *.example files, and this script.
 *
 * Flags, for a secret-like key name:
 *   render.yaml style   - key: X_PASSWORD  followed by  value: "0000"
 *   assignments         password: 'xyz'   API_KEY = "abc"   "token": "t"
 *   env fallbacks       process.env.X_SECRET || 'abc'   (also ??)
 *
 * False positive: add `secret-check: allow` in a comment on the same line
 * or the line above (// secret-check: allow   or   # secret-check: allow).
 *
 * `--self-test` runs against tests/fixtures/secret-check and fails unless every
 * `bad-*` fixture is flagged and every `ok-*` fixture is clean.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(appRoot, '..');

// The secret word must END the identifier: `adminPassword`, `SESSION_SECRET`, `API_KEY`
// match; `passwordResetRequired`, `PASSWORD_CHANGE` do not.
const SECRET_WORD = '(?:PASSWORD|PASSWD|SECRET(?:_?KEY)?|TOKEN|API_?KEY|PRIVATE_?KEY)';
const KEY = `[A-Za-z0-9_]*${SECRET_WORD}(?![A-Za-z0-9_])`;
// Names that contain a secret word but are not secrets (design tokens).
const NOT_SECRET_RE = /color_?token$/i;
const QUOTED = `(['"\`])([^'"\`]+)\\2`;

// `password: 'xyz'`, `API_KEY = "abc"`, `"token": "t"`
const ASSIGN_RE = new RegExp(`(?:^|[^A-Za-z0-9_.])['"]?(${KEY})['"]?\\s*[:=]\\s*${QUOTED}`, 'i');
// `process.env.X_SECRET || 'abc'`
const FALLBACK_RE = new RegExp(`(${KEY})\\s*(?:\\|\\||\\?\\?)\\s*${QUOTED}`, 'i');
// YAML `password: xyz` (unquoted scalar)
const YAML_PLAIN_RE = new RegExp(`^\\s*-?\\s*(${KEY})\\s*:\\s*([^\\s'"#|>{\\[][^#]*?)\\s*$`, 'i');
const YAML_KEY_RE = /^\s*-\s*key:\s*['"]?([A-Za-z0-9_]+)['"]?\s*$/;
const YAML_VALUE_RE = /^\s*value:\s*(.+?)\s*$/;
const SECRET_NAME_RE = new RegExp(`^${KEY}$`, 'i');
const isSecretName = (name) => !NOT_SECRET_RE.test(name);
const ALLOW_RE = /secret-check:\s*allow/;

const SOURCE_EXT = /\.(m?[jt]sx?|cjs|ya?ml|json)$/;

const SELF = fileURLToPath(import.meta.url);

function isExcluded(file) {
  if (path.resolve(file) === SELF) return true; // its own docs and patterns
  const rel = path.relative(repoRoot, file).split(path.sep).join('/');
  return (
    /(^|\/)(tests?|__tests__|e2e)\//.test(rel) ||
    /\.(test|spec)\.[^/]+$/.test(rel) ||
    rel.startsWith('.github/workflows/') ||
    /\.example(\.[^/]+)?$/.test(rel) ||
    rel.includes('/node_modules/')
  );
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, out);
    else if (SOURCE_EXT.test(name)) out.push(full);
  }
  return out;
}

function unquote(v) {
  const m = v.match(/^(['"])(.*)\1$/);
  return m ? m[2] : v;
}

export function scanText(text, { yaml = false } = {}) {
  const lines = text.split(/\r?\n/);
  const hits = [];
  let yamlKey = null; // secret-like `- key:` awaiting its `value:`

  lines.forEach((line, i) => {
    const allowed = ALLOW_RE.test(line) || (i > 0 && ALLOW_RE.test(lines[i - 1]));
    const flag = (why) => {
      if (!allowed) hits.push({ line: i + 1, why, text: line.trim() });
    };

    const keyMatch = yaml && line.match(YAML_KEY_RE);
    if (keyMatch) {
      yamlKey = SECRET_NAME_RE.test(keyMatch[1]) ? keyMatch[1] : null;
      return;
    }
    if (/^\s*-\s/.test(line)) yamlKey = null; // next list item
    const valueMatch = yaml && line.match(YAML_VALUE_RE);
    if (yamlKey && valueMatch) {
      const v = unquote(valueMatch[1].replace(/\s+#.*$/, ''));
      if (v !== '') flag(`literal value for ${yamlKey}`);
      yamlKey = null;
      return;
    }

    const assign = line.match(ASSIGN_RE);
    if (assign && isSecretName(assign[1])) return flag(`literal value for ${assign[1]}`);
    const fallback = line.match(FALLBACK_RE);
    if (fallback && isSecretName(fallback[1])) return flag(`literal fallback for ${fallback[1]}`);
    const plain = yaml && line.match(YAML_PLAIN_RE);
    if (plain && isSecretName(plain[1]) && !/^(true|false|null|~)$/i.test(plain[2])) {
      flag(`literal value for ${plain[1]}`);
    }
  });
  return hits;
}

function scanFiles(files) {
  const found = [];
  for (const file of files) {
    const yaml = /\.ya?ml$/.test(file);
    for (const hit of scanText(fs.readFileSync(file, 'utf8'), { yaml })) found.push({ file, ...hit });
  }
  return found;
}

function report(found) {
  for (const h of found) {
    console.error(`${path.relative(repoRoot, h.file)}:${h.line}: ${h.why}\n    ${h.text}`);
  }
}

if (process.argv.includes('--self-test')) {
  const dir = path.join(appRoot, 'tests', 'fixtures', 'secret-check');
  const fixtures = fs.readdirSync(dir).map((n) => path.join(dir, n));
  let ok = true;
  for (const file of fixtures) {
    const name = path.basename(file);
    const hits = scanFiles([file]);
    const expectHit = name.startsWith('bad-');
    if (expectHit !== hits.length > 0) {
      ok = false;
      console.error(`Self-test FAILED: ${name} ${expectHit ? 'was not flagged' : 'was flagged'}`);
      report(hits);
    } else {
      console.log(`Self-test ok: ${name} ${expectHit ? `flagged (${hits.map((h) => `line ${h.line}`).join(', ')})` : 'clean'}`);
    }
  }
  if (!ok) process.exit(1);
  console.log(`Secret check self-test passed (${fixtures.length} fixtures).`);
} else {
  const files = [
    path.join(repoRoot, 'render.yaml'),
    ...walk(path.join(appRoot, 'backend', 'src')),
    ...walk(path.join(appRoot, 'frontend', 'src')),
    ...walk(path.join(appRoot, 'scripts')),
  ].filter((f) => fs.existsSync(f) && !isExcluded(f));
  const found = scanFiles(files);
  if (found.length) {
    report(found);
    console.error(
      `\nSecret check failed: ${found.length} literal secret value(s). Move them to env vars ` +
        '(Render: sync: false). For a false positive add a "secret-check: allow" comment.',
    );
    process.exit(1);
  }
  console.log(`Secret check passed (${files.length} files).`);
}
