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

const AJUSTES_LINKS = [
  { label: 'Productos', path: /\/ajustes\/productos\/?$/ },
  { label: 'Unidades y familias', path: /\/ajustes\/unidades\/?$/ },
  { label: 'Empleados', path: /\/ajustes\/empleados\/?$/ },
  { label: 'Proveedores', path: /\/ajustes\/proveedores\/?$/ },
  { label: 'Usuarios', path: /\/ajustes\/usuarios\/?$/ },
  { label: 'Email diario', path: /\/ajustes\/email-diario\/?$/ },
  { label: 'Exportar a Excel', path: /\/ajustes\/exportar\/?$/ },
] as const;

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

async function assertAjustesChrome(page: Page) {
  await expect(page.getByRole('button', { name: 'Volver al conteo' })).toBeVisible();
  await expect(page.getByTestId('ajustes-header-title').getByText('Ajustes', { exact: true })).toBeVisible();
  const desktopNav = page.getByRole('navigation', { name: 'Ajustes' });
  const phoneMenu = page.getByRole('button', { name: 'Elegir sección de Ajustes' });
  const hasDesktop = await desktopNav.isVisible().catch(() => false);
  const hasPhone = await phoneMenu.isVisible().catch(() => false);
  expect(hasDesktop || hasPhone).toBeTruthy();
  if (hasDesktop) {
    for (const item of AJUSTES_LINKS) {
      await expect(desktopNav.getByRole('link', { name: item.label })).toBeVisible();
    }
    const logoutBtn = desktopNav.getByRole('button', { name: 'Cerrar sesión', exact: true });
    await expect(logoutBtn).toBeVisible();
    await expect(logoutBtn).toHaveClass(/btn-danger/);
  }
}

test.describe('Ajustes layout', () => {
  test('cerrar sesión asks for confirmation', { tag: '@smoke' }, async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto('/ajustes');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('navigation', { name: 'Ajustes' }).getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: '¿Cerrar sesión?' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cerrar sesión', exact: true })).toBeVisible();
    expect(await page.content()).not.toContain('de la tablet');
    await expect(dialog.getByText(/cuenta Tienda/)).toBeVisible();
    fs.mkdirSync(shotsDir, { recursive: true });
    await page.screenshot({
      path: path.join(shotsDir, 'ajustes-logout-dialog-1280x800.png'),
      fullPage: false,
    });
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/\/ajustes/);
  });

  test('every Ajustes link keeps header and sidebar; screenshots', async ({ page }) => {
    test.setTimeout(120_000);
    await login(page, adminEmail, adminPassword);
    await page.goto('/ajustes');
    await expect(page).toHaveURL(/\/ajustes\/productos\/?$/);
    await assertAjustesChrome(page);

    for (const item of AJUSTES_LINKS) {
      const desktopNav = page.getByRole('navigation', { name: 'Ajustes' });
      if (await desktopNav.isVisible()) {
        await desktopNav.getByRole('link', { name: item.label }).click();
      } else {
        await page.getByRole('button', { name: 'Elegir sección de Ajustes' }).click();
        await page.getByRole('listbox').getByRole('link', { name: item.label }).click();
      }
      await expect(page).toHaveURL(item.path);
      await assertAjustesChrome(page);

      fs.mkdirSync(shotsDir, { recursive: true });
      const slug = item.label.toLowerCase().replace(/\s+/g, '-');
      for (const size of [
        { width: 1280, height: 800 },
        { width: 768, height: 1024 },
      ]) {
        await page.setViewportSize(size);
        await page.waitForTimeout(150);
        await page.screenshot({
          path: path.join(shotsDir, `ajustes-${slug}-${size.width}x${size.height}.png`),
          fullPage: false,
        });
      }
      await page.setViewportSize({ width: 1280, height: 800 });
    }
  });
});
