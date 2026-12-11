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
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible({ timeout: 20_000 });
  await page.locator('input[type="email"]').fill(adminEmail);
  await page.locator('input[type="password"]').fill(adminPassword);
  await page.getByRole('button', { name: 'Entrar' }).click();
  // Everyone lands on Conteo; the Panel is Admin's first page.
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/admin/panel');
}

/** A supplier delivering every day with one product below its minimum in a sent count. */
async function plantSupplierWithShortage(stamp: number) {
  const pg = await import('pg');
  const pool = new pg.default.Pool({ connectionString: resolveTestDatabaseUrl() });
  try {
    const unit = await pool.query(`INSERT INTO units (name, abrev) VALUES ($1, 'kg') RETURNING id`, [`Kilos panel ${stamp}`]);
    const product = await pool.query(
      `INSERT INTO products (name, unit_base_id, min_stock, compulsory_days)
       VALUES ($1, $2, 8, '{}') RETURNING id`,
      [`Tomate panel ${stamp}`, unit.rows[0].id],
    );
    const supplier = await pool.query(
      `INSERT INTO suppliers (name, delivery_days, lead_days, cutoff_time)
       VALUES ($1, '{1,2,3,4,5,6,7}', 1, '12:00') RETURNING id`,
      [`Asentador panel ${stamp}`],
    );
    await pool.query(
      `INSERT INTO product_suppliers (product_id, supplier_id, conversion_to_base, is_preferred) VALUES ($1, $2, 1, TRUE)`,
      [product.rows[0].id, supplier.rows[0].id],
    );
    const session = await pool.query(
      `INSERT INTO count_sessions (status, started_at, closed_at, submitted_at, first_submitted_at, counted_by_name, revision)
       VALUES ('cerrado', now() - interval '2 hours', now() - interval '1 hour', now() - interval '1 hour', now() - interval '1 hour', 'Ana', 1)
       RETURNING id`,
    );
    await pool.query(`INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed) VALUES ($1, $2, 3, TRUE)`, [
      session.rows[0].id,
      product.rows[0].id,
    ]);
  } finally {
    await pool.end();
  }
  return { productName: `Tomate panel ${stamp}`, supplierName: `Asentador panel ${stamp}` };
}

test.describe('Panel', () => {
  test('Hecho collapses the supplier and its products are not suggested again; Deshacer restores it', async ({ page }) => {
    test.setTimeout(90_000);
    const { productName, supplierName } = await plantSupplierWithShortage(Date.now());
    await login(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();

    const block = page.locator(`[data-testid="pedido-proveedor"][data-supplier="${supplierName}"]`);
    await expect(block).toBeVisible({ timeout: 20_000 });
    await expect(block.getByTestId('pedido-row').filter({ hasText: productName })).toContainText('5 kg');

    // The En rotura card filters Estado de los productos, and pressing it again clears the filter.
    const card = page.getByTestId('figure-en_rotura');
    await card.click();
    await expect(card).toHaveAttribute('aria-pressed', 'true');
    const statuses = await page.getByTestId('estado-row').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-status')));
    expect(statuses.length).toBeGreaterThan(0);
    expect(new Set(statuses)).toEqual(new Set(['en_rotura']));
    await card.click();
    await expect(card).toHaveAttribute('aria-pressed', 'false');

    await block.getByRole('button', { name: 'Hecho' }).click();
    const done = page.locator(`[data-testid="pedido-hecho"][data-supplier="${supplierName}"]`);
    await expect(done).toContainText(/Hecho por .+ a las \d{1,2}:\d{2}\. Entrega el /);
    await expect(block).toHaveCount(0);
    await expect(page.getByTestId('pedido-row').filter({ hasText: productName })).toHaveCount(0);

    await done.getByRole('button', { name: 'Deshacer' }).click();
    await expect(block).toBeVisible();
    await expect(done).toHaveCount(0);

    // On a 375px phone the header (Conteo, Historial, Admin) and the page fit without sideways scroll.
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(block).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });

  test('the figure cards keep one size with 0, 3 and 60 products, at 375px and 1280px', async ({ page }) => {
    for (const width of [375, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const heights: number[] = [];
      for (const n of [0, 3, 60]) {
        await page.goto(`/dev/panel-cifras?n=${n}`);
        const cards = page.locator('[data-testid^="figure-"][aria-pressed]');
        await expect(cards).toHaveCount(3);
        for (const box of await cards.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) {
          heights.push(Math.round(box));
        }
        const names = page.getByTestId('figure-en_rotura').getByTestId('figure-names');
        if (n === 0) await expect(names).toHaveText('Ninguno');
        if (n === 3) await expect(names).not.toContainText('más');
        if (n === 60) await expect(names).toContainText('y 57 más');
      }
      expect(new Set(heights).size, `${width}px heights ${heights.join(', ')}`).toBe(1);
    }
  });
});
