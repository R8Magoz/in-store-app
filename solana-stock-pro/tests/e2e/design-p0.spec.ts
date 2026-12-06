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
  ? '/opt/cursor/artifacts/design-p0'
  : path.join(process.cwd(), 'artifacts/design-p0');

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function shot(page: Page, name: string, size: { width: number; height: number }) {
  fs.mkdirSync(shotsDir, { recursive: true });
  await page.setViewportSize(size);
  await page.waitForTimeout(200);
  await page.screenshot({
    path: path.join(shotsDir, `${name}-${size.width}x${size.height}.png`),
    fullPage: true,
  });
}

test.describe('design review P0', () => {
  test('tienda ajustes shows only Modo encargado before elevation', async ({ page }) => {
    await login(page, userEmail, userPassword);
    await page.goto('/ajustes');
    await expect(page.getByRole('heading', { name: 'Modo encargado' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cambiar contraseña' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Cerrar sesión de la tablet' })).toHaveCount(0);
    await shot(page, '06-modo-encargado-only', { width: 375, height: 812 });
    await shot(page, '06-modo-encargado-only', { width: 1024, height: 768 });
  });

  test('Exportar validation is Field error without Reintentar', async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto('/ajustes/exportar');
    await page.locator('#export-desde').fill('2026-12-10');
    await page.locator('#export-hasta').fill('2026-12-01');
    await page.getByRole('button', { name: 'Descargar Excel' }).click();
    await expect(page.getByText(/Desde debe ser anterior/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reintentar' })).toHaveCount(0);
    await shot(page, '13-exportar-validation', { width: 375, height: 812 });
    await shot(page, '13-exportar-validation', { width: 1024, height: 768 });
  });

  test('Conteo negative input shows inline error without Reintentar', async ({ page }) => {
    test.setTimeout(60_000);
    await login(page, userEmail, userPassword);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible({ timeout: 30_000 });
    // Cancel any leftover closed session via reopen / start.
    const start = page.getByRole('button', { name: /Empezar conteo|Reabrir conteo|Continuar/i });
    if (await start.isVisible().catch(() => false)) {
      await start.click();
    }
    const card = page.locator('article').first();
    const input = card.locator('input[inputmode="decimal"]');
    await expect(input).toBeEnabled({ timeout: 30_000 });
    await input.fill('-3');
    // onChange shows inline field error; Guardar also validates without Reintentar.
    await expect(card.getByText(/Introduce un número positivo/i)).toBeVisible();
    await card.getByRole('button', { name: 'Guardar' }).click();
    await expect(card.getByRole('button', { name: 'Reintentar' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Reintentar' })).toHaveCount(0);
    await shot(page, '02-conteo-validation-neg', { width: 375, height: 812 });
  });

  test('Proveedores title and Resumen empty/copy', async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto('/ajustes/proveedores');
    await expect(page.getByRole('heading', { name: 'Proveedores' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Directorio' })).toHaveCount(0);
    await shot(page, '10-proveedores', { width: 375, height: 812 });
    await shot(page, '10-proveedores', { width: 1024, height: 768 });

    await page.goto('/ajustes/resumen');
    await expect(page.getByRole('heading', { name: 'Resumen de pedido' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pedido lanzado' })).toHaveCount(0);
    await shot(page, '12-resumen', { width: 375, height: 812 });
    await shot(page, '12-resumen', { width: 1024, height: 768 });
  });
});
