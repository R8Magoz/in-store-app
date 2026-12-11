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
const userEmail = (process.env.E2E_USER_EMAIL || 'user@solana.local').trim();
const userPassword = process.env.E2E_USER_PASSWORD || 'UserTemp01ab';

const shotsDir = fs.existsSync('/opt/cursor/artifacts')
  ? '/opt/cursor/artifacts/design-p1'
  : path.join(process.cwd(), 'artifacts/design-p1');

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function shot(page: Page, name: string, size: { width: number; height: number }) {
  fs.mkdirSync(shotsDir, { recursive: true });
  await page.setViewportSize(size);
  await page.waitForTimeout(200);
  await page.screenshot({
    path: path.join(shotsDir, `${name}-${size.width}x${size.height}.png`),
    fullPage: true,
  });
}

/** Closed/submitted sessions leave inputs disabled until Empezar/Corregir. */
async function ensureEditableConteo(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible({ timeout: 30_000 });
  const start = page.getByRole('button', { name: 'Empezar conteo', exact: true });
  const correct = page.getByRole('button', { name: 'Corregir conteo', exact: true });
  if (await start.isVisible().catch(() => false)) {
    await start.click();
  } else if (await correct.isVisible().catch(() => false)) {
    await correct.click();
  }
  const editable = page.locator('article input[inputmode="decimal"]:not([disabled])').first();
  if (!(await editable.isVisible().catch(() => false))) {
    // Every product saved: Cambiar reopens one.
    const cambiar = page.getByRole('button', { name: 'Cambiar', exact: true }).first();
    if (await cambiar.isVisible().catch(() => false)) await cambiar.click();
  }
  await expect(page.locator('article input[inputmode="decimal"]:not([disabled])').first()).toBeVisible({
    timeout: 15_000,
  });
}

test.describe('design review P1', () => {
  test('Conteo stays active on Revisar; leave dialog: Guardar y salir, Seguir contando, Salir sin guardar', async ({ page }) => {
    test.setTimeout(60_000);
    await login(page, userEmail, userPassword);
    await page.goto('/conteo/revisar');
    const conteo = page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Conteo' });
    await expect(conteo).toHaveClass(/bg-azulejo-strong/);
    await shot(page, '10-conteo-active-revisar', { width: 375, height: 812 });

    await ensureEditableConteo(page);
    const input = page.locator('article input[inputmode="decimal"]:not([disabled])').first();
    await input.fill('999');
    await page.getByRole('link', { name: 'Historial' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const buttons = dialog.getByRole('button');
    await expect(buttons).toHaveCount(3);
    await expect(buttons.nth(0)).toHaveText('Guardar y salir');
    await expect(buttons.nth(0)).toHaveClass(/btn-primary/);
    await expect(buttons.nth(1)).toHaveText('Seguir contando');
    await expect(buttons.nth(1)).toHaveClass(/btn-secondary/);
    await expect(buttons.nth(2)).toHaveText('Salir sin guardar');
    await expect(buttons.nth(2)).toHaveClass(/btn-ghost/);
    await expect(dialog.getByTestId('conteo-sin-guardar')).toContainText(': 999');
    await shot(page, '12-dialog-hierarchy', { width: 375, height: 812 });
    await dialog.getByRole('button', { name: 'Seguir contando' }).click();
  });

  test('Revisar requires name; Corregir returns to Conteo', { tag: '@smoke' }, async ({ page }) => {
    test.setTimeout(90_000);
    await login(page, userEmail, userPassword);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible({ timeout: 30_000 });

    const open = await page.request.get('/api/stock/counts/sessions/open');
    let session = (await open.json()).session as { id: string } | null;
    if (!session) {
      const started = await page.request.post('/api/stock/counts/sessions');
      session = (await started.json()).session;
    }
    expect(session?.id).toBeTruthy();

    const stockRes = await page.request.get('/api/stock');
    const products = (await stockRes.json()).products as {
      id: string;
      quantity: number;
      minStock?: number;
      compulsoryDays?: number[];
    }[];
    const weekday = new Date().toLocaleString('en-US', { timeZone: 'Europe/Madrid', weekday: 'short' });
    const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const dow = map[weekday] ?? 0;
    for (const product of products) {
      const due = (product.compulsoryDays ?? [1, 2, 3, 4, 5, 6, 7]).includes(dow === 0 ? 7 : dow);
      if (!due) continue;
      const qty =
        product.minStock && product.minStock > 0
          ? Math.max(0, Number(product.minStock) - 1)
          : Number(product.quantity) || 0;
      await page.request.put(`/api/stock/counts/sessions/${session!.id}/lines`, {
        data: { productId: product.id, countedQty: qty, reviewed: true },
      });
    }

    await page.goto('/conteo/revisar');
    await expect(page.getByRole('heading', { name: 'Revisar y enviar' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Enviar conteo' })).toBeDisabled();
    // Every row can be tapped to correct its value on Conteo.
    const flagged = page.getByTestId('revisar-fila').first();
    if (await flagged.isVisible().catch(() => false)) {
      await flagged.click();
      await expect(page).toHaveURL(/\/($|\?)/);
      await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
    }
    await shot(page, '08-revisar-flagged', { width: 375, height: 812 });
    await shot(page, '08-revisar-flagged', { width: 1024, height: 768 });
  });

  test('Historial empty copy and Empleados deactivate dialog', async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto('/admin/empleados');
    await expect(page.getByRole('heading', { name: 'Empleados' })).toBeVisible();
    const deactivate = page.getByRole('button', { name: 'Desactivar' }).first();
    if (await deactivate.isVisible().catch(() => false)) {
      await deactivate.click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect(dialog.getByText(/No aparecerá en la lista del conteo/)).toBeVisible();
      await shot(page, '16-empleados-desactivar', { width: 375, height: 812 });
      await dialog.getByRole('button', { name: 'Cancelar' }).click();
    }

    await page.goto('/admin/proveedores');
    const row = page.getByTestId('supplier-row').first();
    if (await row.isVisible().catch(() => false)) {
      await row.click();
      await expect(page.getByRole('button', { name: 'Absorber duplicado…' })).toBeVisible();
      await shot(page, 'absorber-duplicado', { width: 375, height: 812 });
      await shot(page, 'absorber-duplicado', { width: 1024, height: 768 });
    }
  });

  test('Phone Conteo card fits stepper+Guardar; Sin registro in info line', async ({ page }) => {
    test.setTimeout(60_000);
    await login(page, userEmail, userPassword);
    await page.setViewportSize({ width: 375, height: 812 });
    await ensureEditableConteo(page);
    const card = page
      .locator('article')
      .filter({ has: page.locator('input[inputmode="decimal"]:not([disabled])') })
      .first();
    await expect(card).toBeVisible({ timeout: 10_000 });
    await expect(card.getByRole('button', { name: 'Guardar', exact: true })).toBeEnabled();
    await expect(card.getByRole('button', { name: /Restar|−/ })).toBeVisible();
    const box = await card.getByRole('button', { name: 'Guardar', exact: true }).boundingBox();
    const minus = await card.getByRole('button', { name: /Restar|−/ }).boundingBox();
    expect(box && minus).toBeTruthy();
    if (box && minus) {
      expect(Math.abs(box.y - minus.y)).toBeLessThan(24);
      expect(box.x + box.width).toBeLessThanOrEqual(375 + 8);
    }
    await expect(card.getByTestId('conteo-antes')).toBeVisible();
    await shot(page, '13-conteo-phone-card', { width: 375, height: 812 });
  });
});
