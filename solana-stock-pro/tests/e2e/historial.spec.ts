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

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible({ timeout: 20_000 });
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(shotsDir, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(150);
  await page.screenshot({
    path: path.join(shotsDir, `historial-${name}-1280x800.png`),
    fullPage: false,
  });
}

async function fillDueLines(
  page: Page,
  sessionId: string,
  overrides: Record<string, number> = {},
) {
  const stockRes = await page.request.get('/api/stock');
  const stockBody = await stockRes.json();
  const weekday = new Date().toLocaleString('en-US', { timeZone: 'Europe/Madrid', weekday: 'short' });
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const dow = map[weekday] ?? 0;
  const detailRes = await page.request.get(`/api/stock/counts/sessions/${sessionId}`);
  const reviewed = new Set(
    ((await detailRes.json()).lines as { productId: string; reviewed?: boolean }[])
      .filter((l) => l.reviewed)
      .map((l) => l.productId),
  );
  for (const product of stockBody.products as {
    id: string;
    quantity: number;
    countFrequency?: string;
    countWeekday?: number | null;
  }[]) {
    const due = product.countFrequency !== 'weekly' || Number(product.countWeekday) === dow;
    if (!due || reviewed.has(product.id)) continue;
    const qty = overrides[product.id] ?? product.quantity;
    const saved = await page.request.put(`/api/stock/counts/sessions/${sessionId}/lines`, {
      data: { productId: product.id, countedQty: qty, reviewed: true },
    });
    expect(saved.ok()).toBeTruthy();
  }
}

test.describe('WP4 Historial + Excel', () => {
  test('historial shows countedByName, below mínimo, corregido; export downloads xlsx', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await login(page, adminEmail, adminPassword);

    const openRes = await page.request.get('/api/stock/counts/sessions/open');
    const openBody = await openRes.json();
    if (openBody.session?.id) {
      await page.request.post(`/api/stock/counts/sessions/${openBody.session.id}/cancel`);
    }

    const units = await page.request.get('/api/units');
    const unitId = ((await units.json()).units as { id: string }[])[0]?.id;
    const stamp = Date.now();
    const productName = `E2E Hist ${stamp}`;
    const created = await page.request.post('/api/products', {
      data: {
        name: productName,
        unitBaseId: unitId,
        minStock: 6,
        countFrequency: 'daily',
        countOrder: 0,
        isActive: true,
      },
    });
    expect(created.ok()).toBeTruthy();
    const productId = (await created.json()).product.id as string;
    await page.request.post('/api/stock/movements', {
      data: { productId, type: 'inicial', quantity: 10, reason: 'E2E hist' },
    });
    const emp = await page.request.post('/api/employees', {
      data: { name: `E2E Hist Contador ${stamp}` },
    });
    const employeeId = (await emp.json()).employee.id as string;
    const employeeName = `E2E Hist Contador ${stamp}`;

    const started = await page.request.post('/api/stock/counts/sessions', { data: {} });
    expect(started.ok()).toBeTruthy();
    const sessionId = (await started.json()).session.id as string;

    await fillDueLines(page, sessionId, { [productId]: 4 });

    const submit = await page.request.post(`/api/stock/counts/sessions/${sessionId}/submit`, {
      data: { employeeId },
    });
    expect(submit.ok()).toBeTruthy();

    const reopen = await page.request.post(`/api/stock/counts/sessions/${sessionId}/reopen`, {
      data: {},
    });
    expect(reopen.ok()).toBeTruthy();
    await fillDueLines(page, sessionId, { [productId]: 8 });
    const resubmit = await page.request.post(`/api/stock/counts/sessions/${sessionId}/submit`, {
      data: { employeeId },
    });
    expect(resubmit.ok()).toBeTruthy();

    await page.goto('/historial');
    await expect(page.getByRole('heading', { name: 'Historial' })).toBeVisible();
    const card = page.locator(`li[data-session-id="${sessionId}"]`);
    await expect(card).toBeVisible({ timeout: 15_000 });
    await expect(card.getByText(employeeName)).toBeVisible();
    await expect(card.getByText(/bajo mínimo/i)).toBeVisible();
    await expect(card.getByText('corregido')).toBeVisible();
    await card.getByRole('button').first().click();
    await expect(card.getByText(productName)).toBeVisible();
    await expect(card.getByText(/4 → 8|8 ud/)).toBeVisible();
    await expect(card.getByRole('button', { name: 'Corregir' })).toBeVisible();
    await shot(page, 'detail-corregido');

    await page.goto('/ajustes/exportar');
    await expect(page.getByRole('heading', { name: 'Exportar a Excel' })).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Descargar Excel' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.xlsx$/i);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    expect(fs.statSync(filePath!).size).toBeGreaterThan(1000);
    await shot(page, 'exportar');
  });
});
