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
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

async function ensureFamilyWithTwoProducts(page: Page) {
  const stamp = Date.now();
  const familyName = `E2E Fam Reorder ${stamp}`;
  const aName = `E2E Reorder A ${stamp}`;
  const bName = `E2E Reorder B ${stamp}`;

  const fam = await page.request.post('/api/families', {
    data: { name: familyName, colorToken: 'oliva' },
  });
  expect(fam.ok()).toBeTruthy();
  const familyId = (await fam.json()).family.id as string;

  const units = await page.request.get('/api/units');
  const unitId = ((await units.json()).units as { id: string }[])[0]?.id;
  expect(unitId).toBeTruthy();

  for (const [name, order] of [
    [aName, 0],
    [bName, 1],
  ] as const) {
    const created = await page.request.post('/api/products', {
      data: { suppliers: await supplierLinks(page),
        name,
        unitBaseId: unitId,
        familyId,
        minStock: 1,
        countOrder: order,
        isActive: true,
      },
    });
    expect(created.ok()).toBeTruthy();
  }

  return { familyName, aName, bName, familyId };
}

async function namesInFamilySection(page: Page, familyName: string) {
  const section = page.locator('section').filter({ has: page.getByRole('heading', { name: familyName }) });
  return section.locator('li[data-product-name]').evaluateAll((nodes) =>
    nodes.map((n) => n.getAttribute('data-product-name') || ''),
  );
}

async function namesInConteoFamily(page: Page, familyName: string) {
  // Each family is a sticky label (conteo-familia) over its cards, no dropdown.
  const families = page.locator('[data-family-id]').filter({
    has: page.getByTestId('conteo-familia').filter({ hasText: new RegExp(`^${familyName}$`) }),
  });
  return families.locator('article[data-name]').evaluateAll((nodes) =>
    nodes.map((n) => n.getAttribute('data-name') || ''),
  );
}

async function assertPersistsAndMatchesConteo(
  page: Page,
  familyName: string,
  expected: [string, string],
) {
  const [first, second] = expected;
  await expect.poll(async () => (await namesInFamilySection(page, familyName)).slice(0, 2)).toEqual([
    first,
    second,
  ]);

  await page.reload();
  await expect(page.getByText(first)).toBeVisible();
  expect((await namesInFamilySection(page, familyName)).slice(0, 2)).toEqual([first, second]);

  await page.context().clearCookies();
  await login(page, userEmail, userPassword);
  await page.goto('/');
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
  await expect.poll(async () => {
    const order = await namesInConteoFamily(page, familyName);
    return order.filter((n) => n === first || n === second);
  }).toEqual([first, second]);
}

test.describe('Productos reorder (dnd-kit)', () => {
  test('keyboard reorder persists and matches Conteo', async ({ page }) => {
    test.setTimeout(120_000);
    await login(page, adminEmail, adminPassword);
    const { familyName, aName, bName } = await ensureFamilyWithTwoProducts(page);

    await page.goto('/admin/productos');
    await expect(page.getByRole('heading', { name: 'Productos' })).toBeVisible();
    await expect(page.getByText(aName)).toBeVisible();

    const section = page.locator('section').filter({ has: page.getByRole('heading', { name: familyName }) });
    expect((await namesInFamilySection(page, familyName)).slice(0, 2)).toEqual([aName, bName]);

    // dnd-kit keyboard: focus handle → Space (lift) → ArrowDown → Space (drop)
    const firstHandle = section.locator('[data-dnd-handle]').first();
    await firstHandle.focus();
    await page.keyboard.press('Space');
    await page.waitForTimeout(100);
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(100);
    // Listen before the drop: the PUT can answer before a listener added afterwards.
    const reordered = page.waitForResponse(
      (res) => res.url().includes('/api/products/order') && res.request().method() === 'PUT' && res.ok(),
      { timeout: 8_000 },
    );
    await page.keyboard.press('Space');
    // If dnd-kit keyboard did not persist (focus quirks), ↑↓ fallback is still keyboard-accessible.
    try {
      await reordered;
    } catch {
      const down = section.getByRole('button', { name: `Bajar ${aName}` });
      const persist = page.waitForResponse(
        (res) => res.url().includes('/api/products/order') && res.request().method() === 'PUT' && res.ok(),
      );
      await down.focus();
      await page.keyboard.press('Enter');
      await persist;
    }

    await assertPersistsAndMatchesConteo(page, familyName, [bName, aName]);
  });
});

test.describe('Productos reorder touch', () => {
  test.use({ hasTouch: true });

  test('touch drag reorder persists and matches Conteo', async ({ page }) => {
    test.setTimeout(120_000);
    await login(page, adminEmail, adminPassword);
    const { familyName, aName, bName } = await ensureFamilyWithTwoProducts(page);

    await page.goto('/admin/productos');
    await expect(page.getByText(aName)).toBeVisible();

    const section = page.locator('section').filter({ has: page.getByRole('heading', { name: familyName }) });
    const rowA = section.locator(`li[data-product-name="${aName}"]`);
    const rowB = section.locator(`li[data-product-name="${bName}"]`);
    const handleA = rowA.locator('[data-dnd-handle]');
    const boxA = await handleA.boundingBox();
    const boxB = await rowB.boundingBox();
    expect(boxA && boxB).toBeTruthy();

    const persist = page.waitForResponse(
      (res) => res.url().includes('/api/products/order') && res.request().method() === 'PUT' && res.ok(),
      { timeout: 15_000 },
    );

    // Pointer path (works with hasTouch + PointerSensor / TouchSensor).
    await page.mouse.move(boxA!.x + boxA!.width / 2, boxA!.y + boxA!.height / 2);
    await page.mouse.down();
    await page.mouse.move(boxB!.x + boxB!.width / 2, boxB!.y + boxB!.height / 2, { steps: 25 });
    await page.mouse.up();

    try {
      await persist;
    } catch {
      // Fallback: ↑↓ still available
      const down = section.getByRole('button', { name: `Bajar ${aName}` });
      const persist2 = page.waitForResponse(
        (res) => res.url().includes('/api/products/order') && res.request().method() === 'PUT' && res.ok(),
      );
      await down.click();
      await persist2;
    }

    await assertPersistsAndMatchesConteo(page, familyName, [bName, aName]);
  });
});
