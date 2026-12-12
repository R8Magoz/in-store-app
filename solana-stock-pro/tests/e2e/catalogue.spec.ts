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

async function shot(page: Page, name: string, size: { width: number; height: number }) {
  fs.mkdirSync(shotsDir, { recursive: true });
  await page.setViewportSize(size);
  await page.waitForTimeout(150);
  await page.screenshot({
    path: path.join(shotsDir, `catalogo-${name}-${size.width}x${size.height}.png`),
    fullPage: false,
  });
}

test.describe('catalogue via Productos', () => {
  test('admin manages product under Productos; units under Unidades', { tag: '@smoke' }, async ({ page }) => {
    test.setTimeout(90_000);
    await login(page, adminEmail, adminPassword);
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/admin/productos');
    await expect(page.getByRole('heading', { name: 'Productos' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Familias' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Hacer o elegir foto' })).toHaveCount(0);
    await shot(page, 'productos-list', { width: 1280, height: 800 });
    await shot(page, 'productos-list', { width: 768, height: 1024 });
    await shot(page, 'productos-list', { width: 375, height: 812 });

    await page.getByRole('button', { name: 'Nuevo producto', exact: true }).click();
    const form = page.locator('form').filter({ has: page.locator('#producto-nombre') });
    await expect(form.getByRole('button', { name: 'Hacer o elegir foto' })).toBeVisible();
    await expect(form.locator('#producto-foto')).toHaveAttribute('accept', 'image/*');
    const productName = `E2E Producto ${Date.now()}`;
    await form.locator('#producto-nombre').fill(productName);
    await form.locator('#producto-unidad').selectOption({ index: 1 });
    // Every product needs a supplier: no "Sin proveedor" choice, and saving without one stops.
    await expect(form.locator('#producto-proveedor option', { hasText: 'Sin proveedor' })).toHaveCount(0);
    await form.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(form.getByText('Elige el proveedor del producto')).toBeVisible();
    await form.locator('#producto-proveedor').selectOption({ index: 1 });
    await expect(form.getByText('Elige el proveedor del producto')).toHaveCount(0);
    await form.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.getByText(/Producto (creado|guardado)/)).toBeVisible({ timeout: 15_000 });
    await shot(page, 'productos-form', { width: 1280, height: 800 });
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByText(productName).first()).toBeVisible();

    await page.goto('/admin/unidades');
    await expect(page.getByRole('heading', { name: 'Unidades y familias', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Mínimo por defecto' })).toBeVisible();
    // exact: avoid matching h1 “Unidades y familias”
    await expect(page.getByRole('heading', { name: 'Familias', exact: true })).toBeVisible();
  });

  test('admin Admin tienda redirected; Unidades keeps default min', async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto('/admin/tienda');
    await expect(page).toHaveURL(/\/admin(\/control)?\/?$/);
    await page.goto('/admin/unidades');
    await expect(page.getByRole('heading', { name: 'Mínimo por defecto' })).toBeVisible();
  });

  test('tienda without elevation cannot open productos', { tag: '@smoke' }, async ({ page }) => {
    await login(page, userEmail, userPassword);
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/admin/productos');
    await expect(page).toHaveURL(/\/admin\/?$/);
    await expect(page.getByRole('heading', { name: 'Modo encargado' })).toBeVisible();
  });
});
