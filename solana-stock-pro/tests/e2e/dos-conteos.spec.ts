import { expect, test, type Page } from '@playwright/test';
import { resolveTestDatabaseUrl } from './test-db.mjs';

const adminEmail = (process.env.INITIAL_ADMIN_EMAIL || process.env.E2E_ADMIN_EMAIL || 'admin@solana.local').trim();
const adminPassword = process.env.E2E_ADMIN_PASSWORD || process.env.INITIAL_ADMIN_PASSWORD || 'AdminTemp01';

async function login(page: Page) {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible({ timeout: 20_000 });
  await page.locator('input[type="email"]').fill(adminEmail);
  await page.locator('input[type="password"]').fill(adminPassword);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/$/);
}

/** No open count and no turn sent today, so the run starts from two unsent turns. */
async function clearTurns() {
  const pg = await import('pg');
  const pool = new pg.default.Pool({ connectionString: resolveTestDatabaseUrl() });
  try {
    await pool.query(`UPDATE count_sessions SET status = 'cancelado' WHERE status = 'abierto' OR turno IS NOT NULL`);
  } finally {
    await pool.end();
  }
}

const OFF = { enabled: false, mediodiaDesde: '15:00', nocheDesde: '20:00', dias: [], obligatoriosMediodia: false };

test.describe('Dos conteos al día', () => {
  test.afterEach(async ({ page }) => {
    // Back to one count a day for every other spec.
    await page.request.put('/api/settings/conteos', { data: OFF });
    await clearTurns();
  });

  test('switch two counts on, send the midday count, then see Corregir and "Empezar conteo de noche"', async ({ page }) => {
    test.setTimeout(120_000);
    await clearTurns();
    await login(page);

    // Admin, Conteos: switch on for every day, midday all optional (the default).
    await page.goto('/admin/conteos-y-email');
    await expect(page.getByRole('heading', { name: 'Conteos', level: 2 })).toBeVisible({ timeout: 20_000 });
    await page.getByRole('switch', { name: 'Dos conteos al día' }).check();
    await page.getByRole('button', { name: 'Todos' }).click();
    await expect(page.getByRole('radio', { name: 'Solo en el conteo de noche (el de mediodía es opcional)' })).toBeChecked();
    await page.getByTestId('guardar-barra').getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Cambios guardados', { exact: true })).toBeVisible();

    const stamp = Date.now();
    const emp = await page.request.post('/api/employees', { data: { name: `Jordi turnos ${stamp}` } });
    expect(emp.ok()).toBeTruthy();

    // Conteo: two cards, nothing started by itself.
    await page.goto('/');
    const midday = page.getByTestId('turno-mediodia');
    const night = page.getByTestId('turno-noche');
    await expect(midday.getByRole('heading', { name: 'Conteo de mediodía' })).toBeVisible({ timeout: 20_000 });
    await expect(night.getByText('A partir de las 20:00.')).toBeVisible();
    expect((await (await page.request.get('/api/stock/counts/sessions/open')).json()).session).toBeNull();

    await midday.getByRole('button', { name: 'Empezar conteo de mediodía' }).click();
    await expect(page.getByRole('heading', { name: 'Conteo de mediodía', level: 1 })).toBeVisible({ timeout: 20_000 });
    // The night card waits for the midday count.
    await expect(night.getByText('Termina o envía antes el conteo de mediodía.')).toBeVisible();
    await expect(night.getByRole('button', { name: 'Empezar conteo de noche' })).toBeDisabled();
    // Every product is optional at midday.
    await expect(page.getByTestId('conteo-obligatorios')).toHaveCount(0);

    // Save one product, then Revisar y enviar.
    const card = page.locator('article[data-product-id]').first();
    await card.getByRole('textbox', { name: 'Ahora' }).fill('3');
    await card.getByRole('button', { name: 'Guardar' }).click();
    await expect(card.getByText('Guardado', { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.locator('[data-conteo-bar]').getByRole('button', { name: 'Revisar y enviar' }).click();
    await page.getByRole('radio', { name: `Jordi turnos ${stamp}` }).click();
    await page.getByRole('button', { name: 'Enviar conteo', exact: true }).click();

    // Back on Conteo: the midday card is sent with Corregir; the night one can start.
    await expect(midday.getByRole('heading', { name: 'Conteo de mediodía enviado' })).toBeVisible({ timeout: 20_000 });
    await expect(midday).toContainText(`Por Jordi turnos ${stamp}, hoy a las `);
    await expect(midday.getByRole('button', { name: 'Corregir' })).toBeEnabled();
    await expect(night.getByRole('button', { name: 'Empezar conteo de noche' })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Empezar conteo', exact: true })).toHaveCount(0);

    // A midday count sends no email: it has no email time.
    const sessions = await (await page.request.get('/api/stock/counts/sessions?status=cerrado')).json();
    const sent = sessions.sessions.find((s: { turno?: string }) => s.turno === 'mediodia');
    expect(sent.emailDueAt).toBeNull();
  });
});
