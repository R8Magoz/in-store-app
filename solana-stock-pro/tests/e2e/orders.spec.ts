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
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await page.locator('input[type="email"]').fill(adminEmail);
  await page.locator('input[type="password"]').fill(adminPassword);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/admin\/?$/);
}

async function shot(page: Page, name: string, width: number) {
  fs.mkdirSync(shotsDir, { recursive: true });
  await page.setViewportSize({ width, height: width < 500 ? 812 : 900 });
  await page.waitForTimeout(200);
  await page.screenshot({
    path: path.join(shotsDir, `orders-${name}-${width}.png`),
    fullPage: true,
  });
}

test('admin plans a supplier order and receives it into stock', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('heading', { name: 'Inicio' })).toBeVisible();
  await expect(page.getByText('Control de stock de la tienda')).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Administración' });
  await expect(nav.getByRole('link', { name: 'Fichar' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: /horario/i })).toHaveCount(0);
  await shot(page, 'home', 1280);
  await shot(page, 'home', 375);

  await nav.getByRole('link', { name: 'Planificar pedido' }).click();
  await expect(page.getByRole('heading', { name: 'Planificar pedido' })).toBeVisible();
  const block = page.locator('section').filter({
    has: page.getByRole('heading', { name: 'Distribuciones Mediterráneo' }),
  });
  const harina = block.locator('li').filter({ hasText: 'Harina de Almendra Ecológica' });
  await expect(harina).toBeVisible();
  const actText = (await harina.locator('p', { hasText: 'Act ' }).textContent()) || '';
  const current = Number((actText.match(/Act\s+([\d.,]+)/)?.[1] || '0').replace(/\./g, '').replace(',', '.'));
  await shot(page, 'plan', 1280);
  await shot(page, 'plan', 375);

  await harina.getByLabel('Cantidad de Harina de Almendra Ecológica').fill('1');
  await block.getByRole('button', { name: 'Pedido lanzado' }).click();
  await expect(page.getByText('Pedido lanzado — Distribuciones Mediterráneo')).toBeVisible();

  await page.getByRole('main').getByRole('link', { name: 'Historial de pedidos' }).click();
  await expect(page.getByRole('heading', { name: 'Historial de pedidos' })).toBeVisible();
  await page.getByRole('button', { name: /Distribuciones Mediterráneo/ }).first().click();
  await shot(page, 'detail', 1280);
  await page.getByRole('button', { name: 'Recibir en stock' }).click();
  await expect(page.getByText('Recepción registrada')).toBeVisible();
  await expect(page.getByText('Recibido', { exact: true })).toBeVisible();

  await nav.getByRole('link', { name: 'Stock' }).click();
  await page.getByPlaceholder('Buscar…').fill('Harina de Almendra');
  await expect(page.getByRole('button', { name: /Harina de Almendra Ecológica/ })).toContainText(
    String(current + 1),
  );
});
