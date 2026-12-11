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
  // Tienda sessions need elevation before logout (403 otherwise). Prefer API so
  // viewport/menu differences don't flake the suite.
  const me = await page.request.get('/api/auth/me');
  const role = ((await me.json()).user as { role?: string; elevated?: unknown } | undefined)?.role;
  if (role === 'user') {
    const elev = await page.request.post('/api/auth/elevate', {
      data: { email: adminEmail, password: adminPassword },
    });
    expect(elev.ok()).toBeTruthy();
  }
  const out = await page.request.post('/api/auth/logout');
  expect(out.ok()).toBeTruthy();
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible({ timeout: 15_000 });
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

    // Stock / Merma UIs are hidden from Admin; seed movements via API.
    const stockRes = await page.request.get('/api/stock');
    const products = (await stockRes.json()).products as { id: string; quantity: number; name: string }[];
    expect(products.length).toBeGreaterThan(0);
    for (let i = 0; i < Math.min(3, products.length); i++) {
      const p = products[i];
      const type = p.quantity <= 0 ? 'inicial' : 'entrada';
      const qty = type === 'inicial' ? 10 : 5;
      const move = await page.request.post('/api/stock/movements', {
        data: { productId: p.id, type, quantity: qty, reason: 'E2E seed' },
      });
      expect(move.ok()).toBeTruthy();
    }

    // Hidden Stock page: back to the Admin landing page, the Panel.
    await page.goto('/admin/stock');
    await expect(page).toHaveURL(/\/admin\/panel\/?$/);

    // Logout admin → user counts
    await logout(page);
    await login(page, userEmail, userPassword);
    await expect(page).toHaveURL(/\/$/);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();

    const startBtn = page.getByRole('button', { name: 'Empezar conteo' });
    // Issue #56: wait until Conteo has loaded (an enabled count field, or "Empezar conteo")
    // before deciding; reading the button on the first frame raced the data and left the
    // fields disabled until the 3-minute timeout.
    await expect(
      startBtn.or(page.locator('article input[inputmode="decimal"]:not([disabled])')).first(),
    ).toBeVisible({ timeout: 20_000 });
    if (await startBtn.isVisible()) {
      await startBtn.click();
    }
    // The bottom bar exists once a count is open.
    await expect(page.getByText(/Faltan \d+ obligatorios|Falta 1 obligatorio/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Revisar y enviar' })).toBeDisabled();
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
      // The family may fold into "Listo" just after the save: retry expanding until the card shows.
      await expect(async () => {
        await expandDoneGroups();
        await expect(card.getByTestId('conteo-ahora')).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: 15_000 });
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
    await expect(async () => {
      await expandDoneGroups();
      await expect(first.getByTestId('conteo-ahora')).toHaveText(/^3\s/, { timeout: 1_000 });
    }).toPass({ timeout: 15_000 });

    await shot(page, 'conteo', 375);
    await shot(page, 'conteo', 1280);

    const stockBodyRes = await page.request.get('/api/stock');
    const stockBody = await stockBodyRes.json();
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
      compulsoryDays?: number[];
    }[]) {
      const due = (product.compulsoryDays ?? [1, 2, 3, 4, 5, 6, 7]).includes(dow === 0 ? 7 : dow);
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
    await page.getByRole('radio').first().click();
    await page.getByRole('button', { name: 'Enviar' }).click();
    await expect(page.getByRole('heading', { name: 'Conteo enviado' })).toBeVisible();

    await logout(page);
    await login(page, adminEmail, adminPassword);
    const after = await page.request.get('/api/stock');
    const afterProducts = (await after.json()).products as { name: string; quantity: number }[];
    const counted = afterProducts.find((p) => p.name === names[0]);
    expect(counted).toBeTruthy();
    expect(counted!.quantity).toBe(3);
  });
});
