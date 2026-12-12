import { expect, test, type Page } from '@playwright/test';
import { ensureOpenCount } from './open-count';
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
const userEmail = (process.env.E2E_USER_EMAIL || 'user@solana.local').trim();
const userPassword = process.env.E2E_USER_PASSWORD || 'UserTemp01ab';

const shotsDir = fs.existsSync('/opt/cursor/artifacts')
  ? '/opt/cursor/artifacts/screenshots'
  : path.join(process.cwd(), 'artifacts/screenshots');

async function login(page: Page, email: string, password: string) {
  // Issue #56: leave the app first. Otherwise the page still open on Conteo reacts to the
  // cleared session cookie (401, client redirect to /login) while page.goto('/login') runs,
  // and the two navigations race; the goto could wait for a load that never came.
  await page.goto('about:blank');
  await page.goto('/login', { timeout: 30_000 });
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
    path: path.join(shotsDir, `conteo-${name}-${size.width}x${size.height}.png`),
    fullPage: false,
  });
}

const viewports = [
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
] as const;

test.describe('WP3 Conteo', () => {
  test('StockBar: último 10, mín 6 → Correcto', async () => {
    const { stockBarStatusLabel } = await import('../../frontend/src/components/stockBarStatus.ts');
    expect(stockBarStatusLabel(10, 6)).toBe('Correcto');
    expect(stockBarStatusLabel(7, 6)).toBe('Casi en el mínimo');
    expect(stockBarStatusLabel(5, 6)).toBe('En rotura');
  });

  test('+5 −1 Guardar = 4 with min marker; progress strip; unsaved dialog; submit name', { tag: '@smoke' }, async ({
    page,
  }) => {
    test.setTimeout(180_000);

    await login(page, adminEmail, adminPassword);

    const openRes = await page.request.get('/api/stock/counts/sessions/open');
    const openBody = await openRes.json();
    if (openBody.session?.id) {
      await page.request.post(`/api/stock/counts/sessions/${openBody.session.id}/cancel`);
    }

    const units = await page.request.get('/api/units');
    let unitId = (await units.json()).units?.[0]?.id as string | undefined;
    if (!unitId) {
      const createdUnit = await page.request.post('/api/units', {
        data: { name: 'Cajas E2E', abrev: 'ud' },
      });
      unitId = (await createdUnit.json()).unit.id;
    } else {
      const list = (await units.json()).units as { id: string; abrev?: string }[];
      unitId = list.find((u) => (u.abrev || '').toLowerCase() === 'ud')?.id || unitId;
    }

    const productName = `E2E Conteo Step ${Date.now()}`;
    const created = await page.request.post('/api/products', {
      data: { suppliers: await supplierLinks(page),
        name: productName,
        unitBaseId: unitId,
        minStock: 6,
        countOrder: 0,
      },
    });
    expect(created.ok()).toBeTruthy();
    const productId = (await created.json()).product.id as string;

    await page.request.post('/api/stock/movements', {
      data: { productId, type: 'inicial', quantity: 10, reason: 'E2E seed' },
    });

    const emp = await page.request.post('/api/employees', {
      data: { name: `E2E Contador ${Date.now()}` },
    });
    expect(emp.ok()).toBeTruthy();

    await page.request.patch(`/api/products/${productId}`, { data: { isActive: true } });

    await page.goto('about:blank'); // see login(): no live app page while the session changes
    await page.context().clearCookies();
    await login(page, userEmail, userPassword);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
    await expect(page.getByText(/Escopinyes/i)).toHaveCount(0);

    await ensureOpenCount(page);
    const startBtn = page.getByRole('button', { name: 'Empezar conteo' });
    // Issue #56: wait until Conteo has loaded (an enabled count field, or "Empezar conteo")
    // before deciding; reading the button on the first frame raced the data and left the
    // fields disabled until the 3-minute timeout.
    await expect(
      startBtn.or(page.locator('article input[inputmode="decimal"]:not([disabled])')).first(),
    ).toBeVisible({ timeout: 20_000 });
    if (await startBtn.isVisible()) await startBtn.click();
    // Wait for the count to be open (enabled fields) before going on: the click starts the
    // session asynchronously, and going offline or typing too early hung the test (#56).
    await expect(page.locator('article input[inputmode="decimal"]:not([disabled])').first()).toBeVisible({
      timeout: 20_000,
    });

    for (const vp of viewports) {
      await shot(page, 'top', vp);
    }

    const card = page.locator(`article[data-name="${productName}"]`);
    await expect(card).toBeVisible({ timeout: 15_000 });
    await card.scrollIntoViewIfNeeded();

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(150);
    const pendingBox = await card.boundingBox();
    expect(pendingBox, 'pending card should have a box at 1280').toBeTruthy();
    // Card v2: name and controls on one row from 640px, then the bar, then Antes and the status.
    const pendingCard = page.locator(`article[data-name="${productName}"]`);
    await expect(pendingCard.getByTestId('conteo-antes')).toBeVisible();
    await expect(pendingCard.getByRole('textbox', { name: 'Ahora' })).toBeVisible();

    for (const vp of viewports) {
      await shot(page, 'pending-card', vp);
    }

    const plus = card.getByRole('button', { name: /Sumar/i });
    const minus = card.getByRole('button', { name: /Restar/i });
    // The field starts at Antes; an emptied field steps from 0.
    await card.locator('input[inputmode="decimal"]').fill('');
    for (let i = 0; i < 5; i++) await plus.click();
    await minus.click();
    await expect(card.locator('input[inputmode="decimal"]')).toHaveValue('4');
    // Bar tick with its value; no text under the bar.
    await expect(card.getByTestId('stock-bar-min')).toHaveText('Mín. 6');
    await expect(card.getByTestId('conteo-inusual')).toHaveCount(0);
    await expect(card.getByTestId('conteo-estado')).toHaveCount(0);

    const saved = page.waitForResponse(
      (res) => res.url().includes('/lines') && res.request().method() === 'PUT' && res.ok(),
    );
    await card.getByRole('button', { name: 'Guardar', exact: true }).click();
    await saved;

    // Saved: one line with the value and Cambiar.
    await expect(card.getByText(/Guardado/)).toBeVisible();
    await expect(card.getByTestId('conteo-ahora')).toHaveText(/^4\s/);
    await expect(card.getByRole('button', { name: 'Cambiar', exact: true })).toBeVisible();

    for (const vp of viewports) {
      await shot(page, 'saved-card', vp);
    }

    // Progress strip stays visible after scrolling to the last product
    const articles = page.locator('article[data-product-id]');
    const count = await articles.count();
    if (count > 0) {
      await articles.nth(count - 1).scrollIntoViewIfNeeded();
    }
    await expect(page.getByTestId('conteo-aviso')).toHaveText(/^El conteo de hoy está pendiente\. \d+ de \d+ guardados?\.$/);
    await expect(page.getByText(/Faltan \d+ obligatorios|Falta 1 obligatorio|Obligatorios completos/)).toBeVisible();
    // "Siguiente pendiente" is gone: every compulsory product has to be registered anyway.
    await expect(page.getByRole('button', { name: 'Siguiente pendiente' })).toHaveCount(0);

    for (const vp of viewports) {
      await shot(page, 'mid-scroll', vp);
    }

    // Unsaved leave dialog: Cambiar reopens the card with its value; + makes it unsaved.
    await card.getByRole('button', { name: 'Cambiar', exact: true }).click();
    await plus.click();
    await page.getByRole('link', { name: 'Historial' }).click();
    await expect(page.getByRole('heading', { name: /productos? sin guardar/i })).toBeVisible();
    await page.getByRole('button', { name: 'Seguir contando', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();

    // Finish remaining due products via API so Revisar works
    const sessionRes = await page.request.get('/api/stock/counts/sessions/open');
    const sessionId = (await sessionRes.json()).session.id as string;
    const stockRes = await page.request.get('/api/stock');
    const stockBody = await stockRes.json();
    const detailRes = await page.request.get(`/api/stock/counts/sessions/${sessionId}`);
    const reviewed = new Set(
      ((await detailRes.json()).lines as { productId: string; reviewed?: boolean }[])
        .filter((l) => l.reviewed)
        .map((l) => l.productId),
    );
    const weekday = new Date().toLocaleString('en-US', { timeZone: 'Europe/Madrid', weekday: 'short' });
    const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const dow = map[weekday] ?? 0;
    for (const product of stockBody.products as {
      id: string;
      quantity: number;
      compulsoryDays?: number[];
    }[]) {
      const due = (product.compulsoryDays ?? [1, 2, 3, 4, 5, 6, 7]).includes(dow === 0 ? 7 : dow);
      if (!due || reviewed.has(product.id)) continue;
      const savedLine = await page.request.put(`/api/stock/counts/sessions/${sessionId}/lines`, {
        data: { productId: product.id, countedQty: product.quantity, reviewed: true },
      });
      expect(savedLine.ok()).toBeTruthy();
    }

    await page.goto('/conteo/revisar');
    await expect(page.getByRole('heading', { name: 'Revisar y enviar' })).toBeVisible();
    await expect(page.getByText('¿Quién ha hecho el conteo?')).toBeVisible();
    await page.getByRole('radio').first().click();
    await page.getByRole('button', { name: 'Enviar conteo', exact: true }).click();
    // Back on Conteo: the sent card, and no Empezar conteo while today's count is sent.
    await expect(page.getByRole('heading', { name: 'Conteo enviado' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Corregir conteo' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Empezar conteo' })).toHaveCount(0);
  });

  test('Admin, Usuarios stays in the Admin layout', async ({ page }) => {
    await login(page, adminEmail, adminPassword);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/admin\/control\/?$/);
    await expect(page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Admin' })).toHaveClass(/bg-sol/);
    await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Usuarios' }).click();
    await expect(page).toHaveURL(/\/admin\/usuarios\/?$/);
    await expect(page.getByRole('heading', { name: 'Usuarios' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Oficina' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Volver al conteo' })).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Admin' })).toBeVisible();

    for (const vp of viewports) {
      await shot(page, 'ajustes-usuarios', vp);
    }
  });
});
