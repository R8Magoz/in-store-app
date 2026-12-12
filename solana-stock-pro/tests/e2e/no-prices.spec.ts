import { expect, test, type Page } from '@playwright/test';

/** The app does not use prices: no "€" (and no price field) on these screens. */
const adminEmail = (
  process.env.INITIAL_ADMIN_EMAIL ||
  process.env.E2E_ADMIN_EMAIL ||
  'admin@solana.local'
).trim();
const adminPassword =
  process.env.E2E_ADMIN_PASSWORD ||
  process.env.INITIAL_ADMIN_PASSWORD ||
  'AdminTemp01';

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function expectNoPrices(page: Page) {
  await page.waitForLoadState('networkidle');
  // The supplier's minimum order in euros is an order condition, not a product price (migration
  // 034): its label and its "Pedido mínimo: 150 €" / "mínimo 150 €" wording are allowed.
  const text = (await page.locator('body').innerText())
    .replace(/Pedido mínimo \(€\)/g, '')
    .replace(/[Mm]ínimo:? [\d.,]+ €/g, '');
  expect(text).not.toContain('€');
  expect(text).not.toMatch(/\bprecio\b/i);
}

test.describe('No prices on Productos, Proveedores and the Panel', () => {
  test('no € or price field on these pages', async ({ page }) => {
    test.setTimeout(120_000);
    await login(page, adminEmail, adminPassword);

    await page.goto('/admin/productos');
    await expect(page.getByRole('heading', { name: 'Productos', level: 1 })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-product-name]').first()).toBeVisible({ timeout: 20_000 });
    await expectNoPrices(page);
    // The product form (with its supplier section) shows no price either.
    await page.locator('[data-product-name]').first().locator('button').nth(1).click();
    await expect(page.getByText('Obligatorio los días')).toBeVisible({ timeout: 10_000 });
    await expectNoPrices(page);

    await page.goto('/admin/proveedores');
    await expect(page.getByRole('heading', { name: 'Proveedores', level: 1 })).toBeVisible({ timeout: 20_000 });
    await expectNoPrices(page);

    // Resumen de pedido is now the Panel's Pedidos por proveedor.
    await page.goto('/admin/control');
    await expect(page.getByRole('heading', { name: 'Pedidos por proveedor' })).toBeVisible({ timeout: 20_000 });
    await expectNoPrices(page);
  });
});
