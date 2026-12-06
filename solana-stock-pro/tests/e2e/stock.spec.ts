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
  await page.goto('/ajustes');
  await page.getByRole('button', { name: 'Cerrar sesión de la tablet' }).click();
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

    await page.goto('/ajustes/stock');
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
    await page.getByRole('button', { name: '← Volver', exact: true }).click();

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
      await page.getByRole('button', { name: '← Volver', exact: true }).click();
    }

    await page.goto('/ajustes/merma');
    await shot(page, 'merma', 375);
    await shot(page, 'merma', 1280);

    // Logout admin → user counts
    await logout(page);
    await login(page, userEmail, userPassword);
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
    await expect(page.getByText(/de \d+ contados/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Faltan \d+ productos|Revisar y enviar/ })).toBeDisabled();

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
    const cardByName = (name: string) => page.locator(`article[data-name="${name}"]`);
    async function expandDoneGroups() {
      const closed = page.getByRole('button', { name: /Listo$/, expanded: false });
      const n = await closed.count();
      for (let j = 0; j < n; j++) {
        await closed.nth(0).click();
      }
    }
    for (let i = 0; i < names.length; i++) {
      const card = cardByName(names[i]);
      if (!(await card.isVisible())) await expandDoneGroups();
      const input = card.locator('input[inputmode="decimal"]');
      await card.scrollIntoViewIfNeeded();
      await input.fill(String(3 + i));
      const saved = page.waitForResponse(
        (res) => res.url().includes('/lines') && res.request().method() === 'PUT' && res.ok(),
      );
      await card.getByRole('button', { name: 'Guardar' }).click();
      await saved;
      await expandDoneGroups();
      await expect(card.getByText(/Registrado:/)).toBeVisible();
    }

    const first = cardByName(names[0]);
    await expandDoneGroups();
    await first.getByRole('button', { name: 'Editar' }).click();
    await expect(first.locator('input[inputmode="decimal"]')).toBeEnabled();
    await first.locator('input[inputmode="decimal"]').fill('3');
    const savedAgain = page.waitForResponse(
      (res) => res.url().includes('/lines') && res.request().method() === 'PUT' && res.ok(),
    );
    await first.getByRole('button', { name: 'Guardar' }).click();
    await savedAgain;
    await expandDoneGroups();
    await expect(first.getByText(/Registrado:\s*3/)).toBeVisible();

    await shot(page, 'conteo', 375);
    await shot(page, 'conteo', 1280);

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
    const weekday = new Date().toLocaleString('en-US', { timeZone: 'Europe/Madrid', weekday: 'short' });
    const dowMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const dow = dowMap[weekday] ?? 0;
    for (const product of stockBody.products as {
      id: string;
      quantity: number;
      countFrequency?: string;
      countWeekday?: number | null;
    }[]) {
      const due = product.countFrequency !== 'weekly' || Number(product.countWeekday) === dow;
      if (!due || reviewed.has(product.id)) continue;
      const saved = await page.request.put(`/api/stock/counts/sessions/${sessionId}/lines`, {
        data: { productId: product.id, countedQty: product.quantity, reviewed: true },
      });
      expect(saved.ok()).toBeTruthy();
    }

    const empList = await page.request.get('/api/employees');
    let employeeId = ((await empList.json()).employees as { id: string }[])[0]?.id;
    if (!employeeId) {
      await logout(page);
      await login(page, adminEmail, adminPassword);
      const createdEmp = await page.request.post('/api/employees', { data: { name: `E2E Stock ${Date.now()}` } });
      employeeId = (await createdEmp.json()).employee.id;
      await logout(page);
      await login(page, userEmail, userPassword);
    }

    await page.goto('/conteo/revisar');
    await expect(page.getByRole('heading', { name: 'Revisar y enviar' })).toBeVisible();
    await shot(page, 'close-review', 1280);
    await shot(page, 'close-review', 375);
    await page.locator('#conteo-empleado').selectOption(employeeId);
    await page.getByRole('button', { name: 'Enviar' }).click();
    await expect(page.getByRole('heading', { name: 'Conteo enviado' })).toBeVisible();

    await logout(page);
    await login(page, adminEmail, adminPassword);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/ajustes/stock');
    await page.getByLabel('Buscar producto').fill(names[0]);
    const countedRow = page.locator('ul li button').filter({ hasText: names[0] });
    await expect(countedRow).toHaveCount(1);
    await countedRow.click();
    await expect(page.getByRole('heading', { name: names[0], exact: true })).toBeVisible();
    await expect(page.getByText(/Stock:\s*3(\D|$)/)).toBeVisible();
    await expect(page.getByText(/conteo_ajuste/).first()).toBeVisible();
  });
});
