/**
 * Design-review screenshot suite. Excluded from `npm run test:e2e`.
 * Run: `npm run screenshots`
 */
import { expect, test, type Page, type Locator } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveTestDatabaseUrl } from './test-db.mjs';
import { seedScreenshotData } from './screenshots-seed.mjs';

/** Test-only cron secret; playwright.config.ts gives the E2E API the same value. */
const E2E_CRON_SECRET = 'e2e-cron-secret-not-a-real-secret-32chars';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
const reviewDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Amsterdam',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
const outDir = path.join(root, 'screenshots', `review-${reviewDate}`);
const indexPath = path.join(outDir, 'INDEX.md');

const VIEWPORTS = [
  { id: 'phone', width: 375, height: 812 },
  { id: 'tablet-p', width: 768, height: 1024 },
  { id: 'tablet-l', width: 1024, height: 768 },
  { id: 'laptop', width: 1280, height: 800 },
] as const;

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

const indexLines: string[] = [
  `# Design review screenshots — ${reviewDate}`,
  '',
  'Viewports: phone 375×812, tablet-p 768×1024, tablet-l 1024×768, laptop 1280×800.',
  'Full-page unless noted. Isolated `solana_stock_test` DB; menu-v4 product names; no visible E2E… labels.',
  '',
  '| File | State |',
  '| --- | --- |',
];
const gaps: string[] = [];

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 });
}

async function logoutViaUi(page: Page) {
  // After P0, Tienda hub hides logout until elevation — clear the session cookie explicitly.
  await page.request.post('/api/auth/logout').catch(() => null);
  await page.context().clearCookies();
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible({ timeout: 15_000 });
}

/**
 * Optional filter: SCREENSHOT_ONLY="02-,03-" captures only screens whose name starts
 * with one of the listed prefixes. The flow still runs end to end (later screens
 * depend on earlier state); only the capture is skipped.
 */
const onlyPrefixes = (process.env.SCREENSHOT_ONLY || '')
  .split(',')
  .map((p) => p.trim())
  .filter(Boolean);
if (onlyPrefixes.length) {
  indexLines.splice(4, 0, `Filtered to screens starting with: ${onlyPrefixes.join(', ')}.`);
}

/** Optional viewport filter: SCREENSHOT_VIEWPORTS="phone,laptop". */
const onlyViewports = (process.env.SCREENSHOT_VIEWPORTS || '')
  .split(',')
  .map((v) => v.trim())
  .filter(Boolean);
const CAPTURE_VIEWPORTS = onlyViewports.length
  ? VIEWPORTS.filter((vp) => onlyViewports.includes(vp.id))
  : VIEWPORTS;
if (onlyViewports.length) {
  indexLines.splice(4, 0, `Viewports filtered to: ${onlyViewports.join(', ')}.`);
}

async function shot(
  page: Page,
  screen: string,
  state: string,
  opts: { fullPage?: boolean; clip?: Locator; note?: string; ready?: (width: number) => Promise<void> } = {},
) {
  if (onlyPrefixes.length && !onlyPrefixes.some((p) => screen.startsWith(p))) {
    // Leave the page in the same state as a captured shot (laptop viewport), so a filtered
    // run follows the same flow as a full one.
    const laptop = VIEWPORTS[VIEWPORTS.length - 1];
    await page.setViewportSize({ width: laptop.width, height: laptop.height });
    return;
  }
  for (const vp of CAPTURE_VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(120);
    if (opts.ready) await opts.ready(vp.width);
    const file = `${screen}--${state}--${vp.id}.png`;
    const dest = path.join(outDir, file);
    if (opts.clip) {
      // Centre the element, and unstick the header while capturing, so the header never covers
      // part of the element (also when it is taller than the screen).
      await opts.clip.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const unstick = await page.addStyleTag({ content: 'header { position: static !important; }' });
      await opts.clip.screenshot({ path: dest });
      await unstick.evaluate((el) => el.remove());
    } else {
      await page.screenshot({ path: dest, fullPage: opts.fullPage !== false });
    }
    indexLines.push(`| \`${file}\` | ${opts.note || `${screen} / ${state}`} |`);
  }
  // Always leave the laptop viewport, also when the viewport list is filtered.
  const laptop = VIEWPORTS[VIEWPORTS.length - 1];
  await page.setViewportSize({ width: laptop.width, height: laptop.height });
}

async function ensureOpenSession(page: Page) {
  const openRes = await page.request.get('/api/stock/counts/sessions/open');
  const openBody = await openRes.json();
  if (openBody.session?.id) return openBody.session.id as string;
  const started = await page.request.post('/api/stock/counts/sessions', { data: {} });
  if (started.ok()) {
    return ((await started.json()).session?.id as string) || null;
  }
  // ConteoPage may auto-start on / after login — treat 409 as success and re-read.
  if (started.status() === 409) {
    const again = await (await page.request.get('/api/stock/counts/sessions/open')).json();
    expect(again.session?.id).toBeTruthy();
    return again.session.id as string;
  }
  const body = await started.text();
  throw new Error(`No se pudo abrir sesión de conteo (${started.status()}): ${body}`);
}

async function fillAllDueViaApi(page: Page, overrides: Record<string, number> = {}) {
  await ensureOpenSession(page);
  const open = await (await page.request.get('/api/stock/counts/sessions/open')).json();
  const sessionId = open.session.id as string;
  const stock = await (await page.request.get('/api/stock')).json();
  const weekday = new Date().toLocaleString('en-US', { timeZone: 'Europe/Madrid', weekday: 'short' });
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const dow = map[weekday] ?? 0;
  for (const p of stock.products as {
    id: string;
    name: string;
    quantity: number;
    compulsoryDays?: number[];
  }[]) {
    const due = (p.compulsoryDays ?? [1, 2, 3, 4, 5, 6, 7]).includes(dow === 0 ? 7 : dow);
    if (!due) continue;
    const qty = overrides[p.name] ?? Math.max(0, Number(p.quantity) || 0);
    const res = await page.request.put(`/api/stock/counts/sessions/${sessionId}/lines`, {
      data: { productId: p.id, countedQty: qty, reviewed: true },
    });
    expect(res.ok()).toBeTruthy();
  }
  return sessionId;
}

test.describe.configure({ mode: 'serial' });

test('design review screenshot set', async ({ page }) => {
  test.setTimeout(1_500_000);
  fs.mkdirSync(outDir, { recursive: true });

  const seedNotes = await seedScreenshotData(resolveTestDatabaseUrl());
  const seedInfo = [...seedNotes.notes];

  // ── 01 Login ────────────────────────────────────────────────────────────
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await shot(page, '01-login', 'empty', { note: 'Login empty form' });
  await page.getByRole('button', { name: 'Entrar' }).click();
  // HTML5 required may block; force invalid submit via wrong creds instead
  await page.locator('input[type="email"]').fill('nobody@solana.local');
  await page.locator('input[type="password"]').fill('wrong-password');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 10_000 });
  await shot(page, '01-login', 'validation-error', { note: 'Login validation / auth error' });

  // ── 02 Conteo ───────────────────────────────────────────────────────────
  await login(page, userEmail, userPassword);
  await ensureOpenSession(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible({ timeout: 20_000 });
  const startBtn = page.getByRole('button', { name: 'Empezar conteo' });
  if (await startBtn.isVisible().catch(() => false)) await startBtn.click();
  await expect(page.locator('article[data-name]').first()).toBeVisible({ timeout: 20_000 });

  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.getByRole('button', { name: 'Siguiente pendiente' })).toHaveCount(0);
  await shot(page, '02-conteo', 'top-empty', {
    note: 'Conteo top: no title, the pending notice "El conteo de hoy está pendiente. X de Y guardados.", OBLIGATORIOS between lines, family labels at 18px, bottom bar',
  });

  await page.evaluate(() => window.scrollBy(0, 520));
  await shot(page, '02-conteo', 'mid-scroll-sticky', {
    note: 'Conteo mid-scroll: the family label sticks under the app header while its cards scroll',
    fullPage: false,
  });

  // Conteo v3: the Opcionales divider and the optional products under it (no dropdowns).
  const opcionales = page.getByTestId('conteo-opcionales');
  if (await opcionales.count()) {
    await opcionales.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -80));
    await shot(page, '02-conteo', 'opcionales', {
      note: 'Opcionales divider with its line, then the optional products on white cards',
      fullPage: false,
    });
  } else {
    gaps.push('02-conteo opcionales: no optional products');
  }

  // Long names on a phone: Antes stays top right, the name wraps in its own column.
  for (const [name, slug] of [
    ['Pan de masa madre', 'nombre-largo-pan'],
    ['Tomàquet de penjar', 'nombre-largo-tomaquet'],
  ] as const) {
    const card = page.locator(`article[data-name="${name}"]`).first();
    if (await card.count()) {
      await card.scrollIntoViewIfNeeded();
      await shot(page, '02-conteo', slug, {
        note: `Card with a long name (${name}): Antes top right, the name wraps under itself, supplier below`,
        clip: card,
        fullPage: false,
      });
    } else {
      gaps.push(`02-conteo ${slug}: no product named ${name}`);
    }
  }

  // Card v2 with Antes, the bar (Mín. and Máx. ticks) and the status (Harina has a prior closed count)
  const harina = page.locator('article[data-name="Harina de fuerza"]');
  if (await harina.count()) {
    await harina.scrollIntoViewIfNeeded();
    await shot(page, '02-conteo', 'pending-ultimo-bar', {
      note: 'Card v3, nothing typed: the field starts at Antes, the bar follows it, Valor inusual only when it applies',
      fullPage: false,
    });
    // Typing moves the bar: card v2 with a value in Ahora, phone, tablet and laptop.
    await harina.locator('input[inputmode="decimal"]').fill('12,5');
    await expect(harina.getByTestId('stock-bar')).toBeVisible();
    await shot(page, '02-conteo', 'tarjeta-v2', {
      clip: harina,
      note: 'Card v3 with a typed value: Antes beside the name, 96px field, 52 by 48 tinted − and +, bar with Mín. and Máx., no status text',
    });
    if (!onlyPrefixes.length || onlyPrefixes.some((pre) => '02-conteo'.startsWith(pre))) {
      // The task asks for the tablet as well for Conteo only.
      await page.setViewportSize({ width: 768, height: 1024 });
      await harina.scrollIntoViewIfNeeded();
      await page.waitForTimeout(150);
      const file = '02-conteo--tarjeta-v2--tablet-p.png';
      await harina.screenshot({ path: path.join(outDir, file) });
      indexLines.push(`| \`${file}\` | Card v2 at 768px (tablet portrait) |`);
      const fileTop = '02-conteo--top--tablet-p.png';
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: path.join(outDir, fileTop), fullPage: false });
      indexLines.push(`| \`${fileTop}\` | Conteo at 768px (tablet portrait), first screen |`);
      await page.setViewportSize({ width: 1280, height: 800 });
    }
    await harina.locator('input[inputmode="decimal"]').fill('');
  } else {
    gaps.push('02-conteo pending-ultimo-bar: Harina de fuerza card not found');
  }

  // Product without prior count: Antes "Sin dato" (Aceite para freír excluded from seed history)
  const aceiteFreir = page.locator('article[data-name="Aceite para freír"]');
  if (await aceiteFreir.count()) {
    await aceiteFreir.scrollIntoViewIfNeeded();
    await expect(aceiteFreir.getByTestId('conteo-antes')).toHaveText('Sin dato', { timeout: 5_000 });
    await shot(page, '02-conteo', 'pending-sin-registro', {
      note: 'Card with Antes "Sin dato" and no Mínimo (Aceite para freír)',
      fullPage: false,
    });
  } else {
    gaps.push('02-conteo pending-sin-registro: Aceite para freír card not found');
  }

  // Invalid input error
  const targetCard = page.locator('article[data-name="Azúcar"]').first();
  await targetCard.scrollIntoViewIfNeeded();
  await targetCard.locator('input[inputmode="decimal"]').fill('-3');
  await targetCard.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(targetCard.getByText('Introduce un número positivo')).toBeVisible({ timeout: 5_000 });
  await shot(page, '02-conteo', 'invalid-input', {
    note: 'Field invalid input error on Guardar',
    fullPage: false,
  });
  await targetCard.locator('input[inputmode="decimal"]').fill('4');
  const savedPut = page
    .waitForResponse((r) => r.url().includes('/lines') && r.request().method() === 'PUT', { timeout: 10_000 })
    .catch(() => null);
  await targetCard.getByRole('button', { name: 'Guardar', exact: true }).click();
  const putRes = await savedPut;
  // Saved: the card collapses to one line.
  let savedShown = false;
  try {
    await expect(targetCard.getByText('Guardado', { exact: true })).toBeVisible({ timeout: 10_000 });
    savedShown = true;
  } catch {
    const text = ((await targetCard.textContent().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 200);
    gaps.push(
      `02-conteo saved-card: Azúcar did not show Guardado (PUT ${putRes ? putRes.status() : 'not sent'}; card: ${text || 'not found'})`,
    );
  }
  if (savedShown) {
    await expect(targetCard.getByRole('button', { name: 'Cambiar', exact: true })).toBeVisible();
    await targetCard.scrollIntoViewIfNeeded();
    await shot(page, '02-conteo', 'saved-card', {
      note: 'Saved line: photo, name, supplier, Guardado 4 kg and Cambiar',
      clip: targetCard,
      fullPage: false,
    });
    await page.evaluate(() => window.scrollBy(0, -120));
    await shot(page, '02-conteo', 'saved-line-in-list', {
      note: 'A saved line among the open cards',
      fullPage: false,
    });
  }

  // Offline banner with 2 pending
  await page.context().setOffline(true);
  const offlineTargets = ['Sal', 'Garbanzo seco'];
  for (const name of offlineTargets) {
    const card = page.locator(`article[data-name="${name}"]`);
    if (!(await card.count())) continue;
    await card.scrollIntoViewIfNeeded();
    await card.locator('input[inputmode="decimal"]').fill('5');
    await card.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(card.getByText('Pendiente de enviar')).toBeVisible({ timeout: 5_000 });
  }
  await expect(page.getByRole('status')).toContainText(/Sin conexión: 2/);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, '02-conteo', 'offline-banner-2-pending', {
    note: 'Offline line inside the bottom bar (2 pending saves)',
    fullPage: false,
  });
  const pendingCard = page.locator('article').filter({ hasText: 'Pendiente de enviar' }).first();
  await expect(pendingCard).toBeVisible({ timeout: 5_000 });
  await pendingCard.scrollIntoViewIfNeeded();
  await shot(page, '02-conteo', 'offline-pendiente-card', {
    note: 'Offline collapsed card with Pendiente de enviar',
    fullPage: false,
  });
  await page.context().setOffline(false);
  await page.waitForTimeout(800);

  // Unsaved-changes dialog: type without save, navigate away
  const dirty = page.locator('article[data-name="Pan de masa madre"]');
  if (await dirty.count()) {
    await dirty.scrollIntoViewIfNeeded();
    await dirty.locator('input[inputmode="decimal"]').fill('9');
    await page.getByRole('link', { name: 'Historial' }).click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 8_000 });
    await shot(page, '02-conteo', 'unsaved-changes-dialog', {
      note: 'Leave dialog: Tienes 1 producto sin guardar, the list, Guardar y salir, Seguir contando, Salir sin guardar',
      fullPage: false,
    });
    await page.getByRole('dialog').getByRole('button', { name: 'Seguir contando' }).click();
  } else {
    gaps.push('02-conteo unsaved-changes-dialog: Pan de masa madre missing');
  }

  // All saved → button enabled
  await fillAllDueViaApi(page, {
    Croissant: 2,
    'Harina de fuerza': 4,
    'Stracciatella': 2,
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Revisar y enviar' })).toBeEnabled({ timeout: 15_000 });
  await expect(page.getByText('Obligatorios completos')).toBeVisible();
  await shot(page, '02-conteo', 'all-saved', {
    note: 'All compulsory saved: Obligatorios completos in green, Revisar y enviar',
  });
  await shot(page, '02-conteo', 'all-saved-barra', {
    note: 'Bottom bar at Obligatorios completos (viewport)',
    fullPage: false,
  });

  // ── 03 Revisar y enviar ─────────────────────────────────────────────────
  // Prepare open session with an unusual Harina value vs last count (~8).
  const openNow = await (await page.request.get('/api/stock/counts/sessions/open')).json();
  if (openNow.session?.id) {
    await page.request.post(`/api/stock/counts/sessions/${openNow.session.id}/cancel`);
  }
  await ensureOpenSession(page);
  await fillAllDueViaApi(page, { 'Harina de fuerza': 1, 'Aceite de oliva virgen extra': 1, Croissant: 0 });

  await page.goto('/conteo/revisar');
  await expect(page.getByRole('heading', { name: 'Revisar y enviar' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('radio')).toHaveCount(3, { timeout: 10_000 });
  await shot(page, '03-revisar-enviar', 'name-empty-disabled', {
    note: 'Revisar: Revisa estos productos, El resto, then the names; Enviar conteo disabled until a name is chosen',
  });
  await page.getByRole('radio', { name: 'Ana García' }).click();
  await expect(page.getByRole('radio', { name: 'Ana García' })).toHaveAttribute('aria-checked', 'true');
  await shot(page, '03-revisar-enviar', 'name-chosen', {
    note: 'Revisar: Ana García selected (check + teja border)',
  });
  if (await page.getByText(/Valor inusual|En rotura|Revisa estos productos/i).first().isVisible().catch(() => false)) {
    await page.getByTestId('revisar-estos').scrollIntoViewIfNeeded();
    await shot(page, '03-revisar-enviar', 'unusual-value', {
      note: 'Revisa estos productos: one reason line per row in its colour, ChevronRight to correct',
      fullPage: false,
    });
    const antesRow = page.getByTestId('revisar-fila').filter({ hasText: 'Valor inusual' }).first();
    if (await antesRow.isVisible().catch(() => false)) {
      await shot(page, '16-cabecera-textos', 'revisar-antes', {
        clip: antesRow,
        note: 'Revisar row: "Valor inusual, antes ..." as plain text',
      });
    } else {
      gaps.push('16-cabecera-textos revisar-antes: no "Valor inusual" row');
    }
  } else {
    gaps.push('03-revisar-enviar unusual-value: flagged section not shown');
    await shot(page, '03-revisar-enviar', 'unusual-value', { note: 'Revisar page (flagged warning not triggered)' });
  }

  // ── 04 Enviado ──────────────────────────────────────────────────────────
  await page.getByRole('button', { name: 'Enviar conteo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Conteo enviado' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Empezar conteo' })).toHaveCount(0);
  await shot(page, '04-conteo-enviado', 'confirmation', {
    note: 'Conteo after sending: Conteo enviado, Por Ana García, hoy a las HH:MM, Corregir conteo; no Empezar conteo',
  });

  // ── 04b Conteo sin enviar de otro día (notice) ─────────────────────────
  // Plant an open session from yesterday with 3 confirmed products.
  {
    const pg = await import('pg');
    const pool = new pg.default.Pool({ connectionString: resolveTestDatabaseUrl() });
    const { rows } = await pool.query(
      `INSERT INTO count_sessions (status, started_at)
       VALUES ('abierto', now() - interval '1 day') RETURNING id`,
    );
    await pool.query(
      `INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed, reviewed_at)
       SELECT $1, p.id, 2, TRUE, now() FROM products p
       WHERE p.name IN ('Harina de fuerza', 'Sal', 'Azúcar')`,
      [rows[0].id],
    );
    await pool.end();
  }
  await page.evaluate(() => sessionStorage.removeItem('solana.conteo.oldSessionAccepted'));
  await page.goto('/');
  await expect(page.getByTestId('conteo-sin-enviar')).toBeVisible({ timeout: 20_000 });
  await shot(page, '02-conteo', 'aviso-sesion-anterior', {
    note: 'Open count from a previous day: full-page notice (Empezar el conteo de hoy / Enviar el del …)',
  });
  // "Enviar el del …" opens Revisar; back on Conteo the old session keeps its own title.
  await page.getByRole('button', { name: /^Enviar el del / }).click();
  await expect(page.getByRole('heading', { name: 'Revisar y enviar' })).toBeVisible({ timeout: 15_000 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /^Conteo del (?!día)/ })).toBeVisible({ timeout: 20_000 });
  await shot(page, '02-conteo', 'sesion-anterior', {
    note: 'Inside an old session: the notice "El conteo del <día> está pendiente. X de Y guardados."',
    fullPage: false,
  });
  // Back to the notice, then "Empezar el conteo de hoy".
  await page.evaluate(() => sessionStorage.removeItem('solana.conteo.oldSessionAccepted'));
  await page.reload();
  await expect(page.getByTestId('conteo-sin-enviar')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Empezar el conteo de hoy' }).click();
  await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible({ timeout: 20_000 });
  await shot(page, '04-conteo-sin-enviar', 'empezado-hoy', {
    note: 'After Empezar el conteo de hoy: new count for today',
    fullPage: false,
  });
  // Restore the earlier state (today's count already sent) for the rest of the flow.
  {
    const pg = await import('pg');
    const pool = new pg.default.Pool({ connectionString: resolveTestDatabaseUrl() });
    await pool.query(`UPDATE count_sessions SET status = 'cancelado' WHERE status = 'abierto'`);
    await pool.end();
  }

  // ── 04c Sent, reopened and left open overnight: confirmation Dialog ─────
  let reopenedId = '';
  {
    const pg = await import('pg');
    const pool = new pg.default.Pool({ connectionString: resolveTestDatabaseUrl() });
    const { rows } = await pool.query(
      `INSERT INTO count_sessions (status, started_at, submitted_at, revision, email_due_at,
                                   email_sent_at, email_sent_revision, counted_by_name)
       VALUES ('abierto', now() - interval '1 day', now() - interval '23 hours', 1,
               now() - interval '23 hours', now() - interval '22 hours', 1, 'Ana García')
       RETURNING id`,
    );
    reopenedId = rows[0].id;
    await pool.query(
      `INSERT INTO count_lines (session_id, product_id, counted_qty, submitted_qty, reviewed, reviewed_at)
       SELECT $1, p.id,
              CASE p.name WHEN 'Harina de fuerza' THEN 4 WHEN 'Sal' THEN 3 ELSE 2 END,
              2, TRUE, now()
       FROM products p WHERE p.name IN ('Harina de fuerza', 'Sal', 'Azúcar')`,
      [reopenedId],
    );
    await pool.end();
  }
  await page.evaluate(() => sessionStorage.removeItem('solana.conteo.oldSessionAccepted'));
  await page.goto('/');
  await expect(page.getByTestId('conteo-sin-enviar')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Empezar el conteo de hoy' }).click();
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 8_000 });
  await expect(page.getByText(/Se descartarán 2 correcciones sin enviar/)).toBeVisible();
  await shot(page, '02-conteo', 'dialog-descartar-correcciones', {
    note: 'Reopened count from a previous day: confirm discarding unsent corrections',
    fullPage: false,
  });
  await page.getByRole('button', { name: 'Descartar y empezar el de hoy' }).click();
  await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible({ timeout: 20_000 });
  {
    const pg = await import('pg');
    const pool = new pg.default.Pool({ connectionString: resolveTestDatabaseUrl() });
    await pool.query(`UPDATE count_sessions SET status = 'cancelado' WHERE status = 'abierto'`);
    await pool.end();
  }

  // ── 05 Historial ────────────────────────────────────────────────────────
  await page.goto('/historial');
  await expect(page.getByRole('heading', { name: 'Historial' })).toBeVisible();
  await shot(page, '05-historial', 'list', {
    note: 'Historial: grid table on laptop (Día, Hora, Contado por, Productos, En rotura), one card per count on phone',
  });
  const historialItem = (filter: { hasText?: string } = {}) =>
    page.locator('[data-session-id]').filter(filter).first();
  const backToList = async () => {
    await page.getByRole('link', { name: 'Volver a la lista' }).click();
    await expect(page.getByRole('heading', { name: 'Historial' })).toBeVisible({ timeout: 10_000 });
  };
  const abandonedItem = historialItem({ hasText: 'Abandonado' });
  if (await abandonedItem.count()) {
    await abandonedItem.click();
    await expect(page.getByText('No se envió', { exact: false })).toBeVisible({ timeout: 10_000 });
    await shot(page, '05-historial', 'detail-abandonado', { note: 'Historial overview of an abandoned count: only the saved products' });
    await backToList();
  } else {
    gaps.push('05-historial detail-abandonado: no Abandonado session in list');
  }
  const correctedItem = historialItem({ hasText: 'Corregido' });
  const detailItem = (await correctedItem.count()) ? correctedItem : historialItem();
  if (await detailItem.count()) {
    await detailItem.click();
    await expect(page.getByTestId('resumen-tabla')).toBeVisible({ timeout: 10_000 });
    await shot(page, '05-historial', 'detail', {
      note: 'Historial overview (shop view): Producto, Valor, Estado as a tinted cell, compulsory first; no Corregir or Excel',
    });
    await backToList();
  } else {
    gaps.push('05-historial detail: no sessions in list');
  }

  // Admin view of a reopened count sent again: Corregir, Descargar Excel and Correcciones no enviadas.
  if (reopenedId) {
    await logoutViaUi(page);
    await login(page, adminEmail, adminPassword);
    await page.goto(`/historial/${reopenedId}`);
    await expect(page.getByRole('button', { name: 'Aplicar corrección' }).first()).toBeVisible({
      timeout: 10_000,
    });
    await shot(page, '05-historial', 'detail-admin', {
      note: 'Historial overview (admin): Corregir, Descargar Excel, Correcciones no enviadas with Aplicar corrección',
    });
  }

  // Empty historial: cancel all cerrado
  {
    const pg = await import('pg');
    const pool = new pg.default.Pool({ connectionString: resolveTestDatabaseUrl() });
    await pool.query(
      `UPDATE count_sessions SET status = 'cancelado' WHERE status IN ('cerrado', 'abandonado')`,
    );
    await pool.end();
  }
  await page.goto('/historial');
  await expect(page.getByText(/Todavía no hay conteos|no hay conteos/i)).toBeVisible({ timeout: 10_000 });
  await shot(page, '05-historial', 'empty', { note: 'Historial empty state' });
  await seedScreenshotData(resolveTestDatabaseUrl());

  // ── 06 Modo encargado ───────────────────────────────────────────────────
  await logoutViaUi(page);
  await login(page, userEmail, userPassword);
  // The Tienda account presses the Admin tab: the Modo encargado form.
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Admin' }).click();
  await expect(page.getByRole('heading', { name: 'Modo encargado' })).toBeVisible({ timeout: 15_000 });
  await shot(page, '06-modo-encargado', 'formulario', {
    fullPage: false,
    note: 'Admin tab for the Tienda account: the Modo encargado form, with the Conteo | Historial | Admin tabs',
  });
  await page.locator('#encargado-email').fill(adminEmail);
  await page.locator('#encargado-clave').fill('definitely-wrong-password');
  await page.getByRole('button', { name: 'Entrar como encargado' }).click();
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 10_000 });
  await shot(page, '06-modo-encargado', 'wrong-password', {
    note: 'Modo encargado wrong-password error',
  });

  // Elevate for admin ajustes screens
  await page.locator('#encargado-clave').fill(adminPassword);
  await page.getByRole('button', { name: 'Entrar como encargado' }).click();
  await expect(page).toHaveURL(/\/admin\/control/, { timeout: 15_000 });
  await page.goto('/admin/productos');
  await expect(page.getByRole('heading', { name: 'Productos', level: 1 })).toBeVisible({ timeout: 15_000 });

  // ── 07 Productos ────────────────────────────────────────────────────────
  await shot(page, '07-ajustes-productos', 'list-activos', {
    note: 'Productos: from 1024px the edit panel is always open, on the first product; phones show the list',
    ready: async (w) => {
      if (w >= 1024) await expect(page.getByRole('heading', { name: 'Editar producto' })).toBeVisible({ timeout: 10_000 });
    },
  });
  await page.getByRole('button', { name: 'Inactivos', exact: true }).click();
  await shot(page, '07-ajustes-productos', 'list-inactivos', { note: 'Productos Inactivos' });
  await page.getByRole('button', { name: 'Activos', exact: true }).click();

  await page.locator('#productos-buscar').fill('zzzz-no-existe');
  await page.waitForTimeout(300);
  await shot(page, '07-ajustes-productos', 'search-empty', { note: 'Productos search with no results' });
  await page.locator('#productos-buscar').fill('');

  const firstProduct = page.locator('[data-product-name]').first();
  if (await firstProduct.count()) {
    await firstProduct.locator('button').nth(1).click();
    await expect(page.locator('#producto-nombre')).toBeVisible({ timeout: 8_000 });
    await shot(page, '07-ajustes-productos', 'editing-form', {
      note: 'Product edit full-screen / sticky panel (no list bleed-through on phone)',
    });
  }

  // New product with photo preview (mock Cloudinary upload)
  await page.route('**/api/products/photo', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ imgUrl: '/logo.png', publicId: 'screenshot-mock' }),
    });
  });
  await page.getByRole('button', { name: 'Nuevo producto' }).click();
  await page.locator('#producto-nombre').fill('Aceitunas arbequinas');
  const fileInput = page.locator('input[type="file"]');
  await fileInput.setInputFiles(path.join(root, 'frontend/public/logo.png'));
  await expect(page.getByText('Foto subida')).toBeVisible({ timeout: 8_000 });
  await expect(page.getByRole('main').locator('img[src="/logo.png"]')).toBeVisible();
  await shot(page, '07-ajustes-productos', 'new-with-photo', { note: 'New product form with photo preview' });
  await page.unroute('**/api/products/photo');

  // Unit-change warning: open product with movements (AUTH_TEST_MODE hint)
  await page.goto('/admin/productos');
  await expect(page.locator('[data-product-name]').first()).toBeVisible({ timeout: 15_000 });
  const harinaRow = page.locator('[data-product-name="Harina de fuerza"]');
  await expect(harinaRow).toBeVisible({ timeout: 10_000 });
  await harinaRow.locator('button').nth(1).click();
  await expect(page.locator('#producto-unidad')).toBeVisible({ timeout: 8_000 });
  await page.locator('#producto-unidad').scrollIntoViewIfNeeded();
  // Change unit while unlocked in testMode to surface the stronger warning, else show movements hint.
  const unitSelect = page.locator('#producto-unidad');
  const opts = await unitSelect.locator('option').allTextContents();
  const current = await unitSelect.inputValue();
  const other = await unitSelect.locator('option').nth(1).getAttribute('value');
  if (other && other !== current) {
    await unitSelect.selectOption(other);
  } else if (opts.length > 2) {
    await unitSelect.selectOption({ index: 2 });
  }
  await expect(
    page.getByRole('alert').filter({ hasText: /unidad|movimientos/i }).first(),
  ).toBeVisible({ timeout: 5_000 });
  await shot(page, '07-ajustes-productos', 'unit-change-warning', {
    note: 'Unit-change warning on product with movements',
  });

  // Compulsory days: chips in the form ("Obligatorio los días")
  await page.goto('/admin/productos');
  await expect(page.locator('[data-product-name="Harina de fuerza"]')).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-product-name="Harina de fuerza"]').locator('button').nth(1).click();
  await expect(page.getByText('Obligatorio los días')).toBeVisible({ timeout: 8_000 });
  await page.getByText('Obligatorio los días').scrollIntoViewIfNeeded();
  await shot(page, '07-ajustes-productos', 'dias-obligatorios-form', {
    note: 'Obligatorio los días: chips L M X J V S D, Todos / Ninguno, helper text',
    fullPage: false,
  });

  // Bulk "Días obligatorios…" on three always-optional products, then undo.
  await page.goto('/admin/productos');
  // Phone list: plain rows by default; "Seleccionar" shows checkboxes, "Ordenar" the reorder controls.
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.locator('[data-product-name]').first()).toBeVisible({ timeout: 15_000 });
  await shot(page, '07-ajustes-productos', 'lista-movil', {
    note: 'Phone list default: name, then unit, minimum and compulsory days (two lines)',
    fullPage: false,
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('button', { name: 'Ordenar', exact: true }).click();
  await expect(page.locator('[data-dnd-handle]').first()).toBeVisible();
  await shot(page, '07-ajustes-productos', 'modo-ordenar', {
    note: 'Phone list in Ordenar: drag handle and arrows visible',
    fullPage: false,
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('button', { name: 'Ordenar', exact: true }).click();
  await page.getByRole('button', { name: 'Seleccionar', exact: true }).click();
  const optionalRows = page.locator('[data-product-name]').filter({ hasText: 'Siempre opcional' });
  await expect(optionalRows.first()).toBeVisible({ timeout: 15_000 });
  for (let i = 0; i < 3; i++) {
    await optionalRows.nth(i).getByRole('checkbox').check();
  }
  await expect(page.getByText('3 seleccionados')).toBeVisible();
  await shot(page, '07-ajustes-productos', 'seleccion-varios', {
    note: 'Several products selected: Días obligatorios… / Quitar selección',
    fullPage: false,
  });
  await page.getByRole('button', { name: 'Días obligatorios…' }).click();
  const bulkDialog = page.getByRole('dialog');
  await expect(bulkDialog).toBeVisible({ timeout: 8_000 });
  await bulkDialog.getByRole('button', { name: 'Ninguno', exact: true }).click();
  await bulkDialog.getByRole('button', { name: 'lunes', exact: true }).click();
  await bulkDialog.getByRole('button', { name: 'jueves', exact: true }).click();
  await expect(bulkDialog.getByText('Obligatorio lunes y jueves')).toBeVisible();
  await shot(page, '07-ajustes-productos', 'dias-obligatorios-masivo', {
    note: 'Bulk Días obligatorios dialog (lunes y jueves for 3 products)',
    fullPage: false,
  });
  await bulkDialog.getByRole('button', { name: 'Aplicar' }).click();
  await expect(page.getByRole('button', { name: 'Deshacer' })).toBeVisible({ timeout: 10_000 });
  await shot(page, '07-ajustes-productos', 'dias-obligatorios-deshacer', {
    note: 'Toast with Deshacer (10 s); rows now say Obligatorio lunes y jueves',
    fullPage: false,
  });
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(page.getByText('Cambio deshecho')).toBeVisible({ timeout: 10_000 });

  // Drag in progress
  await page.goto('/admin/productos');
  await expect(page.locator('[data-dnd-handle]').first()).toBeVisible({ timeout: 15_000 });
  const handle = page.locator('[data-dnd-handle]').first();
  const box = await handle.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 90, { steps: 12 });
    await shot(page, '07-ajustes-productos', 'drag-in-progress', {
      note: 'Drag reorder in progress',
      fullPage: false,
    });
    await page.mouse.up();
  } else {
    gaps.push('07-ajustes-productos drag-in-progress: handle had no bounding box');
  }

  // ── 08 Unidades y familias ──────────────────────────────────────────────
  await page.goto('/admin/unidades');
  await expect(page.getByRole('heading', { name: 'Unidades y familias', exact: true })).toBeVisible({
    timeout: 10_000,
  });
  await shot(page, '08-ajustes-unidades', 'list', { note: 'Admin, Unidades y familias: "Paso de + y −" (1 or 0,5) per unit' });

  // ── 09 Empleados ────────────────────────────────────────────────────────
  await page.goto('/admin/empleados');
  await expect(page.getByRole('heading', { name: 'Empleados', exact: true })).toBeVisible();
  await shot(page, '09-ajustes-empleados', 'list', { note: 'Empleados list (3+ names)' });
  await page.locator('#empleado-nombre').fill('Pau Serra');
  await shot(page, '09-ajustes-empleados', 'add', { note: 'Empleados add form (name filled, before Añadir)' });
  await page.getByRole('button', { name: 'Desactivar' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 8_000 });
  await shot(page, '09-ajustes-empleados', 'deactivate-dialog', {
    note: 'Empleados Desactivar confirmation Dialog',
    fullPage: false,
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Desactivar' }).click();
  await expect(page.getByRole('button', { name: /Desactivados/ })).toBeVisible({ timeout: 8_000 });
  await page.getByRole('button', { name: /Desactivados/ }).click();
  await expect(page.getByRole('button', { name: 'Reactivar' }).first()).toBeVisible({ timeout: 5_000 });
  await shot(page, '09-ajustes-empleados', 'reactivated', {
    note: 'Empleados Desactivados section with Reactivar',
  });

  // ── 10 Proveedores ──────────────────────────────────────────────────────
  await page.goto('/admin/proveedores');
  await expect(page.getByRole('heading', { name: 'Proveedores', exact: true })).toBeVisible({
    timeout: 10_000,
  });
  await shot(page, '10-ajustes-proveedores', 'list', {
    note: 'Proveedores: from 1024px the edit panel is always open, on the first supplier; phones show the list',
    ready: async (w) => {
      if (w >= 1024) await expect(page.locator('#prov-nombre')).toBeVisible({ timeout: 10_000 });
    },
  });
  const supplierRow = page.getByTestId('supplier-row').first();
  await expect(supplierRow).toBeVisible({ timeout: 10_000 });
  await supplierRow.click();
  await expect(page.getByRole('button', { name: 'Absorber duplicado…' })).toBeVisible({
    timeout: 8_000,
  });
  await shot(page, '10-ajustes-proveedores', 'detail-edit', {
    note: 'Proveedor detail/edit with contact fields',
  });
  await page.getByRole('button', { name: 'Absorber duplicado…' }).click();
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 8_000 });
  const absorbSelect = page.getByRole('dialog').locator('#absorb-from');
  const absorbOptions = absorbSelect.locator('option');
  if ((await absorbOptions.count()) > 1) {
    const second = await absorbOptions.nth(1).getAttribute('value');
    if (second) await absorbSelect.selectOption(second);
  }
  await shot(page, '10-ajustes-proveedores', 'absorber-dialog', {
    note: 'Absorber duplicado confirmation Dialog',
    fullPage: false,
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  // Ordering settings for the Panel (not saved: the run only shows the fields).
  {
    const pedidos = page.locator('section[aria-labelledby="prov-pedidos-title"]');
    await expect(pedidos).toBeVisible({ timeout: 8_000 });
    await pedidos.getByRole('button', { name: 'lunes' }).click();
    await pedidos.getByRole('button', { name: 'jueves' }).click();
    await page.locator('#prov-como').selectOption('portal');
    await page.locator('#prov-minimo-eur').fill('62,50');
    await page.locator('#prov-minimo').fill('60 kg');
    await shot(page, '10-ajustes-proveedores', 'pedidos-campos', {
      clip: pedidos,
      note: 'Proveedor: Días de reparto, Antelación, Hora límite, Cómo se pide, Pedido mínimo (€), Otras condiciones (all optional)',
    });
    // The contact field follows Cómo se pide: label and input type per method, hidden with none.
    for (const [method, slug] of [
      ['portal', 'metodo-portal'],
      ['email', 'metodo-email'],
      ['whatsapp', 'metodo-whatsapp'],
      ['telefono', 'metodo-telefono'],
      ['', 'metodo-ninguno'],
    ] as const) {
      await page.locator('#prov-como').selectOption(method);
      await shot(page, '10-ajustes-proveedores', slug, {
        clip: pedidos,
        note: `Cómo se pide "${method || 'Sin indicar'}": ${method ? 'the contact field with its own label and input type' : 'no contact field'}`,
      });
    }
  }

  // ── 11 Usuarios (needs real admin session — Editar is hidden for elevated tablet) ─
  await logoutViaUi(page);
  await login(page, adminEmail, adminPassword);
  await page.goto('/admin/usuarios');
  await expect(page.getByRole('heading', { name: 'Usuarios', exact: true })).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByRole('button', { name: 'Editar' }).first()).toBeVisible({ timeout: 15_000 });
  await shot(page, '11-ajustes-usuarios', 'list', { note: 'Usuarios list (admin session)' });
  await page.getByRole('button', { name: 'Editar' }).first().click();
  await expect(page.getByRole('heading', { name: 'Editar usuario' })).toBeVisible({ timeout: 8_000 });
  await shot(page, '11-ajustes-usuarios', 'edit-dialog', { note: 'Usuarios edit dialog/form' });
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('button', { name: 'Nuevo usuario' }).click();
  const newUserDialog = page.getByRole('dialog');
  await expect(newUserDialog.getByRole('heading', { name: 'Nuevo usuario' })).toBeVisible({ timeout: 8_000 });
  await shot(page, '11-ajustes-usuarios', 'new-dialog-tienda', {
    note: 'Nuevo usuario, rol tablet tienda (test mode: blank = 0000, forced change)',
  });
  await newUserDialog.locator('select').selectOption('admin');
  await shot(page, '11-ajustes-usuarios', 'new-dialog-admin', {
    note: 'Nuevo usuario, rol administrador (min 10, required in test mode)',
  });
  await newUserDialog.getByRole('button', { name: 'Cancelar' }).click();

  // ── 19 Conteos y email (admin session): sample recipients, one built email (delivery off) ─
  {
    const allDays = (value: string[]) =>
      Object.fromEntries(['1', '2', '3', '4', '5', '6', '7'].map((k) => [k, value]));
    // A send time at the current quarter hour (Madrid), so the cron builds the email now.
    const madridNow = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .format(new Date())
      .split(':')
      .map(Number);
    const quarter = `${String(madridNow[0]).padStart(2, '0')}:${String(Math.floor(madridNow[1] / 15) * 15).padStart(2, '0')}`;
    await page.request.put('/api/settings/daily-email', {
      data: { enabled: true, recipients: ['sergio@solana.example', 'marc@solana.example'], slots: allDays([quarter]) },
    });
    // Plant a sent count from an hour ago (Ana): some products below the minimum, some near it.
    {
      const pg = await import('pg');
      const pool = new pg.default.Pool({ connectionString: resolveTestDatabaseUrl() });
      const { rows } = await pool.query(
        `INSERT INTO count_sessions (status, started_at, closed_at, submitted_at, email_due_at, counted_by_name, revision)
         VALUES ('cerrado', now() - interval '90 minutes', now() - interval '60 minutes',
                 now() - interval '60 minutes', now() - interval '45 minutes', 'Ana', 1)
         RETURNING id`,
      );
      await pool.query(
        `INSERT INTO count_lines (session_id, product_id, counted_qty, submitted_qty, reviewed, reviewed_at)
         SELECT $1, p.id, q.qty, q.qty, TRUE, now()
         FROM (
           SELECT p.id,
                  CASE WHEN row_number() OVER (ORDER BY p.name) <= 6 THEN floor(p.min_stock / 2)
                       WHEN row_number() OVER (ORDER BY p.name) <= 10 THEN p.min_stock * 1.1
                       ELSE p.min_stock * 2 + 1 END AS qty
           FROM products p WHERE p.is_active = TRUE AND p.min_stock > 0
         ) q JOIN products p ON p.id = q.id`,
        [rows[0].id],
      );
      await pool.end();
    }
    // Build the email through the cron endpoint at that send time.
    const built = await page.request.post('/api/internal/process-emails', {
      headers: { 'X-Cron-Secret': process.env.CRON_SHARED_SECRET || E2E_CRON_SECRET },
      data: { now: new Date().toISOString() },
    });
    const builtBody = await built.json().catch(() => null);
    if (!built.ok() || !builtBody?.counts?.processed) {
      gaps.push(`19-conteos-y-email: process-emails ${built.status()} ${JSON.stringify(builtBody)}`);
    }
    await page.request.put('/api/settings/daily-email', {
      data: {
        enabled: true,
        recipients: ['sergio@solana.example', 'marc@solana.example'],
        slots: { ...allDays(['22:00']), 1: ['06:00', '16:00', '22:00'], 7: [] },
      },
    });

    await page.goto('/admin/conteos-y-email');
    await expect(page.getByRole('heading', { name: 'Conteos y email', level: 1 })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('destinatario').first()).toBeVisible({ timeout: 15_000 });
    await shot(page, '19-conteos-y-email', 'pagina', {
      note: 'Conteos y email: Conteos on top; Email below with the switch, Destinatarios, Horas de envío (lunes with three times, domingo Sin email) and Últimos envíos',
    });

    const firstVer = page.getByTestId('ultimos-envios').getByRole('button', { name: /^Ver el email/ }).first();
    if (await firstVer.isVisible().catch(() => false)) {
      await firstVer.click();
      await expect(page.getByTestId('email-snapshot')).toBeVisible({ timeout: 10_000 });
      await shot(page, '19-conteos-y-email', 'ver-copia', {
        fullPage: false,
        note: 'Ver: the stored copy of the email, exactly as built',
      });
      await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click();

      // The email itself at full size, from the stored snapshot.
      const list = await (await page.request.get('/api/settings/daily-email/envios')).json();
      const snap = await (await page.request.get(`/api/settings/daily-email/envios/${list.envios[0].id}`)).json();
      const emailPage = await page.context().newPage();
      await emailPage.setContent(snap.envio.snapshot.html, { waitUntil: 'load' });
      await shot(emailPage, '19-conteos-y-email', 'email', {
        note: `Email diario as built (sample data from the screenshot run). Subject: ${snap.envio.snapshot.subject}`,
      });
      await emailPage.close();
    } else {
      gaps.push('19-conteos-y-email ver-copia: no email in Últimos envíos');
    }
  }

  // ── 20 Control de stock, 21 Tendencias ──────────────────────────────────
  // Plant five weeks of daily counts for a dozen products with suppliers, a restock every six
  // days (the last one 3 days ago, for Recepción), delivery days and two "Hecho" records (one
  // received, one that never came), so every section of both pages has sample data.
  {
    const pg = await import('pg');
    const pool = new pg.default.Pool({ connectionString: resolveTestDatabaseUrl() });
    const { rows: prods } = await pool.query(
      `SELECT p.id, p.min_stock::float8 AS min, ps.supplier_id
       FROM products p JOIN product_suppliers ps ON ps.product_id = p.id AND ps.is_preferred
       WHERE p.is_active AND p.min_stock > 0 ORDER BY p.name LIMIT 12`,
    );
    const supplierIds = [...new Set(prods.map((p) => p.supplier_id))];
    await pool.query(
      `UPDATE suppliers SET delivery_days = '{1,4}', lead_days = 1, cutoff_time = '12:00', order_method = 'portal', min_order = '60 kg'
       WHERE id = $1`,
      [supplierIds[0]],
    );
    if (supplierIds[1]) {
      await pool.query(
        `UPDATE suppliers SET delivery_days = '{1}', lead_days = 2, cutoff_time = '18:00', order_method = 'email',
                order_contact = 'pedidos@proveedor.example', min_order = '8 cajas'
         WHERE id = $1`,
        [supplierIds[1]],
      );
    }
    await pool.query(`UPDATE products SET compulsory_days = '{1,2,3,4,5,6,7}' WHERE id = ANY($1::uuid[])`, [prods.map((p) => p.id)]);
    // Delivery days for every other supplier but the last two by name, so the Calendario de pedidos
    // has rows and the line for suppliers without Días de reparto.
    await pool.query(
      `UPDATE suppliers SET delivery_days = '{2,5}', lead_days = 1, cutoff_time = '10:00'
       WHERE is_active AND NOT (id = ANY($1::uuid[]))
         AND id NOT IN (SELECT id FROM suppliers WHERE is_active ORDER BY name DESC LIMIT 2)`,
      [supplierIds],
    );
    let lastSessionId: string | null = null;
    // A daily product with a clear Saturday peak (18 a day, 10 on other days), so Uso por día de
    // la semana shows a highlighted day.
    const { rows: udUnit } = await pool.query(`SELECT id FROM units ORDER BY (abrev = 'ud') DESC, name LIMIT 1`);
    const { rows: peakProd } = await pool.query(
      `INSERT INTO products (name, unit_base_id, min_stock, compulsory_days) VALUES ('Pan de payés', $1, 5, '{1,2,3,4,5,6,7}') RETURNING id`,
      [udUnit[0].id],
    );
    let peakQty = 420;
    for (let d = 35; d >= 1; d -= 1) {
      const { rows: s } = await pool.query(
        `INSERT INTO count_sessions (status, started_at, closed_at, submitted_at, first_submitted_at, counted_by_name, revision)
         VALUES ('cerrado', now() - make_interval(days => $1) - interval '40 minutes', now() - make_interval(days => $1),
                 now() - make_interval(days => $1), now() - make_interval(days => $1), $2, 1)
         RETURNING id`,
        [d, ['Ana', 'Jordi', 'Laia'][d % 3]],
      );
      lastSessionId = s[0].id;
      if (d < 35) {
        const dow = new Date(Date.now() - d * 86_400_000).getDay(); // 6 = sábado
        peakQty -= dow === 6 ? 18 : 10;
      }
      await pool.query(`INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed) VALUES ($1, $2, $3, TRUE)`, [
        s[0].id,
        peakProd[0].id,
        peakQty,
      ]);
      for (const [i, p] of prods.entries()) {
        const use = Math.max(1, Math.round(p.min / 4)) * (i % 3 === 0 && d <= 7 ? 1.3 : 1);
        // Days since the last restock: every 6 days, the last one 3 days ago.
        const cycle = (((3 - d) % 6) + 6) % 6;
        const qty = Math.max(0, Math.round((p.min * 2.6 - cycle * use) * 10) / 10);
        await pool.query(
          `INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed) VALUES ($1, $2, $3, TRUE)
           ON CONFLICT (session_id, product_id) DO NOTHING`,
          [s[0].id, p.id, qty],
        );
      }
    }
    // A supplier with a long name and long Otras condiciones, with one product in rotura, to check
    // how Pedidos por proveedor wraps at 375px and 1280px.
    {
      const { rows: unit } = await pool.query(`SELECT id FROM units ORDER BY (abrev = 'kg') DESC, name LIMIT 1`);
      const { rows: longSup } = await pool.query(
        `INSERT INTO suppliers (name, delivery_days, lead_days, cutoff_time, order_method, min_order_eur, min_order)
         VALUES ('Distribuciones Hortofrutícolas del Penedès i el Garraf', '{2,5}', 2, '11:00', 'email', 150,
                 '3 bandejas de 2 kg por referencia; los festivos, consultar antes por teléfono')
         RETURNING id`,
      );
      const { rows: longProd } = await pool.query(
        `INSERT INTO products (name, unit_base_id, min_stock, compulsory_days) VALUES ('Tomate de colgar del Penedès', $1, 10, '{}') RETURNING id`,
        [unit[0].id],
      );
      await pool.query(
        `INSERT INTO product_suppliers (product_id, supplier_id, conversion_to_base, is_preferred) VALUES ($1, $2, 1, TRUE)`,
        [longProd[0].id, longSup[0].id],
      );
      await pool.query(`INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed) VALUES ($1, $2, 2, TRUE)`, [
        lastSessionId,
        longProd[0].id,
      ]);
    }
    const { rows: admins } = await pool.query(`SELECT id, full_name FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1`);
    if (supplierIds[1]) {
      // No ha llegado: Hecho with a delivery 4 days ago, and nothing rose by the next count.
      await pool.query(
        `INSERT INTO supplier_orders_done (supplier_id, done_by, done_by_name, done_at, delivery_date)
         VALUES ($1, $2, 'Sergio', now() - interval '6 days', (now() - interval '4 days')::date)`,
        [supplierIds[1], admins[0]?.id ?? null],
      );
    }
    if (!supplierIds[1]) {
      // No ha llegado on another supplier when all planted products share one.
      const { rows: other } = await pool.query(
        `SELECT id FROM suppliers WHERE is_active AND NOT (id = ANY($1::uuid[])) ORDER BY name LIMIT 1`,
        [supplierIds],
      );
      if (other[0]) {
        await pool.query(
          `INSERT INTO supplier_orders_done (supplier_id, done_by, done_by_name, done_at, delivery_date)
           VALUES ($1, $2, 'Sergio', now() - interval '6 days', (now() - interval '4 days')::date)`,
          [other[0].id, admins[0]?.id ?? null],
        );
      }
    }
    // Recibido: Hecho with a delivery 3 days ago, the day the stock rose.
    await pool.query(
      `INSERT INTO supplier_orders_done (supplier_id, done_by, done_by_name, done_at, delivery_date)
       VALUES ($1, $2, 'Marc', now() - interval '4 days', (now() - interval '3 days')::date)`,
      [supplierIds[0], admins[0]?.id ?? null],
    );
    // Recepción, Llegó and Subida sin entrega prevista: two late counts (23:00 Madrid, after the
    // other counts of those days), 3 and 2 days ago; a supplier delivering on the second day with a
    // Hecho for it, and one with no Días de reparto, each with a product that rose.
    {
      const lateCount = async (daysAgo: number) =>
        (
          await pool.query(
            `INSERT INTO count_sessions (status, started_at, closed_at, submitted_at, first_submitted_at, counted_by_name, revision)
             SELECT 'cerrado', t, t, t, t, 'Laia', 1
             FROM (SELECT ((date_trunc('day', now() AT TIME ZONE 'Europe/Madrid') - make_interval(days => $1) + interval '23 hours')
                           AT TIME ZONE 'Europe/Madrid') AS t) x
             RETURNING id`,
            [daysAgo],
          )
        ).rows[0].id as string;
      const before = await lateCount(3);
      const delivery = await lateCount(2);
      const { rows: unit } = await pool.query(`SELECT id FROM units ORDER BY (abrev = 'kg') DESC, name LIMIT 1`);
      const plant = async (supplier: string, deliversThatDay: boolean, product: string, from: number, to: number) => {
        const { rows: sup } = await pool.query(
          `INSERT INTO suppliers (name, delivery_days)
           VALUES ($1, CASE WHEN $2 THEN ARRAY[EXTRACT(ISODOW FROM (now() AT TIME ZONE 'Europe/Madrid')::date - 2)::smallint] ELSE '{}'::smallint[] END)
           RETURNING id`,
          [supplier, deliversThatDay],
        );
        const { rows: prod } = await pool.query(
          `INSERT INTO products (name, unit_base_id, min_stock, compulsory_days) VALUES ($1, $2, 0, '{}') RETURNING id`,
          [product, unit[0].id],
        );
        await pool.query(`INSERT INTO product_suppliers (product_id, supplier_id, conversion_to_base, is_preferred) VALUES ($1, $2, 1, TRUE)`, [
          prod[0].id,
          sup[0].id,
        ]);
        await pool.query(`INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed) VALUES ($1, $3, $4, TRUE), ($2, $3, $5, TRUE)`, [
          before,
          delivery,
          prod[0].id,
          from,
          to,
        ]);
        return sup[0].id as string;
      };
      const frutas = await plant('Frutas del Garraf', true, 'Naranja de zumo', 4, 16);
      await pool.query(
        `INSERT INTO supplier_orders_done (supplier_id, done_by, done_by_name, done_at, delivery_date)
         VALUES ($1, $2, 'Marc', now() - interval '3 days', (now() AT TIME ZONE 'Europe/Madrid')::date - 2)`,
        [frutas, admins[0]?.id ?? null],
      );
      await plant('Quesería del Montseny', false, 'Queso tierno', 1, 5);
    }
    await pool.query(`UPDATE count_sessions SET status = 'cancelado' WHERE status = 'abierto'`);
    // An open count started 2 h 10 min ago, for the "Conteo sin enviar" warning.
    const { rows: open } = await pool.query(
      `INSERT INTO count_sessions (status, started_at, started_by) VALUES ('abierto', now() - interval '130 minutes', $1) RETURNING id`,
      [admins[0]?.id ?? null],
    );
    await pool.query(
      `INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed)
       SELECT $1, id, 2, TRUE FROM products WHERE is_active ORDER BY name LIMIT 5`,
      [open[0].id],
    );
    await pool.end();
    seedInfo.push(`Control de stock and Tendencias: 35 daily counts for ${prods.length} products, delivery days for every supplier but two, one Hecho received and one with nothing risen, an open count from 2 h 10 min ago, and a long-named supplier with long Otras condiciones`);

    await page.goto('/admin/control');
    await expect(page.getByRole('heading', { name: 'Control de stock', level: 1 })).toBeVisible({ timeout: 15_000 });
    const aviso = page.getByTestId('aviso-conteo');
    await expect(aviso).toBeVisible({ timeout: 15_000 });
    await expect(aviso).not.toContainText('Lleva');
    await expect(aviso.getByRole('button')).toHaveCount(0);
    await shot(page, '20-control-de-stock', 'arriba', {
      fullPage: false,
      note: 'Control de stock top: "Conteo sin enviar. Último conteo: …", three tinted figure cards in one row, Estado de los productos right under them',
    });

    const pool2 = new pg.default.Pool({ connectionString: resolveTestDatabaseUrl() });
    await pool2.query(`UPDATE count_sessions SET status = 'cancelado' WHERE status = 'abierto'`);
    await pool2.end();
    await page.reload();
    await expect(page.getByTestId('panel-figures')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('aviso-conteo')).toHaveCount(0);
    await shot(page, '20-control-de-stock', 'completo', {
      note: 'Control de stock: tinted figures, Estado (tinted rows), Pedidos por proveedor, Calendario de pedidos, Registro de conteos',
    });
    const longBlock = page.locator('[data-testid="pedido-proveedor"][data-supplier^="Distribuciones Hortofrutícolas"]');
    if (await longBlock.isVisible().catch(() => false)) {
      await longBlock.scrollIntoViewIfNeeded();
      await shot(page, '20-control-de-stock', 'pedidos-nombre-largo', {
        clip: longBlock,
        note: 'Pedidos por proveedor: a long supplier name and long Otras condiciones wrap under, never push the name',
      });
    } else {
      gaps.push('20-control-de-stock pedidos-nombre-largo: the long-named supplier has nothing to order');
    }
    const calendarioCtl = page.getByTestId('calendario');
    await calendarioCtl.scrollIntoViewIfNeeded();
    await shot(page, '20-control-de-stock', 'calendario', {
      clip: calendarioCtl,
      note: 'Calendario de pedidos, now in Control de stock, unchanged',
    });

    await page.getByTestId('figure-en_rotura').click();
    await shot(page, '20-control-de-stock', 'filtro-en-rotura', {
      fullPage: false,
      note: 'Control de stock: the En rotura card pressed filters Estado de los productos',
    });
    await page.getByTestId('figure-en_rotura').click();

    const firstPending = page.getByTestId('pedido-proveedor').first();
    if (await firstPending.isVisible().catch(() => false)) {
      await firstPending.scrollIntoViewIfNeeded();
      await shot(page, '20-control-de-stock', 'pedidos-por-proveedor', {
        clip: firstPending,
        note: 'Pedidos por proveedor with an open order: name and Último Hecho, the weekday rule and the conditions, Hecho; on a phone one row per product (Sugerido on grey), the grid table with a tinted Stock cell from 640px',
      });
      await firstPending.getByRole('button', { name: 'Hecho' }).click();
      await expect(page.getByTestId('pedido-hecho').first()).toBeVisible({ timeout: 10_000 });
      await shot(page, '20-control-de-stock', 'pedidos-tras-hecho', {
        clip: page.locator('section[aria-labelledby="pedidos-title"]'),
        note: 'Pedidos por proveedor after Hecho: one line, the name, "Marcado hecho por … a las …" and Deshacer',
      });
    } else {
      gaps.push('20-control-de-stock pedidos-tras-hecho: no pending supplier');
    }

    await page.goto('/admin/tendencias');
    await expect(page.getByRole('heading', { name: 'Tendencias', level: 1 })).toBeVisible({ timeout: 15_000 });
    const recepcion = page.getByTestId('recepcion');
    await expect(recepcion).toBeVisible();
    await shot(page, '21-tendencias', 'completo', {
      note: 'Tendencias: Uso, Recepción, Productos más veces en rotura, Uso por día de la semana',
    });
    await shot(page, '21-tendencias', 'arriba', { fullPage: false, note: 'Tendencias top: the title and the Uso table' });
    await recepcion.scrollIntoViewIfNeeded();
    await shot(page, '21-tendencias', 'recepcion', {
      clip: recepcion,
      note: 'Recepción: one row per expected delivery (Día, Proveedor, Estado, Qué subió): Llegó (green), Llegó sin pedido marcado (blue), No ha llegado (red, Nada ha subido), Subida sin entrega prevista (ink)',
    });
    for (const kind of ['llego', 'sin_pedido', 'no_ha_llegado', 'sin_entrega']) {
      if (!(await recepcion.locator(`[data-kind="${kind}"]`).count())) gaps.push(`21-tendencias recepcion: no ${kind} row`);
    }
    const rotura = page.getByTestId('rotura-chart');
    await shot(page, '21-tendencias', 'rotura', {
      clip: rotura,
      note: 'Productos más veces en rotura, últimas 4 semanas: bars on the rotura tint, "N de M días" next to each',
    });
    if (!(await rotura.getByTestId('rotura-row').count())) gaps.push('21-tendencias rotura: no product in rotura');
    const usoSemana = page.getByTestId('uso-semana');
    await shot(page, '21-tendencias', 'uso-semana', {
      clip: usoSemana,
      note: 'Uso por día de la semana: ranked by how much the busiest day stands out; tinted only at 15 % above the weekly average, never on ties',
    });
  }

  // ── 22 Dos conteos ──────────────────────────────────────────────────────
  // Admin, Conteos switched on for every day, then the midday count sent: Conteo shows the
  // sent midday card with Corregir and the night card with "Empezar conteo de noche".
  {
    const pg = await import('pg');
    const pool = new pg.default.Pool({ connectionString: resolveTestDatabaseUrl() });
    await pool.query(`UPDATE count_sessions SET status = 'cancelado' WHERE status = 'abierto' OR turno IS NOT NULL`);
    const on = { enabled: true, mediodiaDesde: '15:00', nocheDesde: '20:00', dias: [1, 2, 3, 4, 5, 6, 7], obligatoriosMediodia: false };
    expect((await page.request.put('/api/settings/conteos', { data: on })).ok()).toBeTruthy();
    await page.goto('/admin/conteos-y-email');
    await expect(page.getByRole('heading', { name: 'Conteos', level: 2 })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('switch', { name: 'Dos conteos al día' })).toBeChecked();
    await shot(page, '22-dos-conteos', 'admin-conteos', {
      note: 'Admin, Conteos: the switch, the two times, the days with two counts, Productos obligatorios, Guardar',
    });

    const started = await page.request.post('/api/stock/counts/sessions', { data: { turno: 'mediodia' } });
    expect(started.ok()).toBeTruthy();
    const sessionId = (await started.json()).session.id as string;
    const { rows: someProducts } = await pool.query(`SELECT id FROM products WHERE is_active ORDER BY name LIMIT 3`);
    for (const p of someProducts) {
      await page.request.put(`/api/stock/counts/sessions/${sessionId}/lines`, {
        data: { productId: p.id, countedQty: 4, reviewed: true },
      });
    }
    const { rows: emp } = await pool.query(`SELECT id FROM employees WHERE is_active ORDER BY name LIMIT 1`);
    expect((await page.request.post(`/api/stock/counts/sessions/${sessionId}/submit`, { data: { employeeId: emp[0].id } })).ok()).toBeTruthy();

    await page.goto('/');
    await expect(page.getByTestId('turno-mediodia').getByRole('heading', { name: 'Conteo de mediodía enviado' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('turno-noche').getByRole('button', { name: 'Empezar conteo de noche' })).toBeVisible();
    await shot(page, '22-dos-conteos', 'conteo-un-turno-enviado', {
      fullPage: false,
      note: 'Conteo with the midday count sent (Por …, hoy a las HH:MM, Corregir) and the night card (A partir de las 20:00, Empezar conteo de noche)',
    });

    // Back to one count a day for the rest of the run.
    await page.request.put('/api/settings/conteos', { data: { ...on, enabled: false, dias: [] } });
    await pool.query(`UPDATE count_sessions SET status = 'cancelado' WHERE turno IS NOT NULL`);
    await pool.end();
  }

  // ── 13 Exportar ─────────────────────────────────────────────────────────
  await page.goto('/admin/exportar');
  await expect(page.getByRole('heading', { name: 'Exportar a Excel', exact: true })).toBeVisible();
  await expect(page.getByTestId('export-archivo')).toHaveAttribute('data-mode', 'day', { timeout: 15_000 });
  await shot(page, '13-ajustes-exportar', 'default', { note: 'Exportar: Un mes (the last complete month) with "El archivo tendrá"' });
  // Sample files for review, from the counts planted for the Panel: the last 31 days (one
  // column per day) and the last 60 days (one column per ISO week). Saved next to the PNGs.
  for (const [days, name] of [
    [30, 'muestra-31-dias'],
    [59, 'muestra-60-dias'],
  ] as const) {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
    const from = new Date(Date.parse(`${today}T12:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
    await page.getByRole('button', { name: 'Elegir fechas', exact: true }).click();
    await page.locator('#export-desde').fill(from);
    await page.locator('#export-hasta').fill(today);
    // data-mode is set once the preview matches the chosen dates.
    await expect(page.getByTestId('export-archivo')).toHaveAttribute('data-mode', days > 31 ? 'week' : 'day', { timeout: 15_000 });
    if (days === 59) {
      await shot(page, '13-ajustes-exportar', 'elegir-fechas', { note: 'Exportar: Elegir fechas, 60 days, so one column per week' });
    }
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Descargar Excel' }).click(),
    ]);
    await download.saveAs(path.join(outDir, `13-ajustes-exportar--${name}.xlsx`));
    seedInfo.push(`Sample Excel: 13-ajustes-exportar--${name}.xlsx ("${download.suggestedFilename()}")`);
  }
  await expect(page.getByText('Excel descargado')).toBeVisible({ timeout: 15_000 }).catch(() => null);
  await shot(page, '13-ajustes-exportar', 'after-download', { note: 'Exportar after successful download toast' });
  await page.locator('#export-desde').fill('2026-12-10');
  await page.locator('#export-hasta').fill('2026-12-01');
  await page.getByRole('button', { name: 'Descargar Excel' }).click();
  await expect(page.getByText(/Desde debe|anterior|inválid/i)).toBeVisible({ timeout: 8_000 });
  await shot(page, '13-ajustes-exportar', 'invalid-range', { note: 'Exportar invalid range ErrorState' });

  // ── 14 Cerrar sesión dialog ─────────────────────────────────────────────
  await page.getByRole('navigation', { name: 'Admin' }).getByRole('button', { name: 'Cerrar sesión', exact: true }).click().catch(async () => {
    const menu = page.getByRole('button', { name: 'Elegir sección de Admin' });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).first().click();
  });
  await expect(page.getByRole('dialog')).toBeVisible({ timeout: 8_000 });
  await shot(page, '14-cerrar-sesion', 'confirm-dialog', {
    note: 'Cerrar sesión confirmation Dialog (title, Cancelar, Cerrar sesión)',
    fullPage: false,
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();

  // ── 15 Errores ──────────────────────────────────────────────────────────
  // API down → Exportar ErrorState
  await page.route('**/api/exports/**', (route) => route.abort('failed'));
  await page.locator('#export-desde').fill('2026-11-07');
  await page.locator('#export-hasta').fill('2026-12-06');
  await page.getByRole('button', { name: 'Descargar Excel' }).click();
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible({ timeout: 8_000 });
  await expect(page.getByText(/No hay conexión con el servidor|Algo ha fallado/i)).toBeVisible({
    timeout: 8_000,
  });
  await shot(page, '15-errores', 'api-down-errorstate', {
    note: 'Spanish network/server ErrorState with Reintentar (export API aborted)',
  });
  await page.unroute('**/api/exports/**');

  // Loading skeleton on Conteo — hold /api/stock until after the shot
  let releaseStock: (() => void) | null = null;
  const stockGate = new Promise<void>((resolve) => {
    releaseStock = resolve;
  });
  await page.route('**/api/stock', async (route) => {
    await stockGate;
    await route.continue().catch(() => undefined);
  });
  await page.goto('/');
  await expect(page.getByLabel('Cargando conteo')).toBeVisible({ timeout: 8_000 });
  await shot(page, '15-errores', 'conteo-loading-skeleton', {
    note: 'Conteo loading skeleton (held /api/stock)',
    fullPage: false,
  });
  releaseStock?.();
  await page.unroute('**/api/stock');
  await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible({ timeout: 20_000 });

  // Cold-start screen — delay health past ColdStartGate’s 3s threshold
  await page.route('**/api/health', async (route) => {
    await new Promise((r) => setTimeout(r, 3500));
    await route
      .fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false }),
      })
      .catch(() => undefined);
  });
  await page.goto('/login', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Despertando el servidor…')).toBeVisible({ timeout: 10_000 });
  await shot(page, '15-errores', 'cold-start', {
    note: 'ColdStartGate “Despertando el servidor…”',
    fullPage: false,
  });
  await page.unroute('**/api/health');

  // ── 16 Cabecera y textos ────────────────────────────────────────────────
  {
    const shotPhone = async (state: string, note: string) => {
      if (onlyPrefixes.length && !onlyPrefixes.some((p) => '16-cabecera-textos'.startsWith(p))) return;
      const file = `16-cabecera-textos--${state}--phone.png`;
      await page.screenshot({ path: path.join(outDir, file), fullPage: false });
      indexLines.push(`| \`${file}\` | ${note} |`);
    };
    // Tienda session: Conteo header, then Modo encargado in Admin.
    await logoutViaUi(page);
    await login(page, userEmail, userPassword);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible({ timeout: 20_000 });
    await shot(page, '16-cabecera-textos', 'conteo-cabecera', {
      fullPage: false,
      note: 'Header: logo 36px (32px on phone), tabs Conteo | Historial | Admin at 15px semibold, the date ("11 dic" below 420px), no gear',
    });

    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Admin' }).click();
    await expect(page.getByRole('heading', { name: 'Modo encargado' })).toBeVisible({ timeout: 15_000 });
    await page.locator('#encargado-email').fill(adminEmail);
    await page.locator('#encargado-clave').fill(adminPassword);
    await page.getByRole('button', { name: 'Entrar como encargado' }).click();
    await expect(page).toHaveURL(/\/admin\/control/, { timeout: 15_000 });
    await expect(page.getByText(/^Modo encargado: .+, (\d+ min|expira ya)$/)).toBeVisible({ timeout: 15_000 });
    await shot(page, '16-cabecera-textos', 'admin-modo-encargado', {
      fullPage: false,
      note: 'Admin in Modo encargado: Admin tab highlighted, "Modo encargado: {nombre}, N min" above the menu, Panel first',
    });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByRole('button', { name: 'Elegir sección de Admin' }).click();
    await expect(page.getByRole('listbox')).toBeVisible();
    await shotPhone('menu-sesion-abierto', 'Admin menu open (phone): Panel first, last item "Cerrar sesión"');
    await page.getByRole('listbox').getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 8_000 });
    await shotPhone('dialogo-cerrar-sesion', 'Cerrar sesión dialog opened from the phone menu');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();

    // Admin login: the name above the Admin menu.
    await logoutViaUi(page);
    await login(page, adminEmail, adminPassword);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/admin/productos');
    await expect(page.getByRole('heading', { name: 'Productos', level: 1 })).toBeVisible({ timeout: 15_000 });
    await shot(page, '16-cabecera-textos', 'admin-menu', {
      fullPage: false,
      note: 'Admin menu for an admin account at 15px semibold: name, then Control de stock, Tendencias, Productos ... Contraseña, Cerrar sesión',
    });
  }

  // ── 17 Proveedores por producto ─────────────────────────────────────────
  {
    // Admin session from section 16.
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/admin/productos');
    await expect(page.getByRole('heading', { name: 'Productos', level: 1 })).toBeVisible({ timeout: 15_000 });
    const sinProveedor = page
      .getByRole('group', { name: 'Filtrar por estado' })
      .getByRole('button', { name: /^Sin proveedor \(\d+\)$/ });
    await sinProveedor.click();
    await expect(sinProveedor).toHaveAttribute('aria-pressed', 'true');
    await shot(page, '17-proveedores', 'filtro-sin-proveedor', {
      fullPage: false,
      note: 'Productos filtered to "Sin proveedor (N)": full names; Sin foto and Sin proveedor cues after the second line',
    });

    const boxes = page.getByRole('checkbox', { name: /^Seleccionar / });
    const n = Math.min(3, await boxes.count());
    if (n > 0) {
      for (let i = 0; i < n; i++) await boxes.nth(i).check();
      await page.getByRole('button', { name: 'Asignar proveedor' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('heading', { name: 'Asignar proveedor' })).toBeVisible();
      await dialog.getByRole('radio').first().check();
      await shot(page, '17-proveedores', 'dialogo-asignar', {
        fullPage: false,
        note: 'Asignar proveedor dialog: search, active suppliers, "Asignar a N productos"',
      });
      await dialog.getByRole('button', { name: /^Asignar a \d+ productos?$/ }).click();
      await expect(page.getByText(/^Proveedor asignado a \d+ productos?$/)).toBeVisible({ timeout: 10_000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, '17-proveedores', 'toast-deshacer', {
        fullPage: false,
        note: 'Toast "Proveedor asignado a N productos" with Deshacer (10 s)',
      });
      await page.getByRole('button', { name: 'Deshacer' }).click();
      await expect(page.getByText('Cambio deshecho')).toBeVisible({ timeout: 10_000 });
    } else {
      gaps.push('17-proveedores dialogo-asignar / toast-deshacer: no product without supplier');
    }

    await page.getByRole('button', { name: 'Activos', exact: true }).click();
    await page.locator('[data-product-name="Harina de fuerza"]').locator('button').nth(1).click();
    await expect(page.locator('#producto-proveedor')).toBeVisible({ timeout: 8_000 });
    await page.locator('#producto-proveedor').scrollIntoViewIfNeeded();
    await shot(page, '17-proveedores', 'formulario-producto', {
      fullPage: false,
      note: 'Product form: "Proveedor" field with the active suppliers and "Sin proveedor"',
    });

    // Conteo with suppliers on the info line (admin view), then the Tienda view.
    await ensureOpenSession(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('article[data-name]').first()).toBeVisible({ timeout: 20_000 });
    await shot(page, '17-proveedores', 'conteo-con-proveedor', {
      fullPage: false,
      note: 'Conteo (admin): supplier as the last, faint item of the info line; no Sin foto cue for any role',
    });

    // ── 18 Paso de + y − (one Conteo card) ──
    {
      const card = page.locator('article[data-name="Harina de fuerza"]');
      if (await card.isVisible().catch(() => false)) {
        await card.scrollIntoViewIfNeeded();
        const plus = card.getByRole('button', { name: 'Sumar', exact: true });
        // The field starts at Antes; empty it so + steps from 0.
        await card.getByRole('textbox', { name: 'Ahora' }).fill('');
        await plus.click();
        await plus.click();
        await plus.click();
        await expect(card.getByRole('textbox', { name: 'Ahora' })).toHaveValue('1,5');
        // The fixed bottom bar would cover the card's stepper in an element capture on a phone.
        await page.addStyleTag({ content: '[data-conteo-bar] { visibility: hidden; }' });
        await shot(page, '18-paso-conteo', 'kg-tres-pulsaciones', {
          clip: card,
          note: 'Conteo card, kg product: + pressed three times from empty gives "1,5" (step 0,5 from the unit)',
        });
      } else {
        gaps.push('18-paso-conteo: Harina de fuerza card not visible');
      }
    }

    await logoutViaUi(page);
    await login(page, userEmail, userPassword);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Conteo del día' })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('article[data-name]').first()).toBeVisible({ timeout: 20_000 });
    await shot(page, '17-proveedores', 'conteo-tienda', {
      fullPage: false,
      note: 'Conteo as Tienda: no Sin foto or Sin proveedor cues',
    });
  }

  // Write INDEX + zip
  indexLines.push('', '## Seed', '');
  for (const n of seedInfo) indexLines.push(`- ${n}`);
  indexLines.push('', '## Gaps / not captured', '');
  if (!gaps.length) indexLines.push('- None.');
  else for (const g of gaps) indexLines.push(`- ${g}`);
  const zipName = `screenshots-review-${reviewDate}.zip`;
  const zipPath = path.join(root, zipName);
  indexLines.push('', '## Zip', '', `\`${zipPath}\``, '');
  fs.writeFileSync(indexPath, indexLines.join('\n') + '\n', 'utf8');

  const { execFileSync } = await import('node:child_process');
  if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
  execFileSync('zip', ['-r', zipPath, path.basename(outDir)], {
    cwd: path.dirname(outDir),
    stdio: 'inherit',
  });
});
