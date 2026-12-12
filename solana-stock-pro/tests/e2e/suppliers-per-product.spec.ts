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
const userEmail = (process.env.E2E_USER_EMAIL || 'user@solana.local').trim();
const userPassword = process.env.E2E_USER_PASSWORD || 'UserTemp01ab';

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible({ timeout: 20_000 });
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function unitId(page: Page) {
  const list = (await (await page.request.get('/api/units')).json()).units as { id: string; abrev?: string }[];
  const kg = list.find((u) => (u.abrev || '').toLowerCase() === 'kg');
  if (kg) return kg.id;
  const created = await page.request.post('/api/units', { data: { name: `Kilogramos prov ${Date.now()}`, abrev: 'kg' } });
  expect(created.ok()).toBeTruthy();
  return (await created.json()).unit.id as string;
}

/**
 * A product still without a supplier: the API no longer creates one (every product needs a
 * supplier), so these stand for older products and go straight into the test database.
 */
async function createProduct(_page: Page, name: string, unit: string) {
  const pg = await import('pg');
  const pool = new pg.default.Pool({ connectionString: resolveTestDatabaseUrl() });
  try {
    const { rows } = await pool.query(
      `INSERT INTO products (name, unit_base_id, min_stock, count_order, is_active) VALUES ($1, $2, 0, 0, TRUE) RETURNING id`,
      [name, unit],
    );
    return rows[0].id as string;
  } finally {
    await pool.end();
  }
}

async function createSupplier(page: Page, name: string) {
  const res = await page.request.post('/api/suppliers', { data: { name } });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).supplier.id as string;
}

async function assign(page: Page, productIds: string[], supplierId: string) {
  const res = await page.request.post('/api/products/preferred-supplier', { data: { productIds, supplierId } });
  expect(res.ok()).toBeTruthy();
}

async function freshSession(page: Page) {
  const open = await (await page.request.get('/api/stock/counts/sessions/open')).json();
  if (open.session?.id) await page.request.post(`/api/stock/counts/sessions/${open.session.id}/cancel`);
  const started = await page.request.post('/api/stock/counts/sessions', { data: {} });
  expect(started.ok()).toBeTruthy();
}

function sinProveedorButton(page: Page) {
  return page.getByRole('group', { name: 'Filtrar por estado' }).getByRole('button', { name: /^Sin proveedor \(\d+\)$/ });
}

async function sinProveedorCount(page: Page) {
  const text = (await sinProveedorButton(page).textContent()) || '';
  return Number(text.match(/\((\d+)\)/)?.[1] ?? NaN);
}

test.describe('Proveedor por producto', () => {
  test('bulk assign changes "Sin proveedor (N)" and Deshacer brings it back', async ({ page }) => {
    test.setTimeout(120_000);
    await login(page, adminEmail, adminPassword);
    const stamp = Date.now();
    const unit = await unitId(page);
    const names = [1, 2, 3].map((i) => `Prov masivo ${i} ${stamp}`);
    for (const n of names) await createProduct(page, n, unit);
    const supplierName = `Proveedor masivo ${stamp}`;
    await createSupplier(page, supplierName);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/admin/productos');
    await expect(page.getByRole('heading', { name: 'Productos', level: 1 })).toBeVisible();
    await expect(sinProveedorButton(page)).toBeVisible();
    // The count is only meaningful once the list has loaded.
    await expect(page.locator(`li[data-product-name="${names[2]}"]`)).toBeVisible({ timeout: 15_000 });
    const before = await sinProveedorCount(page);
    expect(before).toBeGreaterThanOrEqual(3);

    // An admin sees both cues on a row in Ajustes.
    const firstRow = page.locator(`li[data-product-name="${names[0]}"]`);
    await expect(firstRow.getByText('Sin foto', { exact: true })).toBeVisible();
    await expect(firstRow.getByText('Sin proveedor', { exact: true })).toBeVisible();

    await sinProveedorButton(page).click();
    await expect(sinProveedorButton(page)).toHaveAttribute('aria-pressed', 'true');
    for (const n of names) {
      await page.getByRole('checkbox', { name: `Seleccionar ${n}` }).check();
    }
    await page.getByRole('button', { name: 'Asignar proveedor' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Asignar proveedor' })).toBeVisible();
    await dialog.getByLabel('Buscar proveedor').fill(`masivo ${stamp}`);
    await dialog.getByRole('radio', { name: supplierName }).check();
    await dialog.getByRole('button', { name: 'Asignar a 3 productos' }).click();

    await expect(page.getByText('Proveedor asignado a 3 productos')).toBeVisible();
    await expect(sinProveedorButton(page)).toHaveText(`Sin proveedor (${before - 3})`);
    await page.getByRole('button', { name: 'Activos', exact: true }).click();
    await expect(page.locator(`li[data-product-name="${names[0]}"]`)).toContainText(supplierName);

    await page.getByRole('button', { name: 'Deshacer' }).click();
    await expect(page.getByText('Cambio deshecho')).toBeVisible();
    await expect(sinProveedorButton(page)).toHaveText(`Sin proveedor (${before})`);
    await expect(
      page.locator(`li[data-product-name="${names[0]}"]`).getByText('Sin proveedor', { exact: true }),
    ).toBeVisible();
  });

  test('Conteo shows the supplier on its own line under the name; it may truncate, the name never', async ({ page }) => {
    test.setTimeout(120_000);
    await login(page, adminEmail, adminPassword);
    const stamp = Date.now();
    const unit = await unitId(page);
    const shortId = await createProduct(page, `Prov corto ${stamp}`, unit);
    const longName = `Prov largo con nombre de producto bastante extenso ${stamp}`;
    const longId = await createProduct(page, longName, unit);
    const shortSupplier = `B-Grup ${stamp % 1000}`;
    await assign(page, [shortId], await createSupplier(page, shortSupplier));
    await assign(
      page,
      [longId],
      await createSupplier(page, `Distribuciones Mediterráneas del Garraf y Penedès ${stamp % 1000}`),
    );
    await freshSession(page);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día', level: 1 })).toBeVisible({ timeout: 20_000 });
    const card = page.locator(`article[data-product-id="${shortId}"]`);
    // Shown with a non-breaking hyphen (U+2011), so "B-Grup" never splits; the stored name keeps "-".
    await expect(card.getByTestId('conteo-supplier')).toHaveText(shortSupplier.replace('-', '\u2011'));
    await expect(page.locator('body')).not.toContainText('Sin proveedor');
    // "Sin foto" is an Ajustes cue only, for every role.
    await expect(page.locator('body')).not.toContainText('Sin foto');

    await page.setViewportSize({ width: 375, height: 812 });
    const longCard = page.locator(`article[data-product-id="${longId}"]`);
    await longCard.scrollIntoViewIfNeeded();
    const m = await longCard.evaluate((el) => {
      const name = el.querySelector('h3') as HTMLElement;
      const sup = el.querySelector('[data-testid="conteo-supplier"]') as HTMLElement;
      const lh = parseFloat(getComputedStyle(sup).lineHeight);
      return {
        nameClipped: name.scrollWidth > name.clientWidth + 1,
        nameEllipsis: getComputedStyle(name).textOverflow === 'ellipsis',
        supplierHeight: sup.getBoundingClientRect().height,
        supplierLine: lh,
        supplierClipped: sup.scrollWidth > sup.clientWidth + 1,
        supplierEllipsis: getComputedStyle(sup).textOverflow === 'ellipsis',
        supplierBelowName: sup.getBoundingClientRect().top >= name.getBoundingClientRect().bottom - 1,
      };
    });
    expect(m.nameClipped).toBe(false);
    expect(m.nameEllipsis).toBe(false);
    expect(m.supplierBelowName).toBe(true);
    // A long supplier wraps to a second line, like the name: never cut with an ellipsis.
    expect(m.supplierClipped).toBe(false);
    expect(m.supplierEllipsis).toBe(false);
    expect(m.supplierHeight).toBeGreaterThan(m.supplierLine * 1.5);
  });

  test('Tienda sees no admin cues on Conteo', async ({ page }) => {
    test.setTimeout(120_000);
    await login(page, adminEmail, adminPassword);
    const unit = await unitId(page);
    await createProduct(page, `Prov tienda ${Date.now()}`, unit);
    await freshSession(page);
    await page.request.post('/api/auth/logout');
    await page.context().clearCookies();

    await login(page, userEmail, userPassword);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día', level: 1 })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('article[data-product-id]').first()).toBeVisible();
    await expect(page.locator('body')).not.toContainText('Sin foto');
    await expect(page.locator('body')).not.toContainText('Sin proveedor');
  });

  test('Productos on a phone shows long names in full, cues after the second line', async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    const unit = await unitId(page);
    const name = 'Bebida de avena';
    const list = (await (await page.request.get('/api/products?inactive=1&limit=500')).json()).products as {
      name: string;
    }[];
    if (!list.some((p) => p.name === name)) await createProduct(page, name, unit);

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/admin/productos');
    await expect(page.getByRole('heading', { name: 'Productos', level: 1 })).toBeVisible();
    const row = page.locator(`li[data-product-name="${name}"]`).first();
    const nameEl = row.getByTestId('producto-nombre');
    await expect(nameEl).toHaveText(name);
    const m = await nameEl.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        clipped: el.scrollWidth > el.clientWidth + 1,
        ellipsis: cs.textOverflow === 'ellipsis',
        nowrap: cs.whiteSpace === 'nowrap',
      };
    });
    expect(m).toEqual({ clipped: false, ellipsis: false, nowrap: false });
    // The cues are not on the name line.
    await expect(nameEl.getByText('Sin foto')).toHaveCount(0);
    await expect(nameEl.getByText('Sin proveedor')).toHaveCount(0);
  });
});
