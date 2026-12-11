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
  test('admin lands on Conteo with Conteo|Historial|Admin tabs; Admin opens the Panel', { tag: '@smoke' }, async ({ page }) => {
    const consoleGuard = attachConsoleGuards(page);
    await login(page, adminEmail, adminPassword);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Principal' });
    expect(await nav.getByRole('link').allTextContents()).toEqual(['Conteo', 'Historial', 'Admin']);
    await expect(page.getByTestId('store-gear')).toHaveCount(0);
    await nav.getByRole('link', { name: 'Admin' }).click();
    await expect(page).toHaveURL(/\/admin\/control\/?$/);
    await expect(page.getByRole('heading', { name: 'Control de stock', level: 1 })).toBeVisible();
    await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Usuarios' }).click();
    await expect(page).toHaveURL(/\/admin\/usuarios\/?$/);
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
    await expect(nav.getByRole('link', { name: 'Admin' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Panel' })).toHaveCount(0);
    // The Tienda account reaches the Panel only through Modo encargado.
    await page.goto('/panel');
    await expect(page).toHaveURL(/\/admin\/?$/);
    await expect(page.getByRole('heading', { name: 'Modo encargado' })).toBeVisible();
    await page.goto('/');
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
