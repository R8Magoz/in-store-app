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

test.describe('Admin, Conteos y email', () => {
  test('old addresses redirect; add a recipient and send times, copy a day, save, all kept after reload', async ({ page }) => {
    test.setTimeout(90_000);
    await login(page);
    // Start from a known state (retries reuse the database).
    const every = Object.fromEntries(['1', '2', '3', '4', '5', '6', '7'].map((k) => [k, ['22:00']]));
    const reset = await page.request.put('/api/settings/daily-email', { data: { enabled: true, recipients: [], slots: every } });
    expect(reset.ok()).toBeTruthy();

    for (const old of ['/admin/conteos', '/admin/notificaciones', '/admin/email-diario']) {
      await page.goto(old);
      await expect(page).toHaveURL(/\/admin\/conteos-y-email$/);
    }
    await expect(page.getByRole('heading', { name: 'Conteos y email', level: 1 })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('heading', { name: 'Conteos', level: 2 })).toBeVisible();

    const email = `encargado.${Date.now()}@solana.example`;
    await page.getByLabel('Añadir email').fill(email);
    await page.getByRole('button', { name: 'Añadir', exact: true }).click();
    await expect(page.getByTestId('destinatario').filter({ hasText: email })).toBeVisible();

    // Lunes: add 06:00 and 16:00 next to 22:00; a repeat is refused.
    const lunes = page.getByTestId('horas-1');
    for (const t of ['06:00', '16:00', '16:00']) {
      await page.locator('#hora-nueva-1').selectOption(t);
      await page.getByRole('button', { name: 'Añadir hora al lunes' }).click();
    }
    await expect(lunes.getByRole('alert')).toHaveText('Las 16:00 ya están en la lista');
    await expect(lunes.getByTestId('hora-envio')).toHaveText(['06:00', '16:00', '22:00']);
    // Martes: remove its only time, then copy Monday to Martes.
    await page.getByRole('button', { name: 'Quitar 22:00 del martes' }).click();
    await expect(page.getByTestId('horas-2')).toContainText('Sin email');
    await page.getByRole('button', { name: 'Copiar las horas del lunes a otros días' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Martes').check();
    await dialog.getByRole('button', { name: 'Copiar', exact: true }).click();
    await expect(page.getByTestId('horas-2').getByTestId('hora-envio')).toHaveText(['06:00', '16:00', '22:00']);

    // Leaving with unsaved changes asks first; "Seguir editando" stays on the page.
    await page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Productos' }).click();
    const leave = page.getByRole('dialog', { name: 'Tienes cambios sin guardar' });
    await expect(leave).toBeVisible();
    await leave.getByRole('button', { name: 'Seguir editando' }).click();
    await expect(page).toHaveURL(/\/admin\/conteos-y-email$/);

    // One Guardar for the page saves both sections.
    await expect(page.getByRole('button', { name: 'Guardar', exact: true })).toHaveCount(1);
    // Guardar sits right under the form, above Últimos envíos.
    const guardarBox = (await page.getByTestId('guardar-barra').boundingBox())!;
    const enviosBox = (await page.getByRole('heading', { name: 'Últimos envíos' }).boundingBox())!;
    expect(guardarBox.y + guardarBox.height).toBeLessThanOrEqual(enviosBox.y);
    await page.getByTestId('guardar-barra').getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.getByText('Cambios guardados')).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('destinatario').filter({ hasText: email })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('horas-1').getByTestId('hora-envio')).toHaveText(['06:00', '16:00', '22:00']);
    await expect(page.getByTestId('horas-2').getByTestId('hora-envio')).toHaveText(['06:00', '16:00', '22:00']);
    await expect(page.getByTestId('horas-3').getByTestId('hora-envio')).toHaveText(['22:00']);
  });
});
