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
      for (const label of ['Conteo', 'Historial']) {
        const link = nav.getByRole('link', { name: label });
        await expect(link).toBeVisible();
        const box = await link.boundingBox();
        expect(box, label).toBeTruthy();
        expect(box!.height, `${label} height`).toBeGreaterThanOrEqual(44);
      }
      await expect(nav.getByRole('link', { name: 'Recetas' })).toHaveCount(0);

      const gear = page.getByRole('link', { name: 'Ajustes' });
      await expect(gear).toBeVisible();
      const gearBox = await gear.boundingBox();
      expect(gearBox!.height).toBeGreaterThanOrEqual(44);
      expect(gearBox!.width).toBeGreaterThanOrEqual(44);

      await expect(page.getByRole('banner').getByRole('button', { name: 'Salir' })).toHaveCount(0);
    });
  }

  test('tienda without elevation cannot open admin usuarios', { tag: '@smoke' }, async ({ page }) => {
    await login(page, userEmail, userPassword);
    await page.goto('/admin/usuarios');
    await expect(page).toHaveURL(/\/ajustes\/?$/);
    await expect(page.getByRole('heading', { name: 'Modo encargado' })).toBeVisible();
  });

  test('modo encargado elevates then opens usuarios in Ajustes layout', async ({ page }) => {
    await login(page, userEmail, userPassword);
    await page.getByRole('link', { name: 'Ajustes' }).click();
    await expect(page.getByRole('heading', { name: 'Modo encargado' })).toBeVisible();
    await page.locator('#encargado-email').fill(adminEmail);
    await page.locator('#encargado-clave').fill(adminPassword);
    await page.getByRole('button', { name: 'Entrar como encargado' }).click();
    await expect(page.getByText(/^Modo encargado: .+, (\d+ min|expira ya)$/)).toBeVisible();
    await expect(page).toHaveURL(/\/ajustes\/productos\/?$/);
    await page.getByRole('navigation', { name: 'Ajustes' }).getByRole('link', { name: 'Usuarios' }).click();
    await expect(page).toHaveURL(/\/ajustes\/usuarios\/?$/);
    await expect(page.getByRole('heading', { name: 'Usuarios' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Oficina' })).toHaveCount(0);
    await expect(page.getByText(/^Modo encargado: .+, (\d+ min|expira ya)$/)).toBeVisible();

    await page.getByRole('button', { name: 'Volver al conteo' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
    await page.getByRole('link', { name: 'Ajustes' }).click();
    await expect(page.getByRole('heading', { name: 'Modo encargado' })).toBeVisible();
  });

  test('/recetas redirects to conteo', async ({ page }) => {
    await login(page, userEmail, userPassword);
    await page.goto('/recetas');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
  });
});
