import { expect, test, type Page } from '@playwright/test';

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
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function relogin(page: Page, email: string, password: string) {
  await page.request.post('/api/auth/logout').catch(() => null);
  await page.context().clearCookies();
  await login(page, email, password);
}

/** ISO weekday in Europe/Madrid (1 = lunes ... 7 = domingo). */
function madridIsoDay() {
  const wd = new Date().toLocaleString('en-US', { timeZone: 'Europe/Madrid', weekday: 'short' });
  const map: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  return map[wd] ?? 1;
}

test.describe('Conteo bottom bar and optional products', () => {
  test('bar counts compulsory only, optional row toggles, bar never covers the last card, enables at 0', async ({
    page,
  }) => {
    test.setTimeout(180_000);

    // Admin: clean open count, add one always-optional product (no family).
    await login(page, adminEmail, adminPassword);
    const open = await (await page.request.get('/api/stock/counts/sessions/open')).json();
    if (open.session?.id) await page.request.post(`/api/stock/counts/sessions/${open.session.id}/cancel`);
    const units = (await (await page.request.get('/api/units')).json()).units as { id: string }[];
    const optionalName = `E2E Opcional ${Date.now()}`;
    const created = await page.request.post('/api/products', {
      data: { name: optionalName, unitBaseId: units[0].id, compulsoryDays: [] },
    });
    expect(created.ok()).toBeTruthy();
    const optionalId = (await created.json()).product.id as string;

    // Shop user counts.
    await relogin(page, userEmail, userPassword);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible({ timeout: 20_000 });
    const startBtn = page.getByRole('button', { name: 'Empezar conteo' });
    // Issue #56: wait until Conteo has loaded (an enabled count field, or "Empezar conteo")
    // before deciding; reading the button on the first frame raced the data and left the
    // fields disabled until the 3-minute timeout.
    await expect(
      startBtn.or(page.locator('article input[inputmode="decimal"]:not([disabled])')).first(),
    ).toBeVisible({ timeout: 20_000 });
    if (await startBtn.isVisible().catch(() => false)) await startBtn.click();
    // Wait for the count to be open (enabled fields) before going on: the click starts the
    // session asynchronously, and going offline or typing too early hung the test (#56).
    await expect(page.locator('article input[inputmode="decimal"]:not([disabled])').first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.locator('article[data-name]').first()).toBeVisible({ timeout: 20_000 });

    // No "Siguiente pendiente"; the bar shows the remaining compulsory count.
    await expect(page.getByRole('button', { name: 'Siguiente pendiente' })).toHaveCount(0);
    const bar = page.locator('[data-conteo-bar]');
    await expect(bar.getByText(/Faltan \d+ obligatorios|Falta 1 obligatorio/)).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Revisar y enviar' })).toBeDisabled();
    await expect(bar.getByRole('progressbar', { name: 'Progreso del conteo' })).toBeVisible();

    // The optional product sits collapsed in its family's "N opcionales" row.
    const optionalCard = page.locator(`article[data-name="${optionalName}"]`);
    await expect(optionalCard).toHaveCount(0);
    const row = page.locator('[data-family-id="sin-familia"] [data-optional-row]');
    await row.scrollIntoViewIfNeeded();
    await expect(row).toHaveAttribute('aria-expanded', 'false');
    await row.click();
    await expect(row).toHaveAttribute('aria-expanded', 'true');
    await expect(optionalCard).toBeVisible();
    await expect(optionalCard.getByText('Opcional', { exact: true })).toBeVisible();
    await row.click();
    await expect(row).toHaveAttribute('aria-expanded', 'false');
    await expect(optionalCard).toHaveCount(0);

    // At 375px the bar never covers the last card.
    await page.setViewportSize({ width: 375, height: 812 });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(200);
    const overlap = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('article[data-product-id]'));
      const last = cards[cards.length - 1];
      const barEl = document.querySelector('[data-conteo-bar]');
      if (!last || !barEl) return null;
      return {
        lastBottom: last.getBoundingClientRect().bottom,
        barTop: barEl.getBoundingClientRect().top,
      };
    });
    expect(overlap).not.toBeNull();
    expect(overlap!.lastBottom).toBeLessThanOrEqual(overlap!.barTop);

    // Save every compulsory product (optional one stays empty): bar says Todo listo and enables.
    const session = (await (await page.request.get('/api/stock/counts/sessions/open')).json()).session;
    const products = (await (await page.request.get('/api/stock')).json()).products as {
      id: string;
      quantity: number;
      compulsoryDays?: number[];
    }[];
    const iso = madridIsoDay();
    for (const p of products) {
      if (!(p.compulsoryDays ?? []).includes(iso)) continue;
      const res = await page.request.put(`/api/stock/counts/sessions/${session.id}/lines`, {
        data: { productId: p.id, countedQty: Math.max(0, Number(p.quantity) || 0), reviewed: true },
      });
      expect(res.ok()).toBeTruthy();
    }
    await page.reload();
    await expect(bar.getByText('Todo listo')).toBeVisible({ timeout: 15_000 });
    await expect(bar.getByRole('button', { name: 'Revisar y enviar' })).toBeEnabled();
    const detail = await (await page.request.get(`/api/stock/counts/sessions/${session.id}`)).json();
    expect((detail.lines as { productId: string }[]).some((l) => l.productId === optionalId)).toBe(false);

    // Clean up: cancel the count, deactivate the scratch product.
    await relogin(page, adminEmail, adminPassword);
    await page.request.post(`/api/stock/counts/sessions/${session.id}/cancel`);
    await page.request.patch(`/api/products/${optionalId}`, { data: { isActive: false } });
  });
});
