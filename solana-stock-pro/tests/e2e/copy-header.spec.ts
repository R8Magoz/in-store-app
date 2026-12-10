import { expect, test, type Locator, type Page } from '@playwright/test';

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

/** Fails if the element breaks over more than one line (its height equals one line height). */
async function expectOneLine(locator: Locator, label: string) {
  await expect(locator).toBeVisible();
  const m = await locator.evaluate((el) => {
    const cs = getComputedStyle(el);
    const lineHeight = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
    // An inline element with children has one rect per fragment; count distinct line tops instead.
    const tops = new Set(Array.from(el.getClientRects(), (r) => Math.round(r.top)));
    return { height: el.getBoundingClientRect().height, lineHeight, lines: tops.size };
  });
  expect(m.lines, `${label}: lines`).toBe(1);
  expect(m.height, `${label}: height ${m.height} vs line height ${m.lineHeight}`).toBeLessThanOrEqual(m.lineHeight + 1);
}

const SIZES = [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
] as const;

async function login(page: Page) {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible({ timeout: 20_000 });
  await page.locator('input[type="email"]').fill(adminEmail);
  await page.locator('input[type="password"]').fill(adminPassword);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function box(locator: Locator) {
  await expect(locator).toBeVisible();
  const b = await locator.boundingBox();
  expect(b).not.toBeNull();
  return b!;
}

async function cancelOpenSession(page: Page) {
  const open = await (await page.request.get('/api/stock/counts/sessions/open')).json();
  if (open.session?.id) {
    await page.request.post(`/api/stock/counts/sessions/${open.session.id}/cancel`);
  }
}

async function kgUnitId(page: Page) {
  const list = (await (await page.request.get('/api/units')).json()).units as { id: string; abrev?: string }[];
  const kg = list.find((u) => (u.abrev || '').toLowerCase() === 'kg');
  if (kg) return kg.id;
  const created = await page.request.post('/api/units', {
    data: { name: `Kilogramos copia ${Date.now()}`, abrev: 'kg' },
  });
  expect(created.ok()).toBeTruthy();
  return (await created.json()).unit.id as string;
}

async function createProduct(page: Page, name: string, unitId: string, initial: number) {
  const created = await page.request.post('/api/products', {
    data: { name, unitBaseId: unitId, minStock: 0, countOrder: 0, isActive: true },
  });
  expect(created.ok()).toBeTruthy();
  const id = (await created.json()).product.id as string;
  const moved = await page.request.post('/api/stock/movements', {
    data: { productId: id, type: 'inicial', quantity: initial, reason: 'copia' },
  });
  expect(moved.ok()).toBeTruthy();
  return id;
}

/** Saves every compulsory product of today (stock value unless overridden). */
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

async function startSession(page: Page) {
  const started = await page.request.post('/api/stock/counts/sessions', { data: {} });
  expect(started.ok()).toBeTruthy();
  return (await started.json()).session.id as string;
}

test.describe('Reglas de texto y cabecera', () => {
  test('Revisar shows "antes: 8 kg" and Historial Cambios shows "de 12 a 2 kg"', async ({ page }) => {
    test.setTimeout(180_000);
    await login(page);
    await cancelOpenSession(page);

    const stamp = Date.now();
    const unitId = await kgUnitId(page);
    const antesId = await createProduct(page, `Copia antes ${stamp}`, unitId, 8);
    const cambioId = await createProduct(page, `Copia cambio ${stamp}`, unitId, 12);
    const emp = await page.request.post('/api/employees', { data: { name: `Copia Contador ${stamp}` } });
    expect(emp.ok()).toBeTruthy();
    const employeeId = (await emp.json()).employee.id as string;

    // First count registers 8 kg and 12 kg.
    const first = await startSession(page);
    await fillDueLines(page, first, { [antesId]: 8, [cambioId]: 12 });
    expect(
      (await page.request.post(`/api/stock/counts/sessions/${first}/submit`, { data: { employeeId } })).ok(),
    ).toBeTruthy();

    // Second count drops both to 2 kg: an unusual value against the previous one.
    const second = await startSession(page);
    await fillDueLines(page, second, { [antesId]: 2, [cambioId]: 2 });

    await page.goto('/conteo/revisar');
    await expect(page.getByRole('heading', { name: 'Revisar y enviar' })).toBeVisible({ timeout: 15_000 });
    const antesRow = page.locator('li').filter({ hasText: `Copia antes ${stamp}` }).first();
    await expect(antesRow).toContainText('antes: 8 kg');
    // Rendered text, not only the DOM: a flex badge can drop the space between items.
    expect((await antesRow.getByText(/Valor inusual/).innerText()).replace(/\s+/g, ' ')).toContain('antes: 8 kg');
    await expect(page.locator('body')).not.toContainText(/antes\d/);

    expect(
      (await page.request.post(`/api/stock/counts/sessions/${second}/submit`, { data: { employeeId } })).ok(),
    ).toBeTruthy();

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/historial');
    await expect(page.getByRole('heading', { name: 'Historial' })).toBeVisible();
    const card = page.locator(`li[data-session-id="${second}"]`);
    await expect(card).toBeVisible({ timeout: 15_000 });
    await card.getByRole('button').first().click();
    const cambios = card.locator('[aria-label="Cambios desde el conteo anterior"]');
    await expect(cambios).toBeVisible();
    const cambioRow = cambios.locator('li').filter({ hasText: `Copia cambio ${stamp}` }).first();
    await expect(cambioRow).toContainText('de 12 a 2 kg');
    await expectOneLine(cambioRow.getByTestId('cambio-valor'), 'Cambios value');
    await expectOneLine(cambioRow.getByTestId('cambio-diferencia'), 'Cambios difference');
  });

  test('Ajustes title is plain text and the session menu says "Cerrar sesión"', async ({ page }) => {
    await login(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/ajustes/productos');
    await expect(page.getByRole('heading', { name: 'Productos', level: 1 })).toBeVisible();

    const header = page.getByTestId('ajustes-header-title');
    const title = header.getByText('Ajustes', { exact: true });
    await expect(title).toBeVisible();
    expect(await title.evaluate((el) => Boolean(el.closest('a, [role="link"]')))).toBe(false);
    await expect(header.locator('a, [role="link"]')).toHaveCount(0);
    await expect(header).not.toContainText('·');

    await expect(
      page.getByRole('navigation', { name: 'Ajustes' }).getByRole('button', { name: 'Cerrar sesión', exact: true }),
    ).toBeVisible();

    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByRole('button', { name: 'Elegir sección de Ajustes' }).click();
    await expect(page.getByRole('listbox').getByRole('button', { name: 'Cerrar sesión', exact: true })).toBeVisible();
    expect(await page.content()).not.toContain('de la tablet');
  });

  test('Conteo header lines up with the page content at 1280px and 375px', async ({ page }) => {
    test.setTimeout(120_000);
    await login(page);
    await cancelOpenSession(page);
    const unitId = await kgUnitId(page);
    await createProduct(page, `Copia cabecera ${Date.now()}`, unitId, 5);
    await startSession(page);

    for (const size of SIZES) {
      await page.setViewportSize(size);
      await page.goto('/');
      const h1 = page.getByRole('heading', { name: 'Conteo del día', level: 1 });
      await expect(h1).toBeVisible({ timeout: 20_000 });
      const card = page.locator('article[data-name]').first();
      const logo = await box(page.getByTestId('store-logo').locator('img'));
      const gear = await box(page.getByTestId('store-gear'));
      const titleBox = await box(h1);
      const cardBox = await box(card);

      expect(Math.abs(logo.x - titleBox.x), `logo.left vs title.left at ${size.width}px`).toBeLessThanOrEqual(1);
      expect(
        Math.abs(gear.x + gear.width - (cardBox.x + cardBox.width)),
        `gear.right vs card.right at ${size.width}px`,
      ).toBeLessThanOrEqual(1);
      expect(Math.round(gear.width)).toBe(44);
      expect(Math.round(gear.height)).toBe(44);
      expect(Math.round(logo.height)).toBe(size.width < 640 ? 32 : 36);
      if (size.width === 375) {
        const counter = page.getByTestId('family-counter').first();
        await expect(counter).toHaveText(/^\d+ de \d+$/);
        await expectOneLine(counter, 'family counter');
      }
    }
  });

  test('Ajustes header lines up with the page content at 1280px and 375px', async ({ page }) => {
    await login(page);
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await page.goto('/ajustes/productos');
      await expect(page.getByRole('heading', { name: 'Productos', level: 1 })).toBeVisible();
      const title = await box(page.getByTestId('ajustes-header-title'));
      const volver = await box(page.getByTestId('ajustes-volver'));
      const menu = await box(page.getByRole('complementary', { name: 'Menú de Ajustes' }));
      const content = await box(page.locator('main > *').first());

      expect(Math.abs(title.x - menu.x), `title.left vs content.left at ${size.width}px`).toBeLessThanOrEqual(1);
      expect(
        Math.abs(volver.x + volver.width - (content.x + content.width)),
        `volver.right vs content.right at ${size.width}px`,
      ).toBeLessThanOrEqual(1);
    }
  });

  test('Modo encargado: the time left stays on one line at 375px', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible({ timeout: 20_000 });
    await page.locator('input[type="email"]').fill(userEmail);
    await page.locator('input[type="password"]').fill(userPassword);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).not.toHaveURL(/\/login/);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/ajustes');
    await expect(page.getByRole('heading', { name: 'Modo encargado' })).toBeVisible({ timeout: 15_000 });
    await page.locator('#encargado-email').fill(adminEmail);
    await page.locator('#encargado-clave').fill(adminPassword);
    await page.getByRole('button', { name: 'Entrar como encargado' }).click();
    await expect(page).toHaveURL(/\/ajustes\/productos/, { timeout: 15_000 });
    const remaining = page.getByTestId('encargado-remaining');
    await expect(remaining).toHaveText(/^(\d+ min|expira ya)$/);
    await expectOneLine(remaining, 'N min');
    // The name and the time stay together: only "Modo encargado:" may end a line.
    await expectOneLine(remaining.locator('xpath=..'), 'name and time');
  });
});
