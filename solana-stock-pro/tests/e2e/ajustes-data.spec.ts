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
  // Admins land on the Panel and the Tienda account on Conteo; these tests start from Conteo.
  await expect(page).not.toHaveURL(/\/login/);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
}

test.describe('WP2 Admin data', () => {
  test('elevate, Productos compulsory days, Empleados add/rename', async ({ page }) => {
    await login(page, userEmail, userPassword);
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Admin' }).click();
    await page.locator('#encargado-email').fill(adminEmail);
    await page.locator('#encargado-clave').fill(adminPassword);
    await page.getByRole('button', { name: 'Entrar como encargado' }).click();
    await expect(page.getByText(/^Modo encargado: .+, (\d+ min|expira ya)$/)).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/control\/?$/);
    await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Productos' }).click();
    await expect(page).toHaveURL(/\/admin\/productos\/?$/);
    await expect(page.getByRole('heading', { name: 'Productos' })).toBeVisible();
    await page.getByRole('button', { name: 'Nuevo producto' }).click();
    const form = page.locator('form').filter({ has: page.locator('#producto-nombre') });
    await form.locator('#producto-nombre').fill(`E2E Producto ${Date.now()}`);
    // "Obligatorio los días": all 7 chips on by default; Ninguno, then lunes + jueves.
    const lunes = form.getByRole('button', { name: 'lunes', exact: true });
    await expect(lunes).toHaveAttribute('aria-pressed', 'true');
    await form.getByRole('button', { name: 'Ninguno', exact: true }).click();
    await expect(lunes).toHaveAttribute('aria-pressed', 'false');
    await lunes.click();
    await form.getByRole('button', { name: 'jueves', exact: true }).click();
    await expect(lunes).toHaveAttribute('aria-pressed', 'true');
    await expect(form.getByText('Los demás días aparece como opcional.')).toBeVisible();

    await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Empleados' }).click();
    await expect(page).toHaveURL(/\/admin\/empleados\/?$/);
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
