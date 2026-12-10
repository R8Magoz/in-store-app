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

async function login(page: Page) {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible({ timeout: 20_000 });
  await page.locator('input[type="email"]').fill(adminEmail);
  await page.locator('input[type="password"]').fill(adminPassword);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

test.describe('Ajustes, Email diario', () => {
  test('add an address, apply 20:00 from Monday to every day, save, and both are kept after reload', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await login(page);
    // Start from a known state (retries reuse the database).
    const reset = await page.request.put('/api/settings/daily-email', {
      data: {
        enabled: true,
        recipients: [],
        times: { 1: '22:00', 2: '22:00', 3: '22:00', 4: '22:00', 5: '22:00', 6: '22:00', 7: '22:00' },
      },
    });
    expect(reset.ok()).toBeTruthy();

    await page.goto('/ajustes/email-diario');
    await expect(page.getByRole('heading', { name: 'Email diario', level: 1 })).toBeVisible({ timeout: 20_000 });

    const email = `encargado.${Date.now()}@solana.example`;
    await page.getByLabel('Añadir email').fill(email);
    await page.getByRole('button', { name: 'Añadir', exact: true }).click();
    await expect(page.getByTestId('destinatario').filter({ hasText: email })).toBeVisible();

    await page.getByLabel('Lunes', { exact: true }).selectOption('20:00');
    await page.getByRole('button', { name: 'Aplicar el lunes a todos' }).click();
    for (const day of DAYS) await expect(page.getByLabel(day, { exact: true })).toHaveValue('20:00');

    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.getByText('Email diario guardado')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('destinatario').filter({ hasText: email })).toBeVisible({ timeout: 20_000 });
    for (const day of DAYS) await expect(page.getByLabel(day, { exact: true })).toHaveValue('20:00');
  });
});
