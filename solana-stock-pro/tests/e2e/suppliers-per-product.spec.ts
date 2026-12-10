import { expect, test, type Page } from '@playwright/test';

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

async function createProduct(page: Page, name: string, unit: string) {
  const res = await page.request.post('/api/products', {
    data: { name, unitBaseId: unit, minStock: 0, countOrder: 0, isActive: true },
  });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).product.id as string;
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
    await page.goto('/ajustes/productos');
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

  test('Conteo shows the supplier at 1280px and never adds a line at 375px', async ({ page }) => {
    test.setTimeout(120_000);
    await login(page, adminEmail, adminPassword);
    const stamp = Date.now();
    const unit = await unitId(page);
    const shortId = await createProduct(page, `Prov corto ${stamp}`, unit);
    const longId = await createProduct(page, `Prov largo con nombre de producto extenso ${stamp}`, unit);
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
    const supplier = card.getByTestId('conteo-supplier');
    await expect(supplier).toContainText(shortSupplier);
    const shown = await supplier.evaluate((box) => {
      const b = box.getBoundingClientRect();
      const t = (box.firstElementChild as HTMLElement).getBoundingClientRect();
      return { fits: t.right <= b.right + 1 && t.top < b.bottom - 1 };
    });
    expect(shown.fits).toBe(true);
    await expect(page.locator('body')).not.toContainText('Sin proveedor');
    // "Sin foto" is an Ajustes cue only, for every role.
    await expect(page.locator('body')).not.toContainText('Sin foto');

    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(200);
    const lines = page.getByTestId('conteo-info').filter({ has: page.getByTestId('conteo-supplier') });
    const count = await lines.count();
    expect(count).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < count; i++) {
      const r = await lines.nth(i).evaluate((p) => {
        const box = p.querySelector('[data-testid="conteo-supplier"]') as HTMLElement;
        const withSupplier = p.getBoundingClientRect().height;
        box.style.display = 'none';
        const without = p.getBoundingClientRect().height;
        box.style.display = '';
        const b = box.getBoundingClientRect();
        const t = (box.firstElementChild as HTMLElement).getBoundingClientRect();
        const visible = t.top < b.bottom - 1;
        return { withSupplier, without, clean: !visible || t.right <= b.right + 1 };
      });
      expect(Math.abs(r.withSupplier - r.without), `info line ${i} height with and without supplier`).toBeLessThanOrEqual(1);
      expect(r.clean, `info line ${i}: supplier shown whole or not at all`).toBe(true);
    }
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
    await page.goto('/ajustes/productos');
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
