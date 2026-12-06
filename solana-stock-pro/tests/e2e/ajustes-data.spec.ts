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
const userEmail = (process.env.E2E_USER_EMAIL || 'user@solana.local').trim();
const userPassword = process.env.E2E_USER_PASSWORD || 'UserTemp01ab';

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
}

test.describe('WP2 Ajustes data', () => {
  test('elevate → Productos frequency/weekday and Empleados add/rename', async ({ page }) => {
    await login(page, userEmail, userPassword);
    await page.getByRole('link', { name: 'Ajustes' }).click();
    await page.locator('#encargado-email').fill(adminEmail);
    await page.locator('#encargado-clave').fill(adminPassword);
    await page.getByRole('button', { name: 'Entrar como encargado' }).click();
    await expect(page.getByText(/Ajustes · Modo encargado:/)).toBeVisible();

    await page.getByRole('link', { name: 'Productos' }).click();
    await expect(page).toHaveURL(/\/ajustes\/productos\/?$/);
    await expect(page.getByRole('heading', { name: 'Productos' })).toBeVisible();
    await page.getByRole('button', { name: 'Nuevo producto' }).click();
    await page.locator('#producto-nombre').fill(`E2E Producto ${Date.now()}`);
    await page.locator('#producto-freq').selectOption('weekly');
    await expect(page.locator('#producto-weekday')).toBeVisible();
    await page.locator('#producto-weekday').selectOption('3');

    await page.getByRole('banner').getByRole('link', { name: /Ajustes ·/ }).click();
    await page.getByRole('link', { name: 'Empleados' }).click();
    await expect(page).toHaveURL(/\/ajustes\/empleados\/?$/);
    const empName = `E2E Emp ${Date.now()}`;
    await page.locator('#empleado-nombre').fill(empName);
    await page.getByRole('button', { name: 'Añadir' }).click();
    await expect(page.getByText(empName)).toBeVisible();
    await page.getByRole('button', { name: 'Renombrar' }).first().click();
    await page.getByLabel('Nuevo nombre').fill(`${empName} bis`);
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText(`${empName} bis`)).toBeVisible();
  });
});
