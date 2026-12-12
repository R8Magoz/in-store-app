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

test.describe('Estados de stock', () => {
  test('minimum 10 and maximum 20: 8 is En rotura (red), 11 Casi en el mínimo, 25 Por encima del máximo', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await login(page);
    const stamp = Date.now();
    const unitRes = await page.request.post('/api/units', { data: { name: `Kilos estados ${stamp}`, abrev: 'kg' } });
    const unitBaseId = (await unitRes.json()).unit.id as string;
    const name = `Estados ${stamp}`;
    const created = await page.request.post('/api/products', {
      data: { suppliers: await supplierLinks(page), name, unitBaseId, minStock: 10, maxStock: 20, countOrder: 0, isActive: true },
    });
    expect(created.ok()).toBeTruthy();
    const productId = (await created.json()).product.id as string;

    // The maximum is shown in Admin, Productos.
    await page.goto('/admin/productos');
    const row = page.locator(`li[data-product-name="${name}"]`);
    await expect(row.getByTestId('producto-detalles')).toContainText('Mínimo 10 kg');
    await expect(row.getByTestId('producto-detalles')).toContainText('Máximo 20 kg');

    const open = await (await page.request.get('/api/stock/counts/sessions/open')).json();
    if (open.session?.id) await page.request.post(`/api/stock/counts/sessions/${open.session.id}/cancel`);
    expect((await page.request.post('/api/stock/counts/sessions', { data: {} })).ok()).toBeTruthy();

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día', level: 1 })).toBeVisible({ timeout: 20_000 });
    const card = page.locator(`article[data-product-id="${productId}"]`);
    await card.scrollIntoViewIfNeeded();
    const input = card.getByRole('textbox', { name: 'Ahora' });
    const bar = card.getByTestId('stock-bar');
    const flag = card.getByTestId('conteo-inusual');
    // The status is the bar's colour; no text under the bar (no Valor inusual on the card).
    await expect(card.getByTestId('conteo-estado')).toHaveCount(0);

    await input.fill('8');
    await expect(bar).toHaveAttribute('data-level', 'en_rotura');
    await expect(flag).toHaveCount(0);

    await input.fill('11');
    await expect(bar).toHaveAttribute('data-level', 'casi_minimo');
    await expect(flag).toHaveCount(0);

    await input.fill('25');
    await expect(bar).toHaveAttribute('data-level', 'encima_maximo');
    await expect(flag).toHaveCount(0);
    await expect(card.getByTestId('stock-bar-max')).toHaveText('Máx. 20');

    await input.fill('15');
    await expect(bar).toHaveAttribute('data-level', 'ok');
    await expect(flag).toHaveCount(0);
    await input.fill('');
  });
});
