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

test('admin plans a supplier order and receives it into stock', async ({ page }) => {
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
  const block = page.locator('section').filter({
    has: page.getByRole('heading', { name: 'Obrador local (Enrich, Ballbeni)' }),
  });
  const line = block.locator('li').filter({ hasText: 'Croissant (unidad)' });
  await expect(line).toBeVisible();
  const regText = (await line.locator('p', { hasText: 'Registrado' }).textContent()) || '';
  const current = Number(
    (regText.match(/Registrado\s+([\d.,]+)/)?.[1] || '0').replace(/\./g, '').replace(',', '.'),
  );
  await shot(page, 'plan', 1280);
  await shot(page, 'plan', 375);

  await line.getByLabel('Cantidad de Croissant (unidad)').fill('1');
  await block.getByRole('button', { name: 'Pedido lanzado' }).click();
  await expect(page.getByText('Pedido lanzado — Obrador local (Enrich, Ballbeni)')).toBeVisible();

  // Pedidos UI is hidden from Ajustes; receive via API.
  const ordersRes = await page.request.get('/api/orders');
  expect(ordersRes.ok()).toBeTruthy();
  const orders = (await ordersRes.json()).orders as { id: string; status: string }[];
  const pending = orders.find((o) => o.status === 'enviado') || orders[0];
  expect(pending).toBeTruthy();
  const received = await page.request.post(`/api/orders/${pending!.id}/receive`);
  expect(received.ok()).toBeTruthy();

  const stockRes = await page.request.get('/api/stock');
  const stockBody = await stockRes.json();
  const croissant = (stockBody.products as { name: string; quantity: number }[]).find((p) =>
    p.name.includes('Croissant'),
  );
  expect(croissant).toBeTruthy();
  expect(croissant!.quantity).toBe(current + 1);
});
