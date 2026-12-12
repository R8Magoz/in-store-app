import { expect, test, type Page } from '@playwright/test';
import { resolveTestDatabaseUrl } from './test-db.mjs';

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
  // Everyone lands on Conteo; Control de stock is Admin's first page.
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/admin/control');
}

/** A supplier delivering every day with one product below its minimum in a sent count. */
async function plantSupplierWithShortage(stamp: number) {
  const pg = await import('pg');
  const pool = new pg.default.Pool({ connectionString: resolveTestDatabaseUrl() });
  try {
    const unit = await pool.query(`INSERT INTO units (name, abrev) VALUES ($1, 'kg') RETURNING id`, [`Kilos panel ${stamp}`]);
    const product = await pool.query(
      `INSERT INTO products (name, unit_base_id, min_stock, compulsory_days)
       VALUES ($1, $2, 8, '{}') RETURNING id`,
      [`Tomate panel ${stamp}`, unit.rows[0].id],
    );
    const supplier = await pool.query(
      `INSERT INTO suppliers (name, delivery_days, lead_days, cutoff_time)
       VALUES ($1, '{1,2,3,4,5,6,7}', 1, '12:00') RETURNING id`,
      [`Asentador panel ${stamp}`],
    );
    await pool.query(
      `INSERT INTO product_suppliers (product_id, supplier_id, conversion_to_base, is_preferred) VALUES ($1, $2, 1, TRUE)`,
      [product.rows[0].id, supplier.rows[0].id],
    );
    const session = await pool.query(
      `INSERT INTO count_sessions (status, started_at, closed_at, submitted_at, first_submitted_at, counted_by_name, revision)
       VALUES ('cerrado', now() - interval '2 hours', now() - interval '1 hour', now() - interval '1 hour', now() - interval '1 hour', 'Ana', 1)
       RETURNING id`,
    );
    await pool.query(`INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed) VALUES ($1, $2, 3, TRUE)`, [
      session.rows[0].id,
      product.rows[0].id,
    ]);
  } finally {
    await pool.end();
  }
  return { productName: `Tomate panel ${stamp}`, supplierName: `Asentador panel ${stamp}` };
}

test.describe('Control de stock and Tendencias', () => {
  test('the Admin landing is Control de stock, Tendencias opens from the menu, old Panel routes redirect', async ({ page }) => {
    test.setTimeout(60_000);
    // At least one sent count, for the Registro de conteos.
    await plantSupplierWithShortage(Date.now());
    await page.setViewportSize({ width: 1280, height: 800 });
    await login(page);
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Admin' }).click();
    await expect(page).toHaveURL(/\/admin\/control$/);
    await expect(page.getByRole('heading', { name: 'Control de stock', level: 1 })).toBeVisible({ timeout: 20_000 });
    const nav = page.getByRole('navigation', { name: 'Admin' });
    await expect(nav.getByRole('link')).toHaveText([
      'Control de stock', 'Tendencias', 'Productos', 'Unidades y familias', 'Empleados', 'Proveedores',
      'Usuarios', 'Conteos y email', 'Exportar a Excel', 'Contraseña',
    ]);
    // Estado de los productos sits right under the figures: its table starts inside 1280 by 800.
    const estado = page.getByRole('heading', { name: 'Estado de los productos' });
    await expect(estado).toBeVisible();
    expect((await estado.boundingBox())!.y).toBeLessThan(800);
    // Order: Estado, Pedidos por proveedor, Calendario de pedidos, Registro de conteos (no Recepción).
    const order = await page.locator('main h2').allInnerTexts();
    expect(order.filter((t) => ['Estado de los productos', 'Pedidos por proveedor', 'Calendario de pedidos', 'Registro de conteos', 'Recepción'].includes(t))).toEqual([
      'Estado de los productos', 'Pedidos por proveedor', 'Calendario de pedidos', 'Registro de conteos',
    ]);
    // Registro de conteos is the Historial table (Día, Hora, Contado por, Productos, En rotura); a row opens the count.
    const registro = page.getByTestId('registro-tabla');
    await expect(registro.locator('thead th')).toHaveText(['Día', 'Hora', 'Contado por', 'Productos', 'En rotura']);
    const firstRow = registro.locator('tbody tr').first();
    const sessionId = await firstRow.getAttribute('data-session-id');
    await firstRow.click();
    await expect(page).toHaveURL(new RegExp(`/historial/${sessionId}$`));
    await page.goto('/admin/control');
    const nav2 = page.getByRole('navigation', { name: 'Admin' });
    await expect(nav2).toBeVisible({ timeout: 20_000 });

    await nav.getByRole('link', { name: 'Tendencias' }).click();
    await expect(page).toHaveURL(/\/admin\/tendencias$/);
    await expect(page.getByRole('heading', { name: 'Tendencias', level: 1 })).toBeVisible();
    // Uso has no section title (the page title and the table's header row are enough); then Recepción.
    await expect(page.getByTestId('uso')).toBeVisible();
    await expect(page.getByText('Uso en los últimos 7 días')).toHaveCount(0);
    // Laptop column headers say the values are per day (when there is any trend to show).
    const usoHeads = page.getByTestId('uso').locator('thead th');
    if (await usoHeads.count()) {
      await expect(usoHeads).toHaveText(['Producto', 'Al día, últimos 7 días', 'Al día, media 4 semanas', 'Comparación', 'Cambio']);
    }
    await expect(page.getByRole('heading', { name: 'Recepción', level: 2 })).toBeVisible();
    // The two charts follow Recepción.
    const tendOrder = await page.locator('main h2').allInnerTexts();
    expect(tendOrder).toEqual(['Recepción', 'Productos más veces en rotura', 'Uso por día de la semana']);
    await expect(page.getByRole('heading', { name: 'Calendario de pedidos' })).toHaveCount(0);

    for (const old of ['/admin/panel', '/panel']) {
      await page.goto(old);
      await expect(page).toHaveURL(/\/admin\/control$/);
    }

    // On a 375px phone neither page scrolls sideways.
    await page.setViewportSize({ width: 375, height: 812 });
    for (const [path, heading] of [
      ['/admin/control', 'Control de stock'],
      ['/admin/tendencias', 'Tendencias'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible({ timeout: 20_000 });
      await expect(page.getByRole('heading', { name: path.endsWith('control') ? 'Registro de conteos' : 'Recepción' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${path} at 375px`).toBeLessThanOrEqual(375);
    }
  });


  test('Recepción: one row per expected delivery, the four states with their words and colours', async ({ page }) => {
    test.setTimeout(90_000);
    const stamp = Date.now();
    // Madrid days: yesterday is the delivery day, the day before is the previous count.
    const madridDay = (offset: number) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date(Date.now() + offset * 86400000));
    const delivery = madridDay(-1);
    const before = madridDay(-2);
    const isoWeekday = ((new Date(`${delivery}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
    const pg = await import('pg');
    const pool = new pg.default.Pool({ connectionString: resolveTestDatabaseUrl() });
    const names = { llego: `Recep llegó ${stamp}`, sinPedido: `Recep sin pedido ${stamp}`, noLlega: `Recep no llega ${stamp}`, sinEntrega: `Recep sin entrega ${stamp}` };
    try {
      const unit = await pool.query(`INSERT INTO units (name, abrev) VALUES ($1, 'kg') RETURNING id`, [`Kilos recep ${stamp}`]);
      const sessions = [];
      for (const day of [before, delivery]) {
        const { rows } = await pool.query(
          `INSERT INTO count_sessions (status, started_at, closed_at, submitted_at, first_submitted_at, counted_by_name, revision)
           VALUES ('cerrado', $1, $1, $1, $1, 'Ana', 1) RETURNING id`,
          [`${day}T10:00:00Z`],
        );
        sessions.push(rows[0].id);
      }
      // [supplier name, delivers that weekday, Hecho for the delivery, quantities before and on the day]
      const plan: [string, boolean, boolean, number, number][] = [
        [names.llego, true, true, 2, 9],
        [names.sinPedido, true, false, 1, 6],
        [names.noLlega, true, true, 5, 4],
        [names.sinEntrega, false, false, 1, 7],
      ];
      for (const [name, delivers, hecho, from, to] of plan) {
        const sup = await pool.query(`INSERT INTO suppliers (name, delivery_days) VALUES ($1, $2::smallint[]) RETURNING id`, [name, delivers ? [isoWeekday] : []]);
        const prod = await pool.query(`INSERT INTO products (name, unit_base_id, compulsory_days) VALUES ($1, $2, '{}') RETURNING id`, [`Producto ${name}`, unit.rows[0].id]);
        await pool.query(`INSERT INTO product_suppliers (product_id, supplier_id, conversion_to_base, is_preferred) VALUES ($1, $2, 1, TRUE)`, [prod.rows[0].id, sup.rows[0].id]);
        await pool.query(`INSERT INTO count_lines (session_id, product_id, counted_qty, reviewed) VALUES ($1, $2, $3, TRUE), ($4, $2, $5, TRUE)`, [
          sessions[0], prod.rows[0].id, from, sessions[1], to,
        ]);
        if (hecho) {
          await pool.query(`INSERT INTO supplier_orders_done (supplier_id, done_by_name, done_at, delivery_date) VALUES ($1, 'Marc', $2, $3)`, [
            sup.rows[0].id, `${before}T09:00:00Z`, delivery,
          ]);
        }
      }
    } finally {
      await pool.end();
    }

    await login(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/admin/tendencias');
    const recepcion = page.getByTestId('recepcion');
    await expect(recepcion).toBeVisible({ timeout: 20_000 });
    await expect(recepcion.locator('thead th')).toHaveText(['Día', 'Proveedor', 'Estado', 'Qué subió']);
    const ver = recepcion.getByRole('button', { name: 'Ver más' });
    if (await ver.count()) await ver.click();
    const row = (name: string) => recepcion.getByTestId('recepcion-row').filter({ hasText: name });
    const expectRow = async (name: string, kind: string, estado: string, color: string, products: string) => {
      await expect(row(name)).toHaveAttribute('data-kind', kind);
      await expect(row(name).getByTestId('recepcion-estado')).toHaveText(estado);
      await expect(row(name).getByTestId('recepcion-estado')).toHaveCSS('color', color);
      await expect(row(name).getByTestId('recepcion-productos')).toHaveText(products);
    };
    await expectRow(names.llego, 'llego', 'Llegó', 'rgb(47, 107, 63)', `Producto ${names.llego} de 2 a 9 kg`);
    await expectRow(names.sinPedido, 'sin_pedido', 'Llegó sin pedido marcado', 'rgb(78, 85, 150)', `Producto ${names.sinPedido} de 1 a 6 kg`);
    await expectRow(names.noLlega, 'no_ha_llegado', 'No ha llegado', 'rgb(180, 35, 24)', 'Nada ha subido');
    await expectRow(names.sinEntrega, 'sin_entrega', 'Subida sin entrega prevista', 'rgb(31, 31, 31)', `Producto ${names.sinEntrega} de 1 a 7 kg`);
  });

  test('Calendario de pedidos: weekday columns, no week line, one Reglas line per supplier', async ({ page }) => {
    test.setTimeout(60_000);
    const stamp = Date.now();
    const name = `Reglas panel ${stamp}`;
    const pg = await import('pg');
    const pool = new pg.default.Pool({ connectionString: resolveTestDatabaseUrl() });
    try {
      // The Calendario lists suppliers with at least one product.
      const unit = await pool.query(`INSERT INTO units (name, abrev) VALUES ($1, 'kg') RETURNING id`, [`Kilos reglas ${stamp}`]);
      const product = await pool.query(
        `INSERT INTO products (name, unit_base_id, min_stock, compulsory_days) VALUES ($1, $2, 8, '{}') RETURNING id`,
        [`Harina reglas ${stamp}`, unit.rows[0].id],
      );
      const supplier = await pool.query(
        `INSERT INTO suppliers (name, delivery_days, lead_days, cutoff_time, order_method, min_order_eur)
         VALUES ($1, '{1,2,3,4,5,6,7}', 1, '12:00', 'whatsapp', 150) RETURNING id`,
        [name],
      );
      await pool.query(
        `INSERT INTO product_suppliers (product_id, supplier_id, conversion_to_base, is_preferred) VALUES ($1, $2, 1, TRUE)`,
        [product.rows[0].id, supplier.rows[0].id],
      );
    } finally {
      await pool.end();
    }
    await login(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/admin/control');
    const cal = page.getByTestId('calendario');
    await expect(cal).toBeVisible({ timeout: 20_000 });
    await expect(cal).not.toContainText('Semana del');
    const heads = cal.getByTestId('calendario-tabla').locator('thead th');
    await expect(heads).toHaveText(['Proveedor', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom', 'Reglas']);
    const row = cal.locator(`[data-testid="calendario-row"][data-supplier="${name}"]`);
    const reglas = row.getByTestId('calendario-reglas');
    await expect(reglas).toHaveText('WhatsApp, mínimo 150 €');
    // Never wraps on laptop.
    const lines = await reglas.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set(Array.from(range.getClientRects(), (r) => Math.round(r.top))).size;
    });
    expect(lines).toBe(1);

    // Phone: day headings are full weekday names and Reglas sits under the supplier's name.
    await page.setViewportSize({ width: 375, height: 812 });
    const lista = cal.getByTestId('calendario-lista');
    await expect(lista).toBeVisible();
    await expect(lista.getByText('Lunes', { exact: true })).toBeVisible();
    // Reglas sits under the "pedir antes de las" lines only, never under "entrega".
    const pedir = lista.locator('li', { hasText: name }).filter({ hasText: 'pedir antes de las' }).first();
    await expect(pedir.getByTestId('calendario-reglas-movil')).toHaveText('WhatsApp, mínimo 150 €');
    for (const li of await lista.locator('li', { hasText: name }).all()) {
      const text = await li.innerText();
      await expect(li.getByTestId('calendario-reglas-movil')).toHaveCount(text.includes('pedir antes de las') ? 1 : 0);
    }
  });

  test('Hecho collapses the supplier and its products are not suggested again; Deshacer restores it', async ({ page }) => {
    test.setTimeout(90_000);
    const { productName, supplierName } = await plantSupplierWithShortage(Date.now());
    await login(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();

    const block = page.locator(`[data-testid="pedido-proveedor"][data-supplier="${supplierName}"]`);
    await expect(block).toBeVisible({ timeout: 20_000 });
    await expect(block.getByTestId('pedido-row').filter({ hasText: productName })).toContainText('5 kg');
    // The weekday rule, no Copiar tabla; the Stock cell tinted, Sugerido regular on light grey.
    await expect(block.getByTestId('pedido-regla')).toHaveText('Pedir como muy tarde el día antes a las 12:00. Entrega todos los días.');
    await expect(block.getByRole('button', { name: 'Copiar tabla' })).toHaveCount(0);
    // Everything about the supplier is left-aligned under its name; only Hecho is on the right.
    const nameBox = (await block.locator('h3').boundingBox())!;
    const hechoBox = (await block.getByRole('button', { name: 'Hecho', exact: true }).boundingBox())!;
    for (const id of ['pedido-regla', 'pedido-condiciones']) {
      const el = block.getByTestId(id);
      if (await el.count()) {
        const b = (await el.boundingBox())!;
        expect(Math.abs(b.x - nameBox.x), `${id} left edge`).toBeLessThanOrEqual(1);
        expect(b.x + b.width, `${id} left of Hecho`).toBeLessThanOrEqual(hechoBox.x);
      }
    }
    // No "Sin proveedor" line under Pedidos.
    await expect(page.getByTestId('pedidos-sin-proveedor')).toHaveCount(0);
    const row0 = block.getByTestId('pedido-row').filter({ hasText: productName });
    expect(await row0.getByTestId('pedido-stock').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(251, 228, 225)');
    const sug = await row0.getByTestId('pedido-sugerido').evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, w: getComputedStyle(el).fontWeight }));
    expect(sug).toEqual({ bg: 'rgb(237, 234, 226)', w: '400' });

    // The En rotura card filters Estado de los productos, and pressing it again clears the filter.
    const card = page.getByTestId('figure-en_rotura');
    // Tinted card with a 1px border in the status colour.
    expect(await card.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).borderTopColor, getComputedStyle(el).borderTopWidth])).toEqual([
      'rgb(251, 228, 225)', 'rgb(180, 35, 24)', '1px',
    ]);
    await card.click();
    await expect(card).toHaveAttribute('aria-pressed', 'true');
    // Estado rows are tinted in their status colour.
    expect(await page.getByTestId('estado-row').first().locator('th').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(251, 228, 225)');
    const statuses = await page.getByTestId('estado-row').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-status')));
    expect(statuses.length).toBeGreaterThan(0);
    expect(new Set(statuses)).toEqual(new Set(['en_rotura']));
    await card.click();
    await expect(card).toHaveAttribute('aria-pressed', 'false');

    await block.getByRole('button', { name: 'Hecho' }).click();
    const done = page.locator(`[data-testid="pedido-hecho"][data-supplier="${supplierName}"]`);
    await expect(done.locator('p')).toHaveText(/^Marcado hecho por .+ a las \d{2}:\d{2}$/);
    await expect(done).not.toContainText('Entrega');
    await expect(block).toHaveCount(0);
    await expect(page.getByTestId('pedido-row').filter({ hasText: productName })).toHaveCount(0);

    await done.getByRole('button', { name: 'Deshacer' }).click();
    await expect(block).toBeVisible();
    await expect(done).toHaveCount(0);

    // On a 375px phone the header (Conteo, Historial, Admin) and the page fit without sideways scroll.
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(block).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'Control de stock at 375px').toBeLessThanOrEqual(375);
    // Pedidos por proveedor on a phone: one row per product, no table to scroll sideways.
    const row = block.getByTestId('pedido-movil-row').filter({ hasText: productName });
    await expect(row).toContainText('Stock 3 kg, mínimo 8 kg');
    await expect(row.getByTestId('pedido-movil-sugerido')).toHaveText('5 kg');
    await row.scrollIntoViewIfNeeded();
    const sugerido = await row.getByTestId('pedido-movil-sugerido').boundingBox();
    expect(sugerido!.x + sugerido!.width, 'Sugerido inside the 375px screen').toBeLessThanOrEqual(375);
    expect(await block.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(block.locator('.data-table-wrap')).toBeHidden();
  });

  test('the text styles and the shared table: header colours, 44px rows, centred numbers, no vertical lines', { tag: '@smoke' }, async ({ page }) => {
    test.setTimeout(90_000);
    const { supplierName } = await plantSupplierWithShortage(Date.now());
    await login(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();
    const style = (sel: import('@playwright/test').Locator) =>
      sel.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { size: cs.fontSize, weight: cs.fontWeight };
      });
    expect(await style(page.getByRole('heading', { name: 'Control de stock', level: 1 }))).toEqual({ size: '24px', weight: '600' });
    expect(await style(page.getByRole('heading', { name: 'Pedidos por proveedor', level: 2 }))).toEqual({ size: '18px', weight: '600' });
    expect(await style(page.getByTestId('figure-count').first())).toEqual({ size: '28px', weight: '700' });

    const block = page.locator(`[data-testid="pedido-proveedor"][data-supplier="${supplierName}"]`);
    await expect(block).toBeVisible({ timeout: 20_000 });
    expect(await style(block.locator('h3'))).toEqual({ size: '16px', weight: '600' });
    const table = block.locator('table.data-table');
    const head = await table.locator('thead th').evaluateAll((ths) =>
      ths.map((el) => {
        const cs = getComputedStyle(el);
        return { text: el.textContent, size: cs.fontSize, weight: cs.fontWeight, color: cs.color, bg: cs.backgroundColor, align: cs.textAlign, left: cs.borderLeftWidth, width: el.getBoundingClientRect().width };
      }),
    );
    for (const h of head) {
      expect(h).toMatchObject({ size: '15px', weight: '600', color: 'rgb(69, 83, 113)', bg: 'rgb(233, 235, 245)', left: '0px' });
    }
    expect(head.map((h) => h.align)).toEqual(['left', 'center', 'center', 'center', 'center']);
    // The product column takes the leftover width; the numeric columns stay narrow.
    for (const h of head.slice(1)) expect(h.width).toBeLessThan(head[0].width);
    const cells = await table.locator('tbody tr').first().locator('th, td').evaluateAll((els) =>
      els.map((el) => {
        const cs = getComputedStyle(el);
        return { size: cs.fontSize, align: cs.textAlign, left: cs.borderLeftWidth, height: el.getBoundingClientRect().height };
      }),
    );
    expect(cells.map((c) => c.align)).toEqual(['left', 'center', 'center', 'center', 'center']);
    for (const c of cells) {
      expect(c.size).toBe('15px');
      expect(c.left).toBe('0px');
      expect(c.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('the figure cards stay one row of about 64px with 0, 3 and 60 products, at 375px and 1280px', async ({ page }) => {
    for (const width of [375, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const heights: number[] = [];
      for (const n of [0, 3, 60]) {
        await page.goto(`/dev/panel-cifras?n=${n}`);
        const cards = page.locator('[data-testid^="figure-"][aria-pressed]');
        await expect(cards).toHaveCount(3);
        const boxes = await cards.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()));
        // One row: the three cards share their top edge.
        expect(new Set(boxes.map((b) => Math.round(b.top))).size).toBe(1);
        for (const box of boxes) heights.push(Math.round(box.height));
        await expect(page.getByTestId('figure-en_rotura').getByTestId('figure-count')).toHaveText(String(n));
      }
      expect(new Set(heights).size, `${width}px heights ${heights.join(', ')}`).toBe(1);
      if (width === 1280) expect(heights[0]).toBeLessThanOrEqual(72);
    }
  });
});
