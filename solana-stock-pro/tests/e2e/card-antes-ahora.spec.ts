import { expect, test, type Locator, type Page } from '@playwright/test';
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

async function login(page: Page) {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible({ timeout: 20_000 });
  await page.locator('input[type="email"]').fill(adminEmail);
  await page.locator('input[type="password"]').fill(adminPassword);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function createProduct(page: Page, name: string, unitBaseId: string, minStock: number) {
  const res = await page.request.post('/api/products', {
    data: { suppliers: await supplierLinks(page), name, unitBaseId, minStock, countOrder: 0, isActive: true },
  });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).product.id as string;
}

async function startSession(page: Page) {
  const open = await (await page.request.get('/api/stock/counts/sessions/open')).json();
  if (open.session?.id) await page.request.post(`/api/stock/counts/sessions/${open.session.id}/cancel`);
  const started = await page.request.post('/api/stock/counts/sessions', { data: {} });
  expect(started.ok()).toBeTruthy();
  return (await started.json()).session.id as string;
}

/** Saves every product compulsory today (its stock value unless overridden). */
async function fillDueLines(page: Page, sessionId: string, overrides: Record<string, number>) {
  const stock = (await (await page.request.get('/api/stock')).json()).products as {
    id: string;
    quantity: number;
    compulsoryDays?: number[];
  }[];
  const weekday = new Date().toLocaleString('en-US', { timeZone: 'Europe/Madrid', weekday: 'short' });
  const map: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  const iso = map[weekday] ?? 1;
  for (const p of stock) {
    const has = Object.prototype.hasOwnProperty.call(overrides, p.id);
    if (!has && !(p.compulsoryDays ?? []).includes(iso)) continue;
    const res = await page.request.put(`/api/stock/counts/sessions/${sessionId}/lines`, {
      data: { productId: p.id, countedQty: has ? overrides[p.id] : Math.max(0, Number(p.quantity) || 0), reviewed: true },
    });
    expect(res.ok()).toBeTruthy();
  }
}

/** Every status text (and any .badge) has no background: plain coloured text, never a pill. */
async function expectNoPills(scope: Locator) {
  const backgrounds = await scope
    .locator('[data-testid="conteo-inusual"], [data-testid="revisar-motivo"], .badge')
    .evaluateAll((els) =>
      els.map((el) => {
        const cs = getComputedStyle(el);
        return { text: el.textContent, bg: cs.backgroundColor, radius: cs.borderTopLeftRadius, border: cs.borderTopWidth };
      }),
    );
  expect(backgrounds.length).toBeGreaterThan(0);
  for (const b of backgrounds) {
    expect(b.bg, `"${b.text}" background`).toBe('rgba(0, 0, 0, 0)');
    expect(b.border, `"${b.text}" border`).toBe('0px');
  }
}

test.describe('Tarjeta de Conteo: Antes y Ahora', () => {
  test('Antes and Ahora; the minimum on the bar; Sin dato; no bar without a minimum; no hoy or ayer; no pills', async ({ page }) => {
    test.setTimeout(120_000);
    await login(page);
    const stamp = Date.now();
    const unitRes = await page.request.post('/api/units', {
      data: { name: `Kilos tarjeta ${stamp}`, abrev: 'kg', countStep: 0.5 },
    });
    expect(unitRes.ok()).toBeTruthy();
    const unitId = (await unitRes.json()).unit.id as string;
    const emp = await page.request.post('/api/employees', { data: { name: `Tarjeta ${stamp}` } });
    const employeeId = (await emp.json()).employee.id as string;

    // First count registers 8 kg for a product with a minimum of 10 kg.
    const conMinimo = await createProduct(page, `Tarjeta con mínimo ${stamp}`, unitId, 10);
    const first = await startSession(page);
    await fillDueLines(page, first, { [conMinimo]: 8 });
    expect(
      (await page.request.post(`/api/stock/counts/sessions/${first}/submit`, { data: { employeeId } })).ok(),
    ).toBeTruthy();
    // A product created afterwards has no previous count and no minimum.
    const sinMinimo = await createProduct(page, `Tarjeta sin mínimo ${stamp}`, unitId, 0);
    const second = await startSession(page);

    for (const width of [375, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Conteo del día', level: 1 })).toBeVisible({ timeout: 20_000 });

      const a = page.locator(`article[data-product-id="${conMinimo}"]`);
      await a.scrollIntoViewIfNeeded();
      // Card v3: "Antes 8 kg" on the name row; the minimum is a bar tick.
      await expect(a.getByTestId('conteo-antes').locator('xpath=..')).toHaveText('Antes 8 kg');
      await expect(a.getByTestId('stock-bar-min')).toHaveText('Mín. 10');
      // The field starts at Antes ("Ahora" stays for screen readers only).
      await expect(a.getByRole('textbox', { name: 'Ahora' })).toHaveValue('8');
      // No text under the bar: no status and no Valor inusual.
      await expect(a.getByTestId('conteo-estado')).toHaveCount(0);
      await expect(a.getByTestId('conteo-inusual')).toHaveCount(0);
      await expect(a).not.toContainText(/\b(hoy|ayer)\b/i);
      await expect(a).not.toContainText('·');
      // The card has no status text left to check for pills (Revisar is checked below).

      const b = page.locator(`article[data-product-id="${sinMinimo}"]`);
      await expect(b.getByTestId('conteo-antes')).toHaveText('Sin dato');
      // No Antes: the field starts empty with a muted 0. No minimum and no maximum: no bar, no flag.
      await expect(b.getByRole('textbox', { name: 'Ahora' })).toHaveValue('');
      await expect(b.getByRole('textbox', { name: 'Ahora' })).toHaveAttribute('placeholder', '0');
      await expect(b.getByTestId('stock-bar')).toHaveCount(0);
      await expect(b.getByTestId('conteo-inusual')).toHaveCount(0);
      await expect(b).not.toContainText(/\b(hoy|ayer)\b/i);
    }

    // Revisar y enviar: the value and one reason line in plain coloured text.
    await fillDueLines(page, second, { [conMinimo]: 2, [sinMinimo]: 1 });
    await page.goto('/conteo/revisar');
    await expect(page.getByRole('heading', { name: 'Revisar y enviar' })).toBeVisible({ timeout: 15_000 });
    const row = page.getByTestId('revisar-estos').locator(`[data-name="Tarjeta con mínimo ${stamp}"]`);
    await expect(row.getByTestId('revisar-valor')).toHaveText('2 kg');
    await expect(row.getByTestId('revisar-motivo')).toHaveText('Valor inusual, antes 8 kg');
    await expectNoPills(row);
  });
});
