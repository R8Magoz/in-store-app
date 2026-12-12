import { expect, test, type Page } from '@playwright/test';
import { resolveTestDatabaseUrl } from './test-db.mjs';

const adminEmail = (
  process.env.INITIAL_ADMIN_EMAIL ||
  process.env.E2E_ADMIN_EMAIL ||
  'admin@solana.local'
).trim();
const adminPassword =
  process.env.E2E_ADMIN_PASSWORD ||
  process.env.INITIAL_ADMIN_PASSWORD ||
  'AdminTemp01';

async function login(page: Page) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(adminEmail);
  await page.locator('input[type="password"]').fill(adminPassword);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test('the daily email fits a 375px and a 320px phone: nothing wider than the screen', async ({ page }) => {
  test.setTimeout(60_000);
  // A count with a long product name and a long Pedir ("56 Tarrinas de 500 g").
  const pg = await import('pg');
  const pool = new pg.default.Pool({ connectionString: resolveTestDatabaseUrl() });
  const stamp = Date.now();
  try {
    const unit = await pool.query(`INSERT INTO units (name, abrev) VALUES ($1, 'kg') RETURNING id`, [`Kilos email ${stamp}`]);
    const product = await pool.query(
      `INSERT INTO products (name, unit_base_id, min_stock, compulsory_days) VALUES ($1, $2, 30, '{}') RETURNING id`,
      [`Stracciatella fresca de búfala ${stamp}`, unit.rows[0].id],
    );
    const supplier = await pool.query(
      `INSERT INTO suppliers (name, delivery_days, lead_days, cutoff_time, order_method, min_order)
       VALUES ($1, '{1,2,3,4,5,6,7}', 1, '12:00', 'email', '3 bandejas de 2 kg por referencia')
       RETURNING id`,
      [`Distribuciones Hortofrutícolas del Penedès ${stamp}`],
    );
    await pool.query(
      `INSERT INTO product_suppliers (product_id, supplier_id, conversion_to_base, purchase_format, is_preferred)
       VALUES ($1, $2, 0.5, 'Tarrina 500 g', TRUE)`,
      [product.rows[0].id, supplier.rows[0].id],
    );
    const session = await pool.query(
      `INSERT INTO count_sessions (status, started_at, closed_at, submitted_at, first_submitted_at, counted_by_name, revision)
       VALUES ('cerrado', now() - interval '20 minutes', now(), now(), now(), 'Ana', 1) RETURNING id`,
    );
    await pool.query(`INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed) VALUES ($1, $2, 2, TRUE)`, [
      session.rows[0].id,
      product.rows[0].id,
    ]);
  } finally {
    await pool.end();
  }

  await login(page);
  const preview = await (await page.request.get('/api/settings/email-preview')).json();
  const html: string = preview.email.html;
  expect(html).toContain('Tarrinas');
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0">${html}</body>`);
    const widest = await page.evaluate(() => {
      let right = document.documentElement.scrollWidth;
      for (const el of Array.from(document.body.querySelectorAll('*'))) right = Math.max(right, el.getBoundingClientRect().right);
      return Math.ceil(right);
    });
    expect(widest, `email at ${width}px`).toBeLessThanOrEqual(width);
  }
});
