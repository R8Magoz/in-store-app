import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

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

const shotsDir = fs.existsSync('/opt/cursor/artifacts')
  ? '/opt/cursor/artifacts/screenshots'
  : path.join(process.cwd(), 'artifacts/screenshots');

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function shot(page: Page, name: string, width: number) {
  fs.mkdirSync(shotsDir, { recursive: true });
  await page.setViewportSize({ width, height: width < 500 ? 812 : 900 });
  await page.waitForTimeout(150);
  await page.screenshot({
    path: path.join(shotsDir, `catalogo-${name}-${width}.png`),
    fullPage: true,
  });
}

test.describe('catalogue via Productos', () => {
  test('admin manages product, units and families under Productos', async ({ page }) => {
    test.setTimeout(90_000);
    await login(page, adminEmail, adminPassword);
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/ajustes/productos');
    await expect(page.getByRole('heading', { name: 'Productos' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Unidades' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Familias' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Valores de tienda' })).toBeVisible();
    await shot(page, 'productos', 1280);
    await shot(page, 'productos', 375);

    const productForm = page.locator('form').filter({ has: page.locator('#producto-nombre') });
    await page.getByRole('button', { name: 'Nuevo producto', exact: true }).click();
    const productName = `E2E Producto ${Date.now()}`;
    await page.locator('#producto-nombre').fill(productName);
    await page.locator('#producto-unidad').selectOption({ index: 1 });
    await productForm.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.getByText(/Producto (creado|guardado)/)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(productName).first()).toBeVisible();
  });

  test('admin Ajustes tienda redirected; Productos keeps store defaults', async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto('/ajustes/tienda');
    await expect(page).toHaveURL(/\/ajustes\/productos\/?$/);
    await expect(page.getByRole('heading', { name: 'Valores de tienda' })).toBeVisible();
  });

  test('tienda without elevation cannot open productos', async ({ page }) => {
    await login(page, userEmail, userPassword);
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/ajustes/productos');
    await expect(page).toHaveURL(/\/ajustes\/?$/);
    await expect(page.getByRole('heading', { name: 'Modo encargado' })).toBeVisible();
  });
});
