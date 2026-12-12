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

async function createUnit(page: Page, name: string, abrev: string, countStep: number) {
  const res = await page.request.post('/api/units', { data: { name, abrev, countStep } });
  expect(res.ok()).toBeTruthy();
  const unit = (await res.json()).unit;
  expect(unit.countStep).toBe(countStep);
  return unit.id as string;
}

async function createProduct(page: Page, name: string, unitBaseId: string) {
  const res = await page.request.post('/api/products', {
    data: { suppliers: await supplierLinks(page), name, unitBaseId, minStock: 0, countOrder: 0, isActive: true },
  });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).product.id as string;
}

test.describe('Paso de + y − en Conteo', () => {
  test('kg steps by 0,5 and saves a typed tenth; botella steps by 1; two decimals are refused', async ({ page }) => {
    test.setTimeout(120_000);
    await login(page);
    const stamp = Date.now();
    const kgUnit = await createUnit(page, `Kilos paso ${stamp}`, 'kg', 0.5);
    const botUnit = await createUnit(page, `Botellas paso ${stamp}`, 'botella', 1);
    const kgId = await createProduct(page, `Paso kg ${stamp}`, kgUnit);
    const botId = await createProduct(page, `Paso botella ${stamp}`, botUnit);

    const open = await (await page.request.get('/api/stock/counts/sessions/open')).json();
    if (open.session?.id) await page.request.post(`/api/stock/counts/sessions/${open.session.id}/cancel`);
    const started = await page.request.post('/api/stock/counts/sessions', { data: {} });
    expect(started.ok()).toBeTruthy();
    const sessionId = (await started.json()).session.id as string;

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día', level: 1 })).toBeVisible({ timeout: 20_000 });

    // kg: + twice from empty gives 1 (0,5 then 1); typing 0,3 saves 0.3.
    const kg = page.locator(`article[data-product-id="${kgId}"]`);
    const kgInput = kg.getByRole('textbox', { name: 'Ahora' });
    const kgPlus = kg.getByRole('button', { name: 'Sumar', exact: true });
    await kgPlus.click();
    await expect(kgInput).toHaveValue('0,5');
    await kgPlus.click();
    await expect(kgInput).toHaveValue('1');
    await kgInput.fill('0,3');
    const saved = page.waitForResponse(
      (r) => r.url().includes(`/sessions/${sessionId}/lines`) && r.request().method() === 'PUT' && r.ok(),
    );
    await kg.getByRole('button', { name: 'Guardar' }).click();
    await saved;
    const lines = (await (await page.request.get(`/api/stock/counts/sessions/${sessionId}`)).json()).lines as {
      productId: string;
      countedQty: number;
    }[];
    expect(Number(lines.find((l) => l.productId === kgId)?.countedQty)).toBe(0.3);

    // botella: + from empty gives 1.
    const bot = page.locator(`article[data-product-id="${botId}"]`);
    const botInput = bot.getByRole('textbox', { name: 'Ahora' });
    await bot.getByRole('button', { name: 'Sumar', exact: true }).click();
    await expect(botInput).toHaveValue('1');

    // A second decimal shows the inline message and saves nothing.
    let putSent = false;
    page.on('request', (r) => {
      if (r.method() === 'PUT' && r.url().includes(`/sessions/${sessionId}/lines`)) putSent = true;
    });
    await botInput.fill('1,25');
    await bot.getByRole('button', { name: 'Guardar' }).click();
    await expect(bot.getByText('Usa como mucho un decimal')).toBeVisible();
    await page.waitForTimeout(300);
    expect(putSent).toBe(false);
    const after = (await (await page.request.get(`/api/stock/counts/sessions/${sessionId}`)).json()).lines as {
      productId: string;
    }[];
    expect(after.some((l) => l.productId === botId)).toBe(false);
  });
});
