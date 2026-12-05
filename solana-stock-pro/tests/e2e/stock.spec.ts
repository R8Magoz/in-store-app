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
  ? '/opt/cursor/artifacts/screenshots'
  : path.join(process.cwd(), 'artifacts/screenshots');

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function logout(page: Page) {
  await page.getByRole('link', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
}

async function shot(page: Page, name: string, width: number) {
  fs.mkdirSync(shotsDir, { recursive: true });
  await page.setViewportSize({ width, height: width < 500 ? 812 : 900 });
  await page.waitForTimeout(150);
  await page.screenshot({
    path: path.join(shotsDir, `stock-${name}-${width}.png`),
    fullPage: true,
  });
}

test.describe('stock ledger e2e', () => {
  test('user counts 3 products; admin closes; stock reflects diffs', async ({ page }) => {
    test.setTimeout(90_000);
    // Ensure some inicial stock via admin API session
    await login(page, adminEmail, adminPassword);
    await expect(page).toHaveURL(/\/$/);

    const openRes = await page.request.get('/api/stock/counts/sessions/open');
    const openBody = await openRes.json();
    if (openBody.session?.id) {
      await page.request.post(`/api/stock/counts/sessions/${openBody.session.id}/cancel`);
    }

    await page.goto('/admin/stock');
    await expect(page.getByRole('heading', { name: 'Stock' })).toBeVisible();
    await shot(page, 'list', 1280);
    await shot(page, 'list', 375);

    // Seed inicial for first products if quantity is 0 — via UI movement on first product
    const firstRow = page.locator('ul li button').first();
    await firstRow.click();
    await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
    await page.locator('select').first().selectOption('inicial');
    await page.getByPlaceholder('Cantidad').fill('10');
    await page.getByPlaceholder('Motivo').fill('E2E inicial');
    await page.getByRole('button', { name: 'Guardar movimiento' }).click();
    await page.getByRole('button', { name: '← Volver' }).click();

    // Open 2 more products and set inicial if needed (best-effort: always post entrada 5)
    for (let i = 1; i < 3; i++) {
      const btn = page.locator('ul li button').nth(i);
      if ((await btn.count()) === 0) break;
      await btn.click();
      await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
      await page.locator('select').first().selectOption('entrada');
      await page.getByPlaceholder('Cantidad').fill('5');
      await page.getByPlaceholder('Motivo').fill('E2E entrada');
      await page.getByRole('button', { name: 'Guardar movimiento' }).click();
      await page.getByRole('button', { name: '← Volver' }).click();
    }

    await page.goto('/admin/stock/merma');
    await shot(page, 'merma', 375);
    await shot(page, 'merma', 1280);

    // Logout admin → user counts
    await logout(page);
    await login(page, userEmail, userPassword);
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
    await expect(page.getByText(/de \d+ contados/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Terminar conteo' })).toBeDisabled();

    const startBtn = page.getByRole('button', { name: 'Empezar conteo' });
    if (await startBtn.isVisible()) {
      await startBtn.click();
    }
    const cards = page.locator('article');
    await expect(cards.first().locator('input[inputmode="decimal"]')).toBeEnabled({ timeout: 8000 });

    const names: string[] = [];
    for (let i = 0; i < Math.min(await cards.count(), 3); i++) {
      names.push(((await cards.nth(i).getAttribute('data-name')) || '').trim());
    }
    const cardByName = (name: string) =>
      page.locator('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
    for (let i = 0; i < names.length; i++) {
      const card = cardByName(names[i]);
      const input = card.locator('input[inputmode="decimal"]');
      await card.scrollIntoViewIfNeeded();
      const saved = page.waitForResponse(
        (res) => res.url().includes('/lines') && res.request().method() === 'PUT' && res.ok(),
      );
      await input.fill(String(3 + i));
      await input.blur();
      await saved;
      await expect(card.getByRole('button', { name: 'Reabrir' })).toBeVisible();
    }

    const first = cardByName(names[0]);
    await first.getByRole('button', { name: 'Reabrir' }).click();
    await expect(first.locator('input[inputmode="decimal"]')).toBeEnabled();
    await first.locator('input[inputmode="decimal"]').fill('3');
    await first.locator('input[inputmode="decimal"]').blur();
    await expect(first.getByRole('button', { name: 'Reabrir' })).toBeVisible();

    await shot(page, 'conteo', 375);
    await shot(page, 'conteo', 1280);

    await logout(page);
    await login(page, adminEmail, adminPassword);
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/');
    await page.getByRole('button', { name: 'Terminar conteo' }).click();
    await expect(page.getByText('Faltan productos por revisar y confirmar')).toBeVisible();

    const stockRes = await page.request.get('/api/stock');
    const stockBody = await stockRes.json();
    const sessionRes = await page.request.get('/api/stock/counts/sessions/open');
    const sessionId = (await sessionRes.json()).session.id as string;
    const detailRes = await page.request.get(`/api/stock/counts/sessions/${sessionId}`);
    const reviewed = new Set(
      ((await detailRes.json()).lines as { productId: string; reviewed?: boolean }[])
        .filter((l) => l.reviewed)
        .map((l) => l.productId),
    );
    for (const product of stockBody.products as { id: string; quantity: number }[]) {
      if (reviewed.has(product.id)) continue;
      const saved = await page.request.put(`/api/stock/counts/sessions/${sessionId}/lines`, {
        data: { productId: product.id, countedQty: product.quantity, reviewed: true },
      });
      expect(saved.ok()).toBeTruthy();
    }

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
    await page.getByRole('button', { name: 'Terminar conteo' }).click();
    await expect(page.getByRole('heading', { name: 'Revisar cierre' })).toBeVisible();
    await shot(page, 'close-review', 1280);
    await shot(page, 'close-review', 375);
    await page.getByRole('button', { name: 'Confirmar cierre' }).click();
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
    await expect(page.getByText('Sesión cerrada')).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/admin/stock');
    await page.getByLabel('Buscar producto').fill(names[0]);
    const countedRow = page.locator('ul li button').filter({ hasText: names[0] });
    await expect(countedRow).toHaveCount(1);
    await countedRow.click();
    await expect(page.getByRole('heading', { name: names[0], exact: true })).toBeVisible();
    await expect(page.getByText(/Stock:\s*3(\D|$)/)).toBeVisible();
    await expect(page.getByText(/conteo_ajuste/).first()).toBeVisible();
  });
});
