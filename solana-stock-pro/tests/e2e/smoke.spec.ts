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

function attachConsoleGuards(page: Page) {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    // Auth bootstrap probes /api/auth/me while logged out; Chromium logs the 401.
    if (/Failed to load resource:.*401/.test(text)) return;
    errors.push(`console: ${text}`);
  });
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  return {
    assertClean() {
      expect(errors, errors.join('\n')).toEqual([]);
    },
  };
}

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

test.describe('smoke', () => {
  test('admin lands on the Panel with Panel|Conteo|Historial segments', { tag: '@smoke' }, async ({ page }) => {
    const consoleGuard = attachConsoleGuards(page);
    await login(page, adminEmail, adminPassword);
    await expect(page).toHaveURL(/\/panel$/);
    await expect(page.getByRole('heading', { name: 'Panel', level: 1 })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Panel' })).toBeVisible();
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Conteo' }).click();
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Principal' });
    await expect(nav.getByRole('link', { name: 'Conteo' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Historial' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Recetas' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Tienda' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Admin' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Fichar' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Ajustes' })).toBeVisible();
    await page.getByRole('link', { name: 'Ajustes' }).click();
    await expect(page).toHaveURL(/\/ajustes\/productos\/?$/);
    await expect(page.getByTestId('ajustes-header-title').getByText('Ajustes', { exact: true })).toBeVisible();
    await page.getByRole('navigation', { name: 'Ajustes' }).getByRole('link', { name: 'Usuarios' }).click();
    await expect(page).toHaveURL(/\/ajustes\/usuarios\/?$/);
    await expect(page.getByRole('heading', { name: 'Usuarios' })).toBeVisible();
    consoleGuard.assertClean();
  });

  test('user lands on Conteo and can open Historial; Recetas redirects', { tag: '@smoke' }, async ({ page }) => {
    const consoleGuard = attachConsoleGuards(page);
    await login(page, userEmail, userPassword);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Principal' });
    await expect(nav.getByRole('link', { name: 'Conteo' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Historial' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Recetas' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Admin' })).toHaveCount(0);
    // The Tienda account never sees the Panel; its /panel route goes back to Conteo.
    await expect(nav.getByRole('link', { name: 'Panel' })).toHaveCount(0);
    await page.goto('/panel');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
    await nav.getByRole('link', { name: 'Historial' }).click();
    await expect(page).toHaveURL(/\/historial\/?$/);
    await expect(page.getByRole('heading', { name: 'Historial' })).toBeVisible();
    await page.goto('/recetas');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
    consoleGuard.assertClean();
  });
});
