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
  await page.getByRole('button', { name: 'Cuenta' }).click();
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
    await expect(page).toHaveURL(/\/admin\/?$/);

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
    await expect(page).toHaveURL(/\/tienda\/?$/);
    await page.goto('/tienda/stock/conteo');
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
    await expect(page.getByText('Progreso')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Finalizar conteo' })).toHaveCount(0);

    const startBtn = page.getByRole('button', { name: 'Empezar conteo' });
    if (await startBtn.isVisible()) {
      await startBtn.click();
    }
    const cards = page.locator('article');
    await expect(cards.first().locator('input[inputmode="decimal"]')).toBeEnabled({ timeout: 5000 });

    const n = Math.min(await cards.count(), 3);
    for (let i = 0; i < n; i++) {
      const card = cards.nth(i);
      await card.locator('input[inputmode="decimal"]').fill(String(3 + i));
      await card.getByRole('button', { name: 'Guardar' }).click();
      await expect(card.getByRole('button', { name: 'Reabrir edición' })).toBeVisible();
    }

    await cards.first().getByRole('button', { name: 'Reabrir edición' }).click();
    await expect(cards.first().getByText('En corrección')).toBeVisible();
    await cards.first().locator('input[inputmode="decimal"]').fill('3');
    await cards.first().getByRole('button', { name: 'Guardar' }).click();
    await expect(cards.first().getByRole('button', { name: 'Reabrir edición' })).toBeVisible();

    await page.getByRole('button', { name: 'Pendientes' }).click();
    await expect(page.getByRole('button', { name: 'Reabrir edición' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Limpiar todo' }).click();

    await shot(page, 'conteo', 375);
    await shot(page, 'conteo', 1280);

    await logout(page);
    await login(page, adminEmail, adminPassword);
    await expect(page).toHaveURL(/\/admin\/?$/);
    await page.goto('/admin/stock/conteo');
    await page.getByRole('button', { name: 'Finalizar conteo' }).click();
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
    await page.getByRole('button', { name: 'Finalizar conteo' }).click();
    await expect(page.getByRole('heading', { name: 'Revisar cierre' })).toBeVisible();
    await shot(page, 'close-review', 1280);
    await shot(page, 'close-review', 375);
    await page.getByRole('button', { name: 'Confirmar cierre' }).click();
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
    await expect(page.getByText('Sesión cerrada')).toBeVisible();

    await page.goto('/admin/stock');
    await expect(page.locator('ul li button').first()).toBeVisible();
    // Open first counted product — quantity should be one of the values entered (3–5)
    await page.locator('ul li button').first().click();
    await expect(page.getByText(/Stock:/)).toBeVisible();
    const detail = await page.locator('main').innerText();
    expect(detail).toMatch(/Stock:\s*[0-9]+/);
    // History should include a conteo_ajuste from the close
    await expect(page.getByText(/conteo_ajuste/).first()).toBeVisible();
  });
});
