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
  await expect(page).toHaveURL(/\/$/);
}

/** Width of the fill as a share of the track, 0 to 100. */
async function fillPct(card: ReturnType<Page['locator']>) {
  const track = await card.getByTestId('stock-bar-track').boundingBox();
  const fill = await card.getByTestId('stock-bar-fill').boundingBox();
  expect(track && fill).toBeTruthy();
  return (fill!.width / track!.width) * 100;
}

test.describe('Conteo card v2', () => {
  test('the bar follows the field: 5,5 of Mín. 8 and Máx. 25 is 22 % En rotura, + gives 6, 9 is Casi en el mínimo, never any text under the bar', async ({ page }) => {
    test.setTimeout(90_000);
    await login(page);
    const open = await (await page.request.get('/api/stock/counts/sessions/open')).json();
    if (open.session?.id) await page.request.post(`/api/stock/counts/sessions/${open.session.id}/cancel`);
    const units = (await (await page.request.get('/api/units')).json()).units as { id: string; abrev?: string }[];
    const kg = units.find((u) => (u.abrev || '').toLowerCase() === 'kg') ?? units[0];
    const name = `Tarjeta v2 ${Date.now()}`;
    const created = await page.request.post('/api/products', {
      data: { suppliers: await supplierLinks(page), name, unitBaseId: kg.id, minStock: 8, maxStock: 25, compulsoryDays: [1, 2, 3, 4, 5, 6, 7], isActive: true },
    });
    expect(created.ok()).toBeTruthy();
    const productId = (await created.json()).product.id as string;
    expect((await page.request.post('/api/stock/counts/sessions', { data: {} })).ok()).toBeTruthy();

    await page.setViewportSize({ width: 1024, height: 800 });
    await page.goto('/');
    const card = page.locator(`article[data-product-id="${productId}"]`);
    await card.scrollIntoViewIfNeeded();
    await expect(card).toBeVisible({ timeout: 20_000 });
    const input = card.locator('input[inputmode="decimal"]');

    await input.fill('5,5');
    // No text under the bar: no status and no Valor inusual.
    await expect(card.getByTestId('conteo-estado')).toHaveCount(0);
    await expect(card.getByTestId('conteo-inusual')).toHaveCount(0);
    await expect(card.getByTestId('stock-bar')).toHaveAttribute('data-level', 'en_rotura');
    await expect.poll(() => fillPct(card)).toBeGreaterThan(20);
    expect(await fillPct(card)).toBeLessThan(24);
    await expect(card.getByTestId('stock-bar-min')).toHaveText('Mín. 8');
    await expect(card.getByTestId('stock-bar-max')).toHaveText('Máx. 25');

    await card.getByRole('button', { name: 'Sumar' }).click();
    await expect(input).toHaveValue('6');
    await expect(card.getByTestId('conteo-inusual')).toHaveCount(0);

    await input.fill('9');
    await expect(card.getByTestId('conteo-inusual')).toHaveCount(0);
    await expect(card.getByTestId('stock-bar')).toHaveAttribute('data-level', 'casi_minimo');

    const session = (await (await page.request.get('/api/stock/counts/sessions/open')).json()).session;
    if (session?.id) await page.request.post(`/api/stock/counts/sessions/${session.id}/cancel`);
    await page.request.patch(`/api/products/${productId}`, { data: { isActive: false } });
  });
});
