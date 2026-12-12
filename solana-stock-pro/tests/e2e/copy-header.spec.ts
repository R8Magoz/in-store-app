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
    data: { suppliers: await supplierLinks(page), name, unitBaseId: unitId, minStock: 0, countOrder: 0, isActive: true },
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
  test('Revisar shows "antes: 8 kg" and the Historial overview keeps "2 kg" on one line', async ({ page }) => {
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
    const antesRow = page.getByTestId('revisar-fila').filter({ hasText: `Copia antes ${stamp}` }).first();
    await expect(antesRow.getByTestId('revisar-valor')).toHaveText('2 kg');
    await expect(antesRow.getByTestId('revisar-motivo')).toHaveText('Valor inusual, antes 8 kg');

    expect(
      (await page.request.post(`/api/stock/counts/sessions/${second}/submit`, { data: { employeeId } })).ok(),
    ).toBeTruthy();

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/historial');
    await expect(page.getByRole('heading', { name: 'Historial' })).toBeVisible();
    const card = page.locator(`li[data-session-id="${second}"]`);
    await expect(card).toBeVisible({ timeout: 15_000 });
    await card.click();
    const valor = page.locator(`tr[data-product-id="${cambioId}"]`).getByTestId('resumen-valor');
    await expect(valor).toHaveText('2\u00A0kg');
    await expectOneLine(valor, 'Historial overview value');
  });

  test('Admin uses the app header (no "Ajustes") and the session menu says "Cerrar sesión"', async ({ page }) => {
    await login(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/admin/productos');
    await expect(page.getByRole('heading', { name: 'Productos', level: 1 })).toBeVisible();

    const header = page.getByRole('banner');
    await expect(header.getByRole('link', { name: 'Admin' })).toHaveClass(/bg-sol/);
    await expect(header).not.toContainText('Ajustes');
    await expect(header).not.toContainText('·');

    await expect(
      page.getByRole('navigation', { name: 'Admin' }).getByRole('button', { name: 'Cerrar sesión', exact: true }),
    ).toBeVisible();

    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByRole('button', { name: 'Elegir sección de Admin' }).click();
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
      await expect(page.getByTestId('store-gear')).toHaveCount(0);
      // No visible title on Conteo: the first line is the pending notice, which starts where the logo does.
      const titleBox = await box(page.getByTestId('conteo-aviso'));
      const cardBox = await box(card);

      expect(Math.abs(logo.x - titleBox.x), `logo.left vs notice.left at ${size.width}px`).toBeLessThanOrEqual(1);
      // The tabs stay inside the content width.
      const tabs = await box(page.getByRole('navigation', { name: 'Principal' }));
      expect(tabs.x + tabs.width, `tabs.right vs card.right at ${size.width}px`).toBeLessThanOrEqual(cardBox.x + cardBox.width + 1);
      expect(Math.round(logo.height)).toBe(size.width < 640 ? 32 : 36);
      // Date and time at the right edge, in line with the content's right edge, on the tabs' row;
      // no date line under the title.
      const clock = page.getByTestId('header-clock');
      await expect(clock).toBeVisible();
      const clockBox = await box(clock);
      expect(clockBox.x, `clock after the tabs at ${size.width}px`).toBeGreaterThanOrEqual(tabs.x + tabs.width);
      expect(Math.abs(clockBox.x + clockBox.width - (cardBox.x + cardBox.width)), `clock.right vs card.right at ${size.width}px`).toBeLessThanOrEqual(1);
      expect(Math.abs(clockBox.y + clockBox.height / 2 - (tabs.y + tabs.height / 2)), `clock and tabs on one row at ${size.width}px`).toBeLessThanOrEqual(4);
      expect(tabs.x + tabs.width, `tabs on screen at ${size.width}px`).toBeLessThanOrEqual(size.width);
      // Every tab label stays on one line at 15px semibold (the tab itself is a 44px target).
      for (const tab of await page.getByRole('navigation', { name: 'Principal' }).getByRole('link').all()) {
        expect(await tab.evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight])).toEqual(['15px', '600']);
        const lines = await tab.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return new Set(Array.from(range.getClientRects(), (r) => Math.round(r.top))).size;
        });
        expect(lines, `${await tab.innerText()} tab lines at ${size.width}px`).toBe(1);
      }
      // The text a sighted user sees (the screen reader copy is sr-only).
      const shown = await clock.evaluate((el) =>
        Array.from(el.children)
          .filter((c) => !c.classList.contains('sr-only') && getComputedStyle(c).display !== 'none')
          .map((c) => c.textContent)
          .join('')
          .trim(),
      );
      if (size.width < 420) {
        // Narrow phone: the tabs keep 15px and the date shortens to "11 dic".
        expect(shown, 'shortest date on a narrow phone').toMatch(/^\d{1,2} [a-z]{3}$/);
      } else if (size.width < 640) {
        expect(shown, 'short date on phone').toMatch(/^(Lun|Mar|Mié|Jue|Vie|Sáb|Dom) \d{1,2} [a-z]{3}$/);
      } else {
        expect(shown, 'long date on laptop').toMatch(/^(Lunes|Martes|Miércoles|Jueves|Viernes|Sábado|Domingo) \d{1,2} [a-z]{3}, \d{2}:\d{2}$/);
      }
      await expect(page.locator('main')).not.toContainText(/\d{1,2} de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre) de \d{4}/);
      // Historial uses exactly Conteo's content width and side padding.
      await page.goto('/historial');
      const histTitle = page.getByRole('heading', { name: 'Historial', level: 1 });
      await expect(histTitle).toBeVisible({ timeout: 20_000 });
      const histRoot = await box(page.locator('main > div > div').first());
      expect(Math.abs(histRoot.x - cardBox.x), `Historial left vs Conteo at ${size.width}px`).toBeLessThanOrEqual(1);
      expect(Math.abs(histRoot.width - cardBox.width), `Historial width vs Conteo at ${size.width}px`).toBeLessThanOrEqual(1);
      await page.goto('/');
      await expect(h1).toBeVisible({ timeout: 20_000 });
      if (size.width === 375) {
        await expect(page.getByTestId('conteo-aviso')).toHaveText(/^El conteo de hoy está pendiente\. \d+ de \d+ guardados?\.$/);
      }
    }
  });

  test('Admin header lines up with the menu at 1280px and 375px', async ({ page }) => {
    await login(page);
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await page.goto('/admin/productos');
      await expect(page.getByRole('heading', { name: 'Productos', level: 1 })).toBeVisible();
      const logo = await box(page.getByTestId('store-logo').locator('img'));
      const menu = await box(page.getByRole('complementary', { name: 'Menú de Admin' }));
      expect(Math.abs(logo.x - menu.x), `logo.left vs menu.left at ${size.width}px`).toBeLessThanOrEqual(1);
      await expect(page.getByTestId('ajustes-volver')).toHaveCount(0);
    }
  });

  test('Admin, laptop: Cerrar sesión ends where the page content ends', async ({ page }) => {
    test.setTimeout(90_000);
    await login(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const [path, heading] of [
      ['/admin/control', 'Control de stock'],
      ['/admin/tendencias', 'Tendencias'],
      ['/admin/productos', 'Productos'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible({ timeout: 20_000 });
      await page.waitForLoadState('networkidle');
      const m = await page.evaluate(() => {
        const main = document.querySelector('main')!;
        let content = 0;
        for (const el of Array.from(main.querySelectorAll('*'))) {
          const cs = getComputedStyle(el);
          if (cs.position === 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') continue;
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) content = Math.max(content, r.bottom + window.scrollY);
        }
        const nav = document.querySelector('nav[aria-label="Admin"]')!;
        const links = nav.querySelectorAll('a');
        const lastLink = links[links.length - 1].getBoundingClientRect().bottom + window.scrollY;
        const btn = Array.from(nav.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Cerrar sesión')!;
        return { content, lastLink, logout: btn.getBoundingClientRect().bottom + window.scrollY };
      });
      // A page shorter than the menu cannot line up: Cerrar sesión then follows the menu.
      if (m.content > m.lastLink + 80) {
        expect(Math.abs(m.logout - m.content), `${path}: Cerrar sesión ${m.logout} vs content end ${m.content}`).toBeLessThanOrEqual(2);
      } else {
        expect(m.logout, `${path}: Cerrar sesión right under the menu`).toBeLessThanOrEqual(m.lastLink + 80);
      }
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
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Modo encargado' })).toBeVisible({ timeout: 15_000 });
    await page.locator('#encargado-email').fill(adminEmail);
    await page.locator('#encargado-clave').fill(adminPassword);
    await page.getByRole('button', { name: 'Entrar como encargado' }).click();
    await expect(page).toHaveURL(/\/admin\/control/, { timeout: 15_000 });
    const remaining = page.getByTestId('encargado-remaining');
    await expect(remaining).toHaveText(/^(\d+ min|expira ya)$/);
    await expectOneLine(remaining, 'N min');
    // The name and the time stay together: only "Modo encargado:" may end a line.
    await expectOneLine(remaining.locator('xpath=..'), 'name and time');
  });
});
