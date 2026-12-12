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

/** The value fits in the input and the input (so its text) ends before the unit label. */
async function expectValueVisible(card: Locator, expected: string) {
  const input = card.getByRole('textbox', { name: 'Ahora' });
  await expect(input).toHaveValue(expected);
  const m = await input.evaluate((el) => {
    const inp = el as HTMLInputElement;
    const unit = inp.parentElement?.querySelector('[data-stepper-unit]') as HTMLElement | null;
    const r = inp.getBoundingClientRect();
    const u = unit?.getBoundingClientRect();
    const fontSize = parseFloat(getComputedStyle(inp).fontSize);
    return {
      scrollWidth: inp.scrollWidth,
      clientWidth: inp.clientWidth,
      inputRight: r.right,
      unitLeft: u ? u.left : Infinity,
      unitText: unit?.textContent ?? '',
      fontSize,
    };
  });
  expect(m.scrollWidth, `"${expected}" fits in the field`).toBeLessThanOrEqual(m.clientWidth);
  expect(m.inputRight, `"${expected}" ends before the unit "${m.unitText}"`).toBeLessThanOrEqual(m.unitLeft + 1);
  expect(m.fontSize).toBeGreaterThanOrEqual(16);
}

test.describe('Campo de conteo en móvil', () => {
  test('the number is fully visible next to the unit at 375px and 320px; one row at 375px', async ({ page }) => {
    test.setTimeout(120_000);
    await login(page);
    const stamp = Date.now();
    const unitRes = await page.request.post('/api/units', {
      data: { name: `Kilos campo ${stamp}`, abrev: 'kg', countStep: 0.5 },
    });
    expect(unitRes.ok()).toBeTruthy();
    const unitId = (await unitRes.json()).unit.id as string;
    const prodRes = await page.request.post('/api/products', {
      data: { suppliers: await supplierLinks(page), name: `Campo kg ${stamp}`, unitBaseId: unitId, minStock: 0, countOrder: 0, isActive: true },
    });
    expect(prodRes.ok()).toBeTruthy();
    const productId = (await prodRes.json()).product.id as string;
    const open = await (await page.request.get('/api/stock/counts/sessions/open')).json();
    if (open.session?.id) await page.request.post(`/api/stock/counts/sessions/${open.session.id}/cancel`);
    expect((await page.request.post('/api/stock/counts/sessions', { data: {} })).ok()).toBeTruthy();

    for (const width of [375, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Conteo del día', level: 1 })).toBeVisible({ timeout: 20_000 });
      const card = page.locator(`article[data-product-id="${productId}"]`);
      await card.scrollIntoViewIfNeeded();
      const input = card.getByRole('textbox', { name: 'Ahora' });
      await expect(input).toHaveAttribute('placeholder', '0');

      const plus = card.getByRole('button', { name: 'Sumar', exact: true });
      await plus.click();
      await plus.click();
      await plus.click();
      await expectValueVisible(card, '1,5');

      await input.fill('12,5');
      await expectValueVisible(card, '12,5');

      if (width === 375) {
        const minus = await card.getByRole('button', { name: 'Restar', exact: true }).boundingBox();
        const field = await input.boundingBox();
        const plusBox = await plus.boundingBox();
        const save = await card.getByRole('button', { name: 'Guardar' }).boundingBox();
        expect(minus && field && plusBox && save).toBeTruthy();
        // One row: left to right, and every control overlaps the field's vertical band.
        expect(minus!.x + minus!.width).toBeLessThanOrEqual(field!.x);
        expect(field!.x + field!.width).toBeLessThanOrEqual(plusBox!.x);
        expect(plusBox!.x + plusBox!.width).toBeLessThanOrEqual(save!.x);
        for (const b of [minus!, plusBox!, save!]) {
          expect(b.y).toBeLessThan(field!.y + field!.height);
          expect(b.y + b.height).toBeGreaterThan(field!.y);
          expect(b.height).toBeGreaterThanOrEqual(44);
        }
        expect(minus!.width).toBeGreaterThanOrEqual(44);
        expect(plusBox!.width).toBeGreaterThanOrEqual(44);
      }
      await input.fill('');
    }
  });
});
