#!/usr/bin/env node
/**
 * Dry-run: list likely duplicate suppliers (same first word, or one name contained in another).
 * Does not merge — use the Proveedores UI “Absorber duplicado…” after reviewing.
 *
 * Usage:
 *   node scripts/supplier-duplicates.mjs
 *
 * Uses DATABASE_URL from env or backend/.env.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, 'backend', '.env') });

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL es obligatorio');
  process.exit(1);
}

function normalize(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstWord(name) {
  const n = normalize(name);
  return n.split(' ')[0] || '';
}

function pairKey(a, b) {
  return [a, b].sort().join('|');
}

const pool = new pg.Pool({ connectionString: url });

try {
  const { rows } = await pool.query(
    `SELECT s.id, s.name, s.is_active,
            (SELECT count(*)::int FROM product_suppliers ps WHERE ps.supplier_id = s.id) AS product_count
     FROM suppliers s
     ORDER BY lower(s.name)`,
  );

  const active = rows.filter((r) => r.is_active !== false);
  const seen = new Set();
  const pairs = [];

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      const na = normalize(a.name);
      const nb = normalize(b.name);
      if (!na || !nb) continue;

      const fa = firstWord(a.name);
      const fb = firstWord(b.name);
      const sameFirst = fa.length >= 3 && fa === fb;
      const contained =
        (na.length >= 4 && nb.includes(na)) || (nb.length >= 4 && na.includes(nb));

      if (!sameFirst && !contained) continue;
      const key = pairKey(a.id, b.id);
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push({
        reason: sameFirst && contained ? 'mismo inicio + contenido' : sameFirst ? 'mismo primer palabra' : 'nombre contenido',
        a: { id: a.id, name: a.name, products: a.product_count },
        b: { id: b.id, name: b.name, products: b.product_count },
      });
    }
  }

  console.log('Proveedores activos:', active.length);
  console.log('Posibles duplicados (dry-run):', pairs.length);
  console.log('');
  if (pairs.length === 0) {
    console.log('No se detectaron pares sospechosos.');
  } else {
    for (const p of pairs) {
      console.log(`- [${p.reason}]`);
      console.log(`    «${p.a.name}» (${p.a.products} prod.)  id=${p.a.id}`);
      console.log(`    «${p.b.name}» (${p.b.products} prod.)  id=${p.b.id}`);
      console.log('');
    }
    console.log('Revisa cada par en Ajustes → Proveedores y usa «Absorber duplicado…» si procede.');
  }
} finally {
  await pool.end();
}
