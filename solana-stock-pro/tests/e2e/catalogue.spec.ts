import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

const shotsDir = (() => {
  const preferred = '/opt/cursor/artifacts/screenshots';
  if (fs.existsSync('/opt/cursor/artifacts')) return preferred;
  return path.join(path.dirname(fileURLToPath(import.meta.url)), '../../artifacts/screenshots');
})();

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

async function shot(page: Page, name: string, width: number) {
  fs.mkdirSync(shotsDir, { recursive: true });
  await page.setViewportSize({ width, height: width < 500 ? 812 : 900 });
  await page.waitForTimeout(200);
  await page.screenshot({
    path: path.join(shotsDir, `catalogo-${name}-${width}.png`),
  });
}

test.describe('catalogue', () => {
  test('admin creates product with 2 suppliers, swaps preferred, deactivates', async ({ page }) => {
    test.setTimeout(90_000);
    await login(page, adminEmail, adminPassword);
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/admin/catalogo');
    await expect(page.getByRole('heading', { name: 'Catálogo' })).toBeVisible();

    await page.getByRole('tab', { name: 'Productos' }).click();
    await shot(page, 'tab-productos', 1280);
    await shot(page, 'tab-productos', 375);

    await page.getByRole('tab', { name: 'Familias' }).click();
    await expect(page.getByRole('button', { name: 'Editar' }).first()).toBeVisible();
    await shot(page, 'tab-familias', 1280);
    await shot(page, 'tab-familias', 375);

    await page.getByRole('tab', { name: 'Unidades' }).click();
    await shot(page, 'tab-unidades', 1280);
    await shot(page, 'tab-unidades', 375);

    await page.getByRole('tab', { name: 'Proveedores' }).click();
    await shot(page, 'tab-proveedores', 1280);
    await shot(page, 'tab-proveedores', 375);

    // Need ≥2 suppliers for the product links
    const supplierRows = page.locator('ul > li');
    const before = await supplierRows.count();
    for (let i = before; i < 2; i++) {
      await page.getByRole('button', { name: '+ Nuevo' }).click();
      await expect(page.getByText('Proveedor creado')).toBeVisible();
    }

    await page.getByRole('tab', { name: 'Productos' }).click();
    const productName = `E2E Producto ${Date.now()}`;
    await page.getByRole('button', { name: '+ Nuevo' }).click();
    await expect(page.getByRole('button', { name: 'Editar' })).toBeVisible();
    await page.getByRole('button', { name: 'Editar' }).click();

    // Do not use input.inp.first() — that hits the search box.
    await page
      .locator('label', { hasText: /^Nombre$/ })
      .locator('xpath=following-sibling::input[contains(@class,"inp")]')
      .fill(productName);
    await expect(
      page.locator('label', { hasText: /^Nombre$/ }).locator('xpath=following-sibling::input'),
    ).toHaveValue(productName);

    await page.getByRole('button', { name: '+ Proveedor' }).click();
    await page.getByRole('button', { name: '+ Proveedor' }).click();

    const rows = page.locator('table tbody tr');
    await expect(rows).toHaveCount(2);

    // Distinct suppliers if selects defaulted to the same
    const select0 = rows.nth(0).locator('select');
    const select1 = rows.nth(1).locator('select');
    const opt0 = await select0.locator('option').nth(0).getAttribute('value');
    const opt1 = await select1.locator('option').nth(1).getAttribute('value');
    if (opt0) await select0.selectOption(opt0);
    if (opt1) await select1.selectOption(opt1);

    await rows.nth(0).locator('input[type="number"]').nth(1).fill('11.50');
    await rows.nth(1).locator('input[type="number"]').nth(1).fill('22.50');
    await rows.nth(1).getByRole('radio', { name: 'Preferido' }).click({ force: true });

    // EditModeBar is fixed at the bottom — avoid full-page shots with huge supplier <select>s.
    await page.getByRole('button', { name: 'Guardar', exact: true }).last().click();
    await expect(page.getByText('Producto guardado')).toBeVisible({ timeout: 15_000 });

    await page.getByRole('button', { name: 'Editar' }).click();
    await page.locator('table tbody tr').nth(0).getByRole('radio', { name: 'Preferido' }).click({ force: true });
    await page.getByRole('button', { name: 'Guardar', exact: true }).last().click();
    await expect(page.getByText('Producto guardado')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('table tbody tr').nth(0)).toContainText('★');

    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Desactivar' }).click();
    await expect(page.getByRole('tab', { name: 'Productos' })).toBeVisible();
  });

  test('admin Ajustes screenshots', async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/admin/ajustes');
    await expect(page.getByRole('heading', { name: 'Ajustes' })).toBeVisible();
    await shot(page, 'ajustes', 1280);
    await shot(page, 'ajustes', 375);
    await page.getByRole('button', { name: 'Editar' }).click();
    await shot(page, 'ajustes-edit', 1280);
    await shot(page, 'ajustes-edit', 375);
  });

  test('user portal products has no Editar or prices', async ({ page }) => {
    await login(page, userEmail, userPassword);
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/tienda/productos');
    await expect(page.getByRole('heading', { name: 'Productos' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0);
    await expect(page.getByText(/precio/i)).toHaveCount(0);
    const body = await page.locator('main').innerText();
    expect(body).not.toMatch(/\b\d+[.,]\d{2}\b/);
  });
});
