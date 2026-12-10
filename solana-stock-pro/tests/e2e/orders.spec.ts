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

const shotsDir = fs.existsSync('/opt/cursor/artifacts')
  ? '/opt/cursor/artifacts/screenshots'
  : path.join(process.cwd(), 'artifacts/screenshots');

async function login(page: Page) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(adminEmail);
  await page.locator('input[type="password"]').fill(adminPassword);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

async function shot(page: Page, name: string, width: number) {
  fs.mkdirSync(shotsDir, { recursive: true });
  await page.setViewportSize({ width, height: width < 500 ? 812 : 900 });
  await page.waitForTimeout(150);
  await page.screenshot({
    path: path.join(shotsDir, `orders-${name}-${width}.png`),
    fullPage: true,
  });
}

test('admin sees resumen de pedido from latest closed count', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Principal' });
  await expect(nav.getByRole('link', { name: 'Fichar' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: /horario/i })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Planificar pedido' })).toHaveCount(0);
  await shot(page, 'home', 1280);
  await shot(page, 'home', 375);

  await page.goto('/ajustes/resumen');
  await expect(page.getByRole('heading', { name: 'Resumen de pedido' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pedido lanzado' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Usar sugerido' })).toHaveCount(0);

  const empty = page.getByText(/Nada por debajo del mínimo en el último conteo/);
  const copyBtn = page.getByRole('button', { name: 'Copiar lista' });
  // Issue #50: the heading renders before /api/orders/resumen answers. Wait for the
  // loaded state (list or empty copy) instead of reading it on the first frame.
  await expect(copyBtn.or(empty).first()).toBeVisible({ timeout: 15_000 });
  const hasCopy = (await copyBtn.count()) > 0;
  const hasEmpty = await empty.isVisible().catch(() => false);
  expect(hasCopy || hasEmpty).toBeTruthy();

  if (hasCopy) {
    await expect(page.getByText(/Registrado/).first()).toBeVisible();
    await expect(page.getByText(/Mínimo/).first()).toBeVisible();
    await expect(page.getByText(/Faltan/).first()).toBeVisible();
  }

  await shot(page, 'resumen', 1280);
  await shot(page, 'resumen', 375);

  const create = await page.request.post('/api/orders', {
    data: { supplierId: '00000000-0000-4000-8000-000000000001', lines: [{ productId: '00000000-0000-4000-8000-000000000002', quantity: 1 }] },
  });
  expect(create.status()).toBe(410);
});
