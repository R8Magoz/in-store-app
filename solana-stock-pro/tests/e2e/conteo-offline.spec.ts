import { expect, test, type Page } from '@playwright/test';
import { ensureOpenCount } from './open-count';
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

test.describe('WP3 Conteo offline queue', () => {
  test('queues 3 saves offline, survives reload, flushes once online', async ({ page }) => {
    test.setTimeout(180_000);
    await login(page, adminEmail, adminPassword);

    const openRes = await page.request.get('/api/stock/counts/sessions/open');
    const openBody = await openRes.json();
    if (openBody.session?.id) {
      await page.request.post(`/api/stock/counts/sessions/${openBody.session.id}/cancel`);
    }

    const units = await page.request.get('/api/units');
    const unitId = ((await units.json()).units as { id: string }[])[0]?.id;
    expect(unitId).toBeTruthy();

    const stamp = Date.now();
    const names: string[] = [];
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const name = `E2E Offline ${i + 1} ${stamp}`;
      const created = await page.request.post('/api/products', {
        data: { suppliers: await supplierLinks(page),
          name,
          unitBaseId: unitId,
          minStock: 2,
          countOrder: i,
          isActive: true,
        },
      });
      expect(created.ok()).toBeTruthy();
      ids.push((await created.json()).product.id as string);
      names.push(name);
    }

    await page.goto('about:blank'); // see login(): no live app page while the session changes
    await page.context().clearCookies();
    await login(page, userEmail, userPassword);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible();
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
    await expect(page.locator(`article[data-name="${names[0]}"]`)).toBeVisible({ timeout: 15_000 });

    const sessionRes = await page.request.get('/api/stock/counts/sessions/open');
    const sessionId = (await sessionRes.json()).session.id as string;

    await page.context().setOffline(true);

    const qtys = [3, 5, 7];
    for (let i = 0; i < 3; i++) {
      const card = page.locator(`article[data-name="${names[i]}"]`);
      await card.scrollIntoViewIfNeeded();
      await card.locator('input[inputmode="decimal"]').fill(String(qtys[i]));
      await card.getByRole('button', { name: 'Guardar', exact: true }).click();
      await expect(card.getByText('Pendiente de enviar')).toBeVisible();
    }

    await expect(page.getByRole('status')).toContainText('Sin conexión: 3 cambios pendientes');

    // Remount Conteo while still offline. Full document reload cannot fetch the
    // Vite shell without a service worker; tab navigation remounts the page under
    // context.setOffline(true) and restores from snapshot + localStorage queue.
    await page.getByRole('link', { name: 'Historial' }).click();
    await expect(page.getByRole('heading', { name: 'Historial' })).toBeVisible({ timeout: 10_000 });
    await page.getByRole('link', { name: 'Conteo' }).click();

    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('status')).toContainText('Sin conexión: 3 cambios pendientes');
    for (let i = 0; i < 3; i++) {
      const card = page.locator(`article[data-name="${names[i]}"]`);
      await expect(card.getByText('Pendiente de enviar')).toBeVisible();
      // Offline save collapses to saved-card layout (no stepper); qty shows as Ahora.
      await expect(card.locator('input[inputmode="decimal"]')).toHaveCount(0);
      await expect(card.getByTestId('conteo-ahora')).toHaveText(new RegExp(`^${qtys[i]}\\s`));
    }

    const putBodies: string[] = [];
    page.on('request', (req) => {
      if (req.method() === 'PUT' && req.url().includes(`/sessions/${sessionId}/lines`)) {
        putBodies.push(req.postData() || '');
      }
    });

    await page.context().setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.getByText(/Sin conexión:/)).toHaveCount(0, { timeout: 20_000 });

    for (const name of names) {
      const card = page.locator(`article[data-name="${name}"]`);
      await expect(card.getByText(/Guardado/)).toBeVisible({ timeout: 20_000 });
      await expect(card.getByText('Pendiente de enviar')).toHaveCount(0);
    }

    expect(putBodies.length).toBe(3);
    const savedProductIds = putBodies.map((body) => (JSON.parse(body) as { productId: string }).productId);
    expect(new Set(savedProductIds).size).toBe(3);
    for (const id of ids) {
      expect(savedProductIds.filter((x) => x === id)).toHaveLength(1);
    }

    const detail = await page.request.get(`/api/stock/counts/sessions/${sessionId}`);
    expect(detail.ok()).toBeTruthy();
    const lines = (await detail.json()).lines as {
      productId: string;
      countedQty: number;
      reviewed?: boolean;
    }[];
    for (let i = 0; i < 3; i++) {
      const line = lines.find((l) => l.productId === ids[i]);
      expect(line, `line for ${ids[i]}`).toBeTruthy();
      expect(line!.reviewed).toBe(true);
      expect(Number(line!.countedQty)).toBe(qtys[i]);
      expect(lines.filter((l) => l.productId === ids[i])).toHaveLength(1);
    }

    const queued = await page.evaluate(() => {
      try {
        return JSON.parse(localStorage.getItem('solana.conteo.offlineQueue.v1') || '[]');
      } catch {
        return [];
      }
    });
    expect(queued.filter((q: { sessionId: string }) => q.sessionId === sessionId)).toHaveLength(0);
  });
});
