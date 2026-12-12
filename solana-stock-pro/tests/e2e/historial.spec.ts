import { expect, test, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';
import { supplierLinks } from './supplier-link';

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

async function shot(page: Page, name: string, size: { width: number; height: number }) {
  fs.mkdirSync(shotsDir, { recursive: true });
  await page.setViewportSize(size);
  await page.waitForTimeout(200);
  await page.screenshot({
    path: path.join(shotsDir, `historial-${name}-${size.width}x${size.height}.png`),
    fullPage: false,
  });
}

async function fillDueLines(page: Page, sessionId: string, overrides: Record<string, number> = {}) {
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
    compulsoryDays?: number[];
  }[]) {
    const due = (product.compulsoryDays ?? [1, 2, 3, 4, 5, 6, 7]).includes(dow === 0 ? 7 : dow);
    const hasOverride = Object.prototype.hasOwnProperty.call(overrides, product.id);
    // Always re-save overrides (e.g. after reopen); skip other already-reviewed lines.
    if (!due || (reviewed.has(product.id) && !hasOverride)) continue;
    const qty = hasOverride ? overrides[product.id] : product.quantity;
    const saved = await page.request.put(`/api/stock/counts/sessions/${sessionId}/lines`, {
      data: { productId: product.id, countedQty: qty, reviewed: true },
    });
    expect(saved.ok()).toBeTruthy();
  }
}

test.describe('WP4 Historial + Excel', () => {
  test('historial list, overview + export range downloads valid xlsx', { tag: '@smoke' }, async ({ page }) => {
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
    const productName = `HistProd ${stamp}`;
    const created = await page.request.post('/api/products', {
      data: { suppliers: await supplierLinks(page),
        name: productName,
        unitBaseId: unitId,
        minStock: 6,
        countOrder: 0,
        isActive: true,
      },
    });
    expect(created.ok()).toBeTruthy();
    const productId = (await created.json()).product.id as string;
    await page.request.post('/api/stock/movements', {
      data: { productId, type: 'inicial', quantity: 10, reason: 'hist' },
    });
    // Its own product below the minimum, so "En rotura" never depends on other tests' data.
    const lowCreated = await page.request.post('/api/products', {
      data: { suppliers: await supplierLinks(page), name: `HistBajo ${stamp}`, unitBaseId: unitId, minStock: 6, countOrder: 0, isActive: true },
    });
    expect(lowCreated.ok()).toBeTruthy();
    const lowId = (await lowCreated.json()).product.id as string;
    const emp = await page.request.post('/api/employees', {
      data: { name: `Hist Contador ${stamp}` },
    });
    expect(emp.ok()).toBeTruthy();
    const employeeId = (await emp.json()).employee.id as string;
    const employeeName = `Hist Contador ${stamp}`;

    const started = await page.request.post('/api/stock/counts/sessions', { data: {} });
    expect(started.ok()).toBeTruthy();
    const sessionId = (await started.json()).session.id as string;

    await fillDueLines(page, sessionId, { [productId]: 4, [lowId]: 2 });
    expect(
      (await page.request.post(`/api/stock/counts/sessions/${sessionId}/submit`, { data: { employeeId } })).ok(),
    ).toBeTruthy();

    expect(
      (await page.request.post(`/api/stock/counts/sessions/${sessionId}/reopen`, { data: {} })).ok(),
    ).toBeTruthy();
    await fillDueLines(page, sessionId, { [productId]: 8, [lowId]: 2 });
    expect(
      (await page.request.post(`/api/stock/counts/sessions/${sessionId}/submit`, { data: { employeeId } })).ok(),
    ).toBeTruthy();

    // Laptop: a grid table, one row per count; the name is the link to the overview.
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/historial');
    await expect(page.getByRole('heading', { name: 'Historial' })).toBeVisible();
    const row = page.locator(`tr[data-session-id="${sessionId}"]`);
    await expect(row).toBeVisible({ timeout: 15_000 });
    await expect(row.getByRole('link', { name: employeeName })).toBeVisible();
    await expect(row.getByText('Corregido')).toBeVisible();
    await expect(row.locator('td').nth(1)).toHaveText(/^\d{2}:\d{2}/);
    // At least our own product is below its minimum: the En rotura cell is tinted.
    await expect(row.getByTestId('historial-rotura')).toHaveClass(/panel-tint-cell/);
    await shot(page, 'list', { width: 1280, height: 800 });

    // The overview: Producto, Valor, Estado; admins get Corregir and Descargar Excel.
    await row.click();
    await expect(page).toHaveURL(new RegExp(`/historial/${sessionId}$`));
    await expect(page.getByRole('heading', { name: employeeName, level: 1 })).toBeVisible();
    const lowRow = page.locator(`tr[data-product-id="${lowId}"]`);
    await expect(lowRow.getByTestId('resumen-estado')).toHaveText('En rotura');
    await expect(lowRow).toContainText('2');
    await expect(page.locator(`tr[data-product-id="${productId}"]`)).toContainText('8');
    await expect(page.getByRole('button', { name: 'Corregir', exact: true })).toBeVisible();
    await expect(page.getByTestId('historial-excel')).toBeVisible();
    const corrections = page.locator('[aria-label="Correcciones"]');
    await expect(corrections.getByText('de 4 a 8', { exact: false })).toBeVisible();
    await shot(page, 'detail', { width: 1280, height: 800 });

    // Phone: one card per count with the name large and "N productos, M en rotura".
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/historial');
    const card = page.locator(`li[data-session-id="${sessionId}"]`);
    await expect(card).toBeVisible({ timeout: 15_000 });
    await expect(card.getByText(employeeName)).toBeVisible();
    await expect(card.getByText(/^\d+ productos?, \d+ en rotura$/)).toBeVisible();
    await card.click();
    await expect(page.getByTestId('resumen-tabla')).toBeVisible();
    await shot(page, 'detail', { width: 375, height: 812 });

    // An admin downloads one month and gets an .xlsx with two sheets.
    await page.goto('/admin/exportar');
    await expect(page.getByRole('heading', { name: 'Exportar a Excel' })).toBeVisible();
    await expect(page.getByText(/Europe\/Madrid/)).toHaveCount(0);
    await page.getByRole('button', { name: 'Un mes', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Un mes', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#export-desde')).toHaveValue(/^\d{4}-\d{2}-01$/);
    await expect(page.getByTestId('export-archivo')).toContainText(/Conteos: una fila por conteo enviado, \d+ conteos?\./);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Descargar Excel' }).click(),
    ]);
    await expect(page.getByText('Excel descargado')).toBeVisible();
    expect(download.suggestedFilename()).toMatch(/^Solana conteos 1 a \d{2} [a-z]+ \d{4}\.xlsx$/);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath!);
    expect(workbook.worksheets.map((s) => s.name)).toEqual(['Conteos', 'Por producto']);
    expect(workbook.getWorksheet('Conteos')!.views?.[0]?.state).toBe('frozen');
    expect(workbook.getWorksheet('Conteos')!.getRow(1).getCell(1).value).toBe('Fecha');
    await shot(page, 'exportar', { width: 1280, height: 800 });
  });
});
