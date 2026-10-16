import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');

export default function globalSetup() {
  execFileSync(process.execPath, [path.join(root, 'tests/e2e/prepare-users.mjs')], {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  });
}
