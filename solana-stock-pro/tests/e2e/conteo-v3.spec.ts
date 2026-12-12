import { expect, test, type Page } from '@playwright/test';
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

async function createProduct(page: Page, name: string, unitBaseId: string, minStock: number, compulsoryDays: number[]) {
  const res = await page.request.post('/api/products', {
    data: { suppliers: await supplierLinks(page), name, unitBaseId, minStock, compulsoryDays, countOrder: 0, isActive: true },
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

test.describe('Conteo v3', () => {
  test('compulsory first, the field starts at Antes, Guardar y seguir luego, Revisar lists En rotura, sent card without Empezar conteo', async ({ page }) => {
    test.setTimeout(150_000);
    await login(page);
    const stamp = Date.now();
    const unitRes = await page.request.post('/api/units', { data: { name: `Kilos v3 ${stamp}`, abrev: 'kg', countStep: 0.5 } });
    expect(unitRes.ok()).toBeTruthy();
    const unitId = (await unitRes.json()).unit.id as string;
    const employeeName = `Conteo v3 ${stamp}`;
    const emp = await page.request.post('/api/employees', { data: { name: employeeName } });
    const employeeId = (await emp.json()).employee.id as string;

    const obligName = `V3 obligatorio ${stamp}`;
    const obligatorio = await createProduct(page, obligName, unitId, 10, [1, 2, 3, 4, 5, 6, 7]);
    const opcional = await createProduct(page, `V3 opcional ${stamp}`, unitId, 0, []);

    // A first sent count gives the compulsory product Antes 8 kg.
    const first = await startSession(page);
    await fillDueLines(page, first, { [obligatorio]: 8 });
    expect((await page.request.post(`/api/stock/counts/sessions/${first}/submit`, { data: { employeeId } })).ok()).toBeTruthy();
    const second = await startSession(page);

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día', level: 1 })).toBeVisible({ timeout: 20_000 });

    // No visible title: the first line is the pending notice with the compulsory products saved.
    const aviso = page.getByTestId('conteo-aviso');
    await expect(aviso).toHaveText(/^El conteo de hoy está pendiente\. 0 de \d+ guardados?\.$/);
    // Compulsory products first, then the Opcionales divider and the rest: OBLIGATORIOS and
    // OPCIONALES in bold between two lines, no "hoy".
    const obligSection = page.getByTestId('conteo-obligatorios');
    const optSection = page.getByTestId('conteo-opcionales');
    const obligHeading = obligSection.getByRole('heading', { name: 'Obligatorios', exact: true });
    await expect(obligHeading).toHaveText('Obligatorios');
    expect(await obligHeading.evaluate((el) => [getComputedStyle(el).textTransform, getComputedStyle(el).fontWeight])).toEqual(['uppercase', '700']);
    await expect(optSection.getByRole('heading', { name: 'Opcionales', exact: true })).toBeVisible();
    // The family label: section title style, and it sticks under the header while its cards scroll.
    const familia = obligSection.getByTestId('conteo-familia').first();
    expect(await familia.evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).position])).toEqual(['18px', 'sticky']);
    // No helper line under Opcionales: the section title is enough.
    await expect(optSection.getByText('Cuéntalos si te da tiempo')).toHaveCount(0);
    const card = obligSection.locator(`article[data-product-id="${obligatorio}"]`);
    await expect(card).toHaveCount(1);
    await expect(optSection.locator(`article[data-product-id="${opcional}"]`)).toHaveCount(1);
    const obligBox = await obligSection.boundingBox();
    const optBox = await optSection.boundingBox();
    expect(obligBox!.y).toBeLessThan(optBox!.y);

    // The field starts at Antes; prefilling is not saving.
    await card.scrollIntoViewIfNeeded();
    const input = card.getByRole('textbox', { name: 'Ahora' });
    await expect(input).toHaveValue('8');
    let detail = await (await page.request.get(`/api/stock/counts/sessions/${second}`)).json();
    expect((detail.lines as { productId: string; reviewed?: boolean }[]).some((l) => l.productId === obligatorio && l.reviewed)).toBe(false);

    // Guardar y seguir luego saves the typed value and stays on Conteo.
    await input.fill('3');
    await page.locator('[data-conteo-bar]').getByRole('button', { name: 'Guardar y seguir luego' }).click();
    await expect(page.getByText('Guardado. El conteo sigue abierto.')).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    await expect(card.getByTestId('conteo-ahora')).toHaveText('3 kg');
    detail = await (await page.request.get(`/api/stock/counts/sessions/${second}`)).json();
    const line = (detail.lines as { productId: string; countedQty: number; reviewed?: boolean }[]).find(
      (l) => l.productId === obligatorio,
    );
    expect(line?.reviewed).toBe(true);
    expect(Number(line?.countedQty)).toBe(3);

    // Revisar: 3 kg against a minimum of 10 is En rotura, under "Revisa estos productos".
    await fillDueLines(page, second, { [obligatorio]: 3 });
    await page.reload();
    const bar = page.locator('[data-conteo-bar]');
    await expect(bar.getByText('Obligatorios completos')).toBeVisible({ timeout: 15_000 });
    await bar.getByRole('button', { name: 'Revisar y enviar' }).click();
    await expect(page.getByRole('heading', { name: 'Revisar y enviar' })).toBeVisible({ timeout: 15_000 });
    const estos = page.getByTestId('revisar-estos');
    await expect(estos.getByRole('heading', { name: /^Revisa estos productos, \d+$/ })).toBeVisible();
    const row = estos.locator(`[data-name="${obligName}"]`);
    await expect(row.getByTestId('revisar-motivo')).toHaveText('En rotura, mínimo 10 kg');
    await expect(row.getByTestId('revisar-valor')).toHaveText('3 kg');

    // After sending: Conteo enviado with Corregir conteo, and no Empezar conteo.
    await page.getByRole('radio', { name: employeeName }).click();
    await page.getByRole('button', { name: 'Enviar conteo', exact: true }).click();
    const sent = page.getByTestId('conteo-enviado');
    await expect(sent.getByRole('heading', { name: 'Conteo enviado' })).toBeVisible({ timeout: 20_000 });
    await expect(sent).toContainText(`Por ${employeeName}, hoy a las `);
    await expect(sent).toContainText('Puedes corregirlo hoy hasta las 23:59.');
    await expect(sent.getByRole('button', { name: 'Corregir conteo' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Empezar conteo' })).toHaveCount(0);

    await page.request.patch(`/api/products/${obligatorio}`, { data: { isActive: false } });
    await page.request.patch(`/api/products/${opcional}`, { data: { isActive: false } });
  });
});
