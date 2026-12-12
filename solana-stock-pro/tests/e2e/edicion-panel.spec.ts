import { expect, test, type Page } from '@playwright/test';
import { supplierLinks } from './supplier-link';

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

test.describe('Productos and Proveedores: the edit panel', () => {
  test('laptop: Proveedores opens on the first supplier, switches on click, and the contact field follows Cómo se pide', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await login(page);
    const stamp = Date.now();
    // Two suppliers so there is a second one to switch to.
    for (const name of [`Panel A ${stamp}`, `Panel B ${stamp}`]) {
      expect((await page.request.post('/api/suppliers', { data: { name } })).ok()).toBeTruthy();
    }
    await page.goto('/admin/proveedores');
    const rows = page.getByTestId('supplier-row');
    await expect(rows.first()).toBeVisible({ timeout: 20_000 });
    const name = page.locator('#prov-nombre');
    // Open on load, on the first supplier of the list, with no Cerrar.
    const firstName = (await rows.first().locator('span').first().innerText()).trim();
    await expect(name).toHaveValue(firstName.replace(/‑/g, '-'));
    await expect(page.getByRole('button', { name: 'Cerrar', exact: true })).toBeHidden();

    const second = rows.filter({ hasText: `Panel B ${stamp}` });
    await second.click();
    await expect(name).toHaveValue(`Panel B ${stamp}`);

    const como = page.locator('#prov-como');
    const contact = page.locator('#prov-como-contacto');
    await como.selectOption('');
    await expect(contact).toHaveCount(0);
    for (const [method, label, type] of [
      ['portal', 'Enlace del portal', 'url'],
      ['email', 'Email para pedir', 'email'],
      ['whatsapp', 'Número de WhatsApp', 'tel'],
      ['telefono', 'Teléfono para pedir', 'tel'],
    ] as const) {
      await como.selectOption(method);
      await expect(page.getByLabel(label, { exact: true })).toBeVisible();
      await expect(contact).toHaveAttribute('type', type);
    }
  });

  test('laptop: Productos opens on the first product; phone keeps list then edit view', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await login(page);
    // At least one product, so there is a first item to open.
    const { units } = await (await page.request.get('/api/units')).json();
    expect(
      (await page.request.post('/api/products', { data: { suppliers: await supplierLinks(page), name: `Panel producto ${Date.now()}`, unitBaseId: units[0].id, minStock: 0 } })).ok(),
    ).toBeTruthy();
    await page.goto('/admin/productos');
    await expect(page.getByRole('heading', { name: 'Editar producto' })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#productos-buscar')).toBeVisible();

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/admin/productos');
    await expect(page.locator('#productos-buscar')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('heading', { name: 'Editar producto' })).toHaveCount(0);
  });
});
