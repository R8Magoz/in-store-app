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
  ? '/opt/cursor/artifacts/design-p0'
  : path.join(process.cwd(), 'artifacts/design-p0');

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
  await page.waitForTimeout(250);
  await page.screenshot({
    path: path.join(shotsDir, `${name}-${size.width}x${size.height}.png`),
    fullPage: true,
  });
}

test.describe('design P0 missing evidence', () => {
  test('Conteo saved + offline pending at 375', async ({ page, context }) => {
    test.setTimeout(90_000);
    await login(page, userEmail, userPassword);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible({ timeout: 30_000 });
    const start = page.getByRole('button', { name: /Empezar conteo|Reabrir conteo|Continuar/i });
    if (await start.isVisible().catch(() => false)) await start.click();

    const card1 = page.locator('article').nth(0);
    const input1 = card1.locator('input[inputmode="decimal"]');
    await expect(input1).toBeEnabled({ timeout: 30_000 });
    await input1.fill('4');
    await card1.getByRole('button', { name: 'Guardar' }).click();
    await expect(card1.getByText('Guardado')).toBeVisible({ timeout: 15_000 });
    await shot(page, '02-conteo-saved-card', { width: 375, height: 812 });

    await context.setOffline(true);
    const card2 = page.locator('article').filter({ has: page.locator('input[inputmode="decimal"]') }).first();
    const input2 = card2.locator('input[inputmode="decimal"]');
    await expect(input2).toBeEnabled({ timeout: 10_000 });
    await input2.fill('2');
    await card2.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Pendiente de enviar').first()).toBeVisible({ timeout: 10_000 });
    await shot(page, '02-conteo-pending-offline', { width: 375, height: 812 });
    await context.setOffline(false);
  });

  test('Productos edit, proveedor detail, resumen Copiar lista, network error', async ({ page }) => {
    test.setTimeout(120_000);
    await login(page, adminEmail, adminPassword);

    // Seed a closed count with below-min + preferred supplier for Resumen.
    const openRes = await page.request.get('/api/stock/counts/sessions/open');
    const openBody = await openRes.json();
    if (openBody.session?.id) {
      await page.request.post(`/api/stock/counts/sessions/${openBody.session.id}/cancel`);
    }
    const units = await page.request.get('/api/units');
    const unitId = ((await units.json()).units as { id: string }[])[0]?.id;
    const suppliers = await page.request.get('/api/suppliers');
    let supplier = ((await suppliers.json()).suppliers as { id: string; name: string; phone?: string }[])[0];
    if (!supplier) {
      const created = await page.request.post('/api/suppliers', {
        data: {
          name: `E2E Prov Evidence ${Date.now()}`,
          contactName: 'Ana Contacto',
          phone: '612345678',
          email: 'prov@example.com',
        },
      });
      supplier = (await created.json()).supplier;
    } else {
      await page.request.patch(`/api/suppliers/${supplier.id}`, {
        data: {
          contactName: supplier.name ? 'Contacto E2E' : 'Contacto',
          phone: supplier.phone || '612345678',
          email: 'prov@example.com',
        },
      });
    }
    const stamp = Date.now();
    const productName = `E2E Resumen ${stamp}`;
    const createdP = await page.request.post('/api/products', {
      data: {
        name: productName,
        unitBaseId: unitId,
        minStock: 10,
        isActive: true,
        suppliers: [
          {
            supplierId: supplier.id,
            conversionToBase: 25,
            purchaseMultiple: 1,
            purchaseFormat: 'Saco 25 kg',
            isPreferred: true,
            price: 0,
          },
        ],
      },
    });
    expect(createdP.ok()).toBeTruthy();
    const productId = (await createdP.json()).product.id as string;
    await page.request.post('/api/stock/movements', {
      data: { productId, type: 'inicial', quantity: 20, reason: 'evidence' },
    });

    const started = await page.request.post('/api/stock/counts/sessions', { data: {} });
    const sessionId = (await started.json()).session.id as string;
    // Mark all due lines reviewed with stock qty except our product below min
    const stock = await page.request.get('/api/stock');
    const products = (await stock.json()).products as {
      id: string;
      quantity: number;
      compulsoryDays?: number[];
    }[];
    const madridDay = new Date().toLocaleString('en-US', { timeZone: 'Europe/Madrid', weekday: 'short' });
    const dow = ({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 } as Record<string, number>)[madridDay] ?? 0;
    for (const p of products) {
      const due = (p.compulsoryDays ?? [1, 2, 3, 4, 5, 6, 7]).includes(dow === 0 ? 7 : dow);
      if (!due) continue;
      const qty = p.id === productId ? 2 : Number(p.quantity) || 0;
      await page.request.put(`/api/stock/counts/sessions/${sessionId}/lines`, {
        data: { productId: p.id, countedQty: qty, reviewed: true },
      });
    }
    const emps = await page.request.get('/api/employees');
    let employeeId = ((await emps.json()).employees as { id: string }[])[0]?.id;
    if (!employeeId) {
      const emp = await page.request.post('/api/employees', { data: { name: `E2E Ev ${stamp}` } });
      employeeId = (await emp.json()).employee.id;
    }
    const submitted = await page.request.post(`/api/stock/counts/sessions/${sessionId}/submit`, {
      data: { employeeId },
    });
    expect(submitted.ok()).toBeTruthy();

    // Productos edit fullscreen
    await page.goto('/ajustes/productos');
    await page.setViewportSize({ width: 375, height: 812 });
    const firstProduct = page.locator('[data-product-id]').first();
    await expect(firstProduct).toBeVisible({ timeout: 20_000 });
    await firstProduct.click();
    await expect(page.getByRole('heading', { name: 'Familias' })).toHaveCount(0);
    await shot(page, '07-productos-edit-fullscreen', { width: 375, height: 812 });

    // Proveedor detail
    await page.goto('/ajustes/proveedores');
    await page.getByTestId('supplier-row').first().click();
    await expect(page.getByLabel(/^Nombre$/i)).toBeVisible({ timeout: 10_000 });
    await shot(page, '10-proveedor-detail', { width: 375, height: 812 });
    await shot(page, '10-proveedor-detail', { width: 1024, height: 768 });

    // Resumen supplier group + Copiar lista
    await page.goto('/ajustes/resumen');
    await expect(page.getByRole('heading', { name: 'Resumen de pedido' })).toBeVisible();
    const copyBtn = page.getByRole('button', { name: 'Copiar lista' }).first();
    await expect(copyBtn).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Saco 25 kg|Registrado|Faltan/i).first()).toBeVisible();
    await shot(page, '12-resumen-supplier-group', { width: 375, height: 812 });
    await shot(page, '12-resumen-supplier-group', { width: 1024, height: 768 });
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await copyBtn.click();
    await expect(page.getByText('Lista copiada')).toBeVisible();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    fs.mkdirSync(shotsDir, { recursive: true });
    fs.writeFileSync(path.join(shotsDir, '12-resumen-copiar-lista.txt'), clip || '(empty)');

    // Network error Spanish
    await page.route('**/api/exports/**', (route) => route.abort('failed'));
    await page.goto('/ajustes/exportar');
    await page.locator('#export-desde').fill('2026-11-01');
    await page.locator('#export-hasta').fill('2026-12-01');
    await page.getByRole('button', { name: 'Descargar Excel' }).click();
    await expect(page.getByText(/No hay conexión con el servidor/i)).toBeVisible({ timeout: 10_000 });
    await shot(page, '15-network-error-es', { width: 375, height: 812 });
    await shot(page, '15-network-error-es', { width: 1024, height: 768 });
  });
});
