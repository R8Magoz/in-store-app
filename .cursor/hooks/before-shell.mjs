#!/usr/bin/env node
/**
 * beforeShellExecution — block dangerous git/SQL/rm and edits to existing migrations.
 * Reads JSON from stdin; writes JSON permission decision to stdout.
 */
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

function deny(user_message) {
  process.stdout.write(JSON.stringify({ permission: 'deny', user_message }));
}

function allow() {
  process.stdout.write(JSON.stringify({ permission: 'allow' }));
}

function normalizeCmd(cmd) {
  return String(cmd || '').replace(/\s+/g, ' ').trim();
}

/** True if command would edit/remove an existing file under backend/migrations */
function touchesExistingMigration(cmd, cwd) {
  const root = process.cwd();
  const migrationsDir = path.resolve(root, 'solana-stock-pro/backend/migrations');
  const alt = path.resolve(root, 'backend/migrations');
  const dirs = [migrationsDir, alt].filter((d) => fs.existsSync(d));

  // Common edit patterns: redirect >, >>, sed -i, tee, mv, rm, truncate on a .sql path
  const sqlPathRe =
    /(?:^|[\s"'=])((?:\.\/)?(?:solana-stock-pro\/)?backend\/migrations\/[A-Za-z0-9_.-]+\.sql)/g;
  const matches = [...String(cmd).matchAll(sqlPathRe)].map((m) => m[1]);

  for (const rel of matches) {
    const candidates = [
      path.resolve(cwd || root, rel),
      path.resolve(root, rel.replace(/^\.\//, '')),
    ];
    for (const abs of candidates) {
      const underMig = dirs.some(
        (d) => abs === d || abs.startsWith(d + path.sep),
      );
      if (!underMig) continue;
      // Creating a brand-new numbered file is OK; editing an existing one is not.
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        // Allow `cat`/`less`/`head` read-only
        if (/^\s*(cat|less|more|head|tail|bat|sed\s+-n)\b/.test(cmd) && !/[>]/.test(cmd) && !/\bsed\s+-i/.test(cmd)) {
          continue;
        }
        // Write-ish verbs / redirects
        if (
          /[>]{1,2}/.test(cmd) ||
          /\b(tee|rm|mv|truncate|sed\s+-i|perl\s+-i|ruby\s+-i)\b/.test(cmd) ||
          /\b(echo|printf)\b.*[>]/.test(cmd)
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

function isRmRfOutsideSafe(cmd) {
  if (!/\brm\s+(-[^\s]*f[^\s]*\s+-?[^\s]*r|-?[^\s]*r[^\s]*\s+-?[^\s]*f|-rf|-fr)\b/i.test(cmd)) {
    return false;
  }
  // Allow only if every target is clearly under node_modules or dist
  const withoutRm = cmd.replace(/^\s*rm\s+(-[^\s]+\s+)*/i, '');
  const parts = withoutRm.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return true;
  return parts.some((p) => {
    const clean = p.replace(/['"]/g, '');
    if (clean.startsWith('-')) return false;
    return !/(^|\/)(node_modules|dist)(\/|$)/.test(clean);
  });
}

async function main() {
  let input = {};
  try {
    const raw = await readStdin();
    input = raw ? JSON.parse(raw) : {};
  } catch {
    deny('No se pudo interpretar el comando del shell.');
    return;
  }

  const cmd = normalizeCmd(input.command);
  const cwd = input.cwd || process.cwd();

  if (/\bgit\s+push\s+.*(--force|-f)\b/.test(cmd) || /\bgit\s+push\s+(-f|--force)\b/.test(cmd)) {
    deny('Prohibido: git push --force. Usa un push normal o abre un PR nuevo.');
    return;
  }
  if (/\bgit\s+reset\s+--hard\b/.test(cmd)) {
    deny('Prohibido: git reset --hard. Eso descarta cambios sin recuperación segura.');
    return;
  }
  if (isRmRfOutsideSafe(cmd)) {
    deny('Prohibido: rm -rf fuera de node_modules/ o dist/. Indica rutas seguras o borra archivos concretos.');
    return;
  }
  if (/\bDROP\s+TABLE\b/i.test(cmd)) {
    deny('Prohibido: DROP TABLE desde el agente. Usa una migración numerada nueva si hace falta.');
    return;
  }
  if (/\bDROP\s+DATABASE\b/i.test(cmd)) {
    deny('Prohibido: DROP DATABASE desde el agente.');
    return;
  }
  if (/\bTRUNCATE\b/i.test(cmd)) {
    deny('Prohibido: TRUNCATE desde el agente. Preferir datos de prueba controlados o migraciones.');
    return;
  }
  if (touchesExistingMigration(cmd, cwd)) {
    deny('Prohibido: editar una migración existente. Añade un archivo .sql numerado nuevo en backend/migrations/.');
    return;
  }

  allow();
}

main().catch(() => {
  // fail-open for unexpected errors (non-security path); still emit valid JSON
  allow();
});
