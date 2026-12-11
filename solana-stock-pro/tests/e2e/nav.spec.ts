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
  // Everyone lands on Conteo, admins included.
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
}

const viewports = [
  { name: 'phone', width: 375, height: 812 },
  { name: 'tablet-portrait', width: 768, height: 1024 },
  { name: 'tablet-landscape', width: 1024, height: 768 },
  { name: 'desktop', width: 1280, height: 800 },
] as const;

test.describe('nav shell', () => {
  for (const vp of viewports) {
    test(`no horizontal overflow at ${vp.name} (${vp.width}×${vp.height})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await login(page, userEmail, userPassword);
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
      expect(scrollWidth, `overflow at ${vp.name}`).toBeLessThanOrEqual(clientWidth + 1);

      const nav = page.getByRole('navigation', { name: 'Principal' });
      for (const label of ['Conteo', 'Historial', 'Admin']) {
        const link = nav.getByRole('link', { name: label });
        await expect(link).toBeVisible();
        const box = await link.boundingBox();
        expect(box, label).toBeTruthy();
        expect(box!.height, `${label} height`).toBeGreaterThanOrEqual(44);
      }
      await expect(nav.getByRole('link', { name: 'Recetas' })).toHaveCount(0);

      // No gear any more: Admin is a tab.
      await expect(page.getByTestId('store-gear')).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Ajustes' })).toHaveCount(0);

      await expect(page.getByRole('banner').getByRole('button', { name: 'Salir' })).toHaveCount(0);
    });
  }

  test('tienda without elevation cannot open admin usuarios', { tag: '@smoke' }, async ({ page }) => {
    await login(page, userEmail, userPassword);
    await page.goto('/admin/usuarios');
    await expect(page).toHaveURL(/\/admin\/?$/);
    await expect(page.getByRole('heading', { name: 'Modo encargado' })).toBeVisible();
  });

  test('Tienda presses Admin, gets the password form, and after logging in sees the Panel', { tag: '@smoke' }, async ({ page }) => {
    await login(page, userEmail, userPassword);
    const tabs = page.getByRole('navigation', { name: 'Principal' });
    await tabs.getByRole('link', { name: 'Admin' }).click();
    await expect(page).toHaveURL(/\/admin\/?$/);
    await expect(page.getByRole('heading', { name: 'Modo encargado' })).toBeVisible();
    await page.locator('#encargado-email').fill(adminEmail);
    await page.locator('#encargado-clave').fill(adminPassword);
    await page.getByRole('button', { name: 'Entrar como encargado' }).click();
    await expect(page).toHaveURL(/\/admin\/control\/?$/);
    await expect(page.getByRole('heading', { name: 'Control de stock', level: 1 })).toBeVisible();
    await expect(tabs.getByRole('link', { name: 'Admin' })).toHaveClass(/bg-sol/);
    await expect(page.getByText(/^Modo encargado: .+, (\d+ min|expira ya)$/)).toBeVisible();
  });

  test('modo encargado opens usuarios in the Admin menu; Conteo ends it', async ({ page }) => {
    await login(page, userEmail, userPassword);
    const tabs = page.getByRole('navigation', { name: 'Principal' });
    await tabs.getByRole('link', { name: 'Admin' }).click();
    await page.locator('#encargado-email').fill(adminEmail);
    await page.locator('#encargado-clave').fill(adminPassword);
    await page.getByRole('button', { name: 'Entrar como encargado' }).click();
    await expect(page).toHaveURL(/\/admin\/control\/?$/);
    await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Usuarios' }).click();
    await expect(page).toHaveURL(/\/admin\/usuarios\/?$/);
    await expect(page.getByRole('heading', { name: 'Usuarios' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Oficina' })).toHaveCount(0);
    await expect(page.getByText(/^Modo encargado: .+, (\d+ min|expira ya)$/)).toBeVisible();

    await tabs.getByRole('link', { name: 'Conteo' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
    await tabs.getByRole('link', { name: 'Admin' }).click();
    await expect(page.getByRole('heading', { name: 'Modo encargado' })).toBeVisible();
  });

  test('admins land on Conteo and the Admin tab opens the Panel; old routes redirect', async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Admin' }).click();
    await expect(page).toHaveURL(/\/admin\/control\/?$/);
    await expect(page.getByRole('heading', { name: 'Control de stock', level: 1 })).toBeVisible();
    const menu = page.getByRole('navigation', { name: 'Admin' });
    const labels = await menu.getByRole('link').allTextContents();
    expect(labels).toEqual([
      'Control de stock', 'Tendencias', 'Productos', 'Unidades y familias', 'Empleados', 'Proveedores',
      'Usuarios', 'Email diario', 'Conteos', 'Exportar a Excel', 'Contraseña',
    ]);
    await expect(menu.getByRole('button', { name: 'Cerrar sesión', exact: true })).toBeVisible();
    await page.goto('/admin/usuarios');
    await expect(page).toHaveURL(/\/admin\/usuarios\/?$/);
    await page.goto('/panel');
    await expect(page).toHaveURL(/\/admin\/control\/?$/);
    await page.goto('/ajustes');
    await expect(page).toHaveURL(/\/admin\/control\/?$/);
  });

  test('/recetas redirects to conteo', async ({ page }) => {
    await login(page, userEmail, userPassword);
    await page.goto('/recetas');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
  });
});
