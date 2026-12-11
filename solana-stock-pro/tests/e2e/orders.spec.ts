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

async function login(page: Page) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(adminEmail);
  await page.locator('input[type="password"]').fill(adminPassword);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

test('Resumen de pedido now lives in Control de stock; purchase orders stay disabled', async ({ page }) => {
  await login(page);
  await page.goto('/admin/resumen');
  await expect(page).toHaveURL(/\/admin\/control$/);
  await expect(page.getByRole('heading', { name: 'Pedidos por proveedor' })).toBeVisible({ timeout: 15_000 });
  const create = await page.request.post('/api/orders', {
    data: { supplierId: '00000000-0000-4000-8000-000000000001', lines: [{ productId: '00000000-0000-4000-8000-000000000002', quantity: 1 }] },
  });
  expect(create.status()).toBe(410);
});
