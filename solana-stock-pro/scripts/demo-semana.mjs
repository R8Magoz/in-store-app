#!/usr/bin/env node
/**
 * Demo data: five weeks of counts so every screen (the Panel above all) shows realistic data.
 * For the disposable Render test database only. Never via the seed.
 *
 *   node scripts/demo-semana.mjs                     # dry run: prints the plan, writes nothing
 *   node scripts/demo-semana.mjs --apply             # writes it, in one transaction
 *   node scripts/demo-semana.mjs --remove            # dry run of the removal
 *   node scripts/demo-semana.mjs --remove --apply    # removes every demo row, in one transaction
 *
 * Uses DATABASE_URL from env or backend/.env (same rules as apply-catalogue-2026-12.mjs) and
 * prints the database host, never credentials. PEXELS_API_KEY (optional) adds product photos.
 *
 * What it creates (today = the Europe/Madrid day the script runs):
 * - Minimum and maximum for every active product; supplier ordering settings (2 suppliers
 *   with products are left without delivery days); employees Ana, Jordi and Laia if missing.
 * - 35 sent counts, one per evening for the 35 days before today. Daily products are counted
 *   every day, the others on lunes. Stock drops by daily use (busier at weekends) and rises on
 *   the supplier's delivery days.
 * - Focus on the last 7 days: Hecho marks (one with no rise), two unusual values, one
 *   correction, about 6 En rotura, 4 Casi en el mínimo and 2 Por encima del máximo after the
 *   last count, and one daily email log row per day (only logged, no email sent).
 * - Today: an open count started by the Tienda account, 5 products saved, not sent.
 * - Real counts closed on or after the demo's first day are set to 'cancelado' (listed in the
 *   dry run) so they do not interleave with the demo; --remove puts them back to 'cerrado'.
 *   A real open count is left as it is.
 *
 * Every row is marked: count sessions have notes = 'demo'; their lines, corrections,
 * movements (ref_id) and email rows hang off them; the ids of everything else, and the
 * previous minimums, maximums, photos and supplier settings, are stored in an audit_logs row
 * (action demo_semana_applied). --remove deletes and restores exactly that.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const DAYS = 35;
export const FOCUS_DAYS = 7;
export const DEMO_NOTE = 'demo';
const MADRID = 'Europe/Madrid';
const EMPLOYEES = ['Ana', 'Jordi', 'Laia'];
const TARGETS = { rotura: 6, casi: 4, encima: 2 };

/* ------------------------------------------------------------------ product figures */

/** name: [min, max, use (per day for daily products, per week for the rest), English name] */
const FIGURES = {
  'pan de masa madre': [4, 12, 3, 'sourdough bread'],
  'burrata de búfala': [1.5, 5, 0.8, 'burrata'],
  stracciatella: [2, 6, 1, 'stracciatella cheese'],
  'yogur griego': [5, 15, 2, 'greek yogurt'],
  'mortadella di bologna igp': [3, 9, 1, 'mortadella'],
  espinacas: [2, 7, 1.5, 'spinach'],
  pepino: [4, 12, 2.5, 'cucumber'],
  rúcula: [1, 3, 0.5, 'arugula'],
  'cebolla morada': [4, 12, 2, 'red onion'],
  'tomàquet de penjar': [2, 6, 0.8, 'hanging tomatoes'],
  boniato: [8, 25, 4, 'sweet potato'],
  patata: [15, 50, 8, 'potatoes'],
  perejil: [0.5, 2, 0.3, 'parsley'],
  cilantro: [0.5, 2, 0.3, 'coriander'],
  menta: [0.5, 2, 0.3, 'mint leaves'],
  'granada (arilo)': [1, 4, 0.5, 'pomegranate seeds'],
  limón: [3, 10, 1.5, 'lemons'],
  croissant: [10, 40, 18, 'croissant'],
  'pain au chocolat': [8, 30, 12, 'pain au chocolat'],
  'leche entera': [6, 28, 7, 'milk'],
  'bebida de avena': [3, 12, 2, 'oat milk'],
  'bebida de soja': [2, 8, 1, 'soy milk'],
  falafel: [60, 200, 70, 'falafel'],
  'pollo marinado shawarma': [4, 12, 3, 'chicken shawarma'],
  'ternera marinada en harissa': [3, 9, 2, 'marinated beef'],
  escalivada: [2, 6, 1, 'roasted vegetables'],
  'cuadrado de chocolate y tahini': [10, 36, 9, 'chocolate brownie'],
  tomate: [8, 25, 5, 'tomatoes'],
  'harina de fuerza': [25, 75, 30, 'flour sack'],
  'garbanzo seco': [10, 30, 12, 'dried chickpeas'],
  'frutos secos (almendra, nuez, avellana)': [2, 6, 1.5, 'mixed nuts'],
  'pistacho de bronte': [0.5, 2, 0.5, 'pistachios'],
  'aceituna negra': [3, 10, 3, 'black olives'],
  'aceituna verde': [3, 10, 3, 'green olives'],
  'guindilla verde': [0.5, 2, 0.5, 'green chili'],
  'fresa deshidratada': [0.5, 2, 0.5, 'dried strawberries'],
  miel: [2, 6, 1.5, 'honey'],
  sal: [5, 20, 3, 'salt'],
  azúcar: [5, 20, 4, 'sugar'],
  avena: [3, 10, 2.5, 'oats'],
  'comino molido': [0.5, 2, 0.5, 'ground cumin'],
  'cilantro molido': [0.5, 2, 0.5, 'ground coriander'],
  bicarbonato: [0.5, 2, 0.5, 'baking soda'],
  'pimienta negra': [0.5, 2, 0.5, 'black pepper'],
  'cardamomo molido': [0.5, 2, 0.5, 'cardamom'],
  "za'atar": [0.5, 2, 0.5, 'zaatar'],
  canela: [0.5, 2, 0.5, 'cinnamon'],
  'especias suaves (boniato)': [0.5, 2, 0.5, 'spices'],
  'sésamo tostado': [1, 3, 0.8, 'sesame seeds'],
  'aceite de oliva virgen extra': [10, 30, 10, 'olive oil'],
  'aceite para freír': [15, 45, 15, 'cooking oil'],
  vinagre: [5, 15, 3, 'vinegar'],
  ajo: [1, 4, 1, 'garlic'],
  tahini: [3, 9, 3, 'tahini'],
  'envase pita': [200, 800, 350, 'paper food packaging'],
  'envase bowl y snack': [150, 600, 250, 'takeaway bowl'],
  'envase bollería y postre': [100, 400, 150, 'pastry box'],
  'vaso de café para llevar con tapa': [150, 600, 250, 'takeaway coffee cup'],
  'fritz-kola original': [24, 96, 40, 'cola bottle'],
  'fritz-kola superzero': [24, 72, 25, 'cola bottle'],
  'fritz-limo naranja': [12, 48, 15, 'orange soda'],
  'vichy catalán': [24, 72, 30, 'sparkling water'],
  cerveza: [24, 96, 40, 'beer bottle'],
  'café tierra madre': [3, 10, 4, 'coffee beans'],
  'café entre ríos': [2, 6, 2, 'coffee beans'],
  'café descafeinado': [0.5, 2, 0.5, 'decaf coffee'],
  vermut: [3, 12, 3, 'vermouth'],
  'té verde': [0.5, 2, 0.5, 'green tea'],
  'hibisco seco': [0.5, 2, 0.5, 'hibiscus tea'],
  'harissa solana': [1, 4, 1, 'harissa'],
  'tomate semiseco': [1, 4, 1, 'sun dried tomatoes'],
  dátiles: [1, 3, 1, 'dates'],
};

/** Fallback for a product not in FIGURES, by unit. */
function fallbackFigures(unit) {
  if (unit === 'ud') return [10, 40, 8, null];
  if (unit === 'L') return [2, 8, 2, null];
  return [1, 4, 1, null];
}

/* ------------------------------------------------------------------ supplier settings */

/** name: [delivery days ISO, lead days, cutoff, how, minimum order] */
const SUPPLIER_SETTINGS = {
  'asentador mercabarna': [[1, 3, 5], 1, '12:00', 'whatsapp', 'Sin mínimo'],
  'asentador mercabarna / b-grup': [[2, 4, 6], 1, '18:00', 'telefono', '2 cajas'],
  'obrador local': [[1, 3, 5], 1, '20:00', 'whatsapp', 'Sin mínimo'],
  'obrador local (enrich, ballbeni)': [[2, 4, 6], 1, '19:00', 'whatsapp', '20 unidades'],
  'mammafiore / la dispensa bcn': [[2, 5], 2, '14:00', 'portal', '8 kg'],
  mammafiore: [[2, 5], 2, '14:00', 'portal', '8 kg'],
  'mammafiore / negrini': [[3], 3, '11:00', 'email', '1 caja'],
  'el pastoret / distribuidor lácteo': [[1, 4], 1, '16:00', 'telefono', '2 cubos'],
  'productor do catalunya / mercabarna': [[3, 6], 1, '12:00', 'whatsapp', 'Sin mínimo'],
  'iv gama / dop granada mollar de elche': [[2, 5], 2, '11:00', 'email', '3 bandejas'],
  'b-grup (vilanova)': [[2], 1, '13:00', 'portal', '5 bultos'],
  'gm cash / b-grup': [[2], 1, '13:00', 'portal', '5 bultos'],
  'b-grup / gm cash': [[2], 1, '13:00', 'portal', '5 bultos'],
  'productor local / b-grup': [[4], 2, '12:00', 'telefono', 'Sin mínimo'],
  'almazara catalana / b-grup': [[4], 2, '12:00', 'email', '2 bidones'],
  'zam zam lhifa / aljawda': [[4], 3, '10:00', 'email', 'Sin mínimo'],
  libanofoods: [[3], 2, '12:00', 'email', '1 caja'],
  'libanofoods (sant joan despí)': [[3], 2, '12:00', 'email', '1 caja'],
  'libanofoods (fabricante en sant joan despí)': [[3], 2, '12:00', 'email', '1 caja'],
  'distribuidor de envases': [[1], 3, '12:00', 'email', '1 caja por referencia'],
  'harinera vilafranquina (vilafranca, ~20 km)': [[2], 2, '12:00', 'telefono', '1 saco'],
  'oxfam intermón': [[3], 4, '10:00', 'portal', '6 kg'],
  'nomad coffee': [[4], 3, '12:00', 'portal', '2 kg'],
  'distribuidor panadería': [[5], 2, '12:00', 'telefono', 'Sin mínimo'],
};
/** Left without delivery days, so the Panel shows the folded line. */
const NO_DAYS = ['frutos secos mayorista', 'distribuidor repostería'];
const FALLBACK_SETTINGS = [
  [[2, 5], 2, '12:00', 'email', 'Sin mínimo'],
  [[1, 4], 1, '17:00', 'telefono', 'Sin mínimo'],
  [[3, 6], 1, '11:30', 'whatsapp', 'Sin mínimo'],
];
/** Pick-up days for products with no supplier, or whose supplier has no delivery days. */
const PICKUP_DAYS = [2, 5];

/** Use by weekday (ISO 1 = lunes): busier at the weekend. */
const WEEKDAY_FACTOR = { 1: 0.8, 2: 0.85, 3: 0.9, 4: 1, 5: 1.25, 6: 1.4, 7: 1.1 };
/** Use in the last 7 days against the four weeks before, by product position, for Tendencias. */
const TREND_FACTORS = [1.3, 0.75, 1, 1.15, 1, 0.85, 1];

/* ------------------------------------------------------------------ helpers */

export function norm(s) {
  return String(s || '').trim().toLowerCase();
}

/** YYYY-MM-DD in Europe/Madrid. */
export function madridDayKey(at) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: MADRID, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(at));
}

export function addDays(dayKey, n) {
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n, 12)).toISOString().slice(0, 10);
}

export function isoWeekday(dayKey) {
  const [y, m, d] = dayKey.split('-').map(Number);
  const w = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
  return w === 0 ? 7 : w;
}

/** The instant of a Madrid wall-clock time on a Madrid day. */
export function madridAt(dayKey, hh, mm, ss = 0) {
  const [y, m, d] = dayKey.split('-').map(Number);
  let guess = Date.UTC(y, m - 1, d, hh, mm, ss);
  for (let i = 0; i < 2; i += 1) {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone: MADRID, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
        hour: 'numeric', minute: 'numeric', second: 'numeric',
      }).formatToParts(new Date(guess)).map((p) => [p.type, p.value]),
    );
    const wall = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
    guess += Date.UTC(y, m - 1, d, hh, mm, ss) - wall;
  }
  return new Date(guess);
}

function madridTime(at) {
  return new Intl.DateTimeFormat('es-ES', { timeZone: MADRID, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at));
}

function longDay(dayKey) {
  const at = madridAt(dayKey, 12, 0);
  const f = (o) => new Intl.DateTimeFormat('es-ES', { timeZone: MADRID, ...o }).format(at);
  return `${f({ weekday: 'long' })} ${f({ day: 'numeric' })} de ${f({ month: 'long' })}`;
}

/** Deterministic random numbers, so the dry run and --apply on the same day agree. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedOf(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}

function roundStep(v, step) {
  return Math.max(0, Math.round(Math.round(v / step) * step * 1000) / 1000);
}

function fmt(n) {
  return String(Math.round(n * 1000) / 1000).replace('.', ',');
}

/** "Valor inusual": under a third, or over three times, the previous value (as the app). */
export function isUnusual(counted, previous) {
  if (previous == null || !(previous > 0)) return false;
  return counted < previous / 3 || counted > previous * 3;
}

/** En rotura, Casi en el mínimo, Por encima del máximo or ok (as the app). */
export function statusOf(q, min, max) {
  if (min > 0 && q < min) return 'en_rotura';
  if (min > 0 && q <= min * 1.2) return 'casi_minimo';
  if (max != null && q > max) return 'encima_maximo';
  return 'ok';
}

/** Host of a connection string, never credentials. */
export function dbHost(url) {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.port ? `:${u.port}` : ''}`;
  } catch {
    return '(URL no válida)';
  }
}

/* ------------------------------------------------------------------ reading */

async function readState(db, now = new Date()) {
  const { rows: products } = await db.query(
    `SELECT p.id, p.name, p.min_stock::float8 AS min, p.max_stock::float8 AS max, p.img_url,
            p.compulsory_days, u.abrev AS unit, COALESCE(u.count_step, 1)::float8 AS step,
            COALESCE(ps.quantity, 0)::float8 AS stock, pref.supplier_id
     FROM products p
     LEFT JOIN units u ON u.id = p.unit_base_id
     LEFT JOIN product_stock ps ON ps.product_id = p.id
     LEFT JOIN LATERAL (
       SELECT x.supplier_id FROM product_suppliers x
       JOIN suppliers s ON s.id = x.supplier_id AND s.is_active = TRUE
       WHERE x.product_id = p.id AND x.is_preferred = TRUE
       ORDER BY x.updated_at DESC NULLS LAST LIMIT 1
     ) pref ON TRUE
     WHERE p.is_active = TRUE
     ORDER BY p.name ASC`,
  );
  const { rows: suppliers } = await db.query(
    `SELECT id, name, delivery_days, lead_days, cutoff_time::text AS cutoff_time, order_method, min_order
     FROM suppliers WHERE is_active = TRUE ORDER BY name ASC`,
  );
  const { rows: employees } = await db.query(`SELECT id, name, is_active FROM employees`);
  const { rows: shop } = await db.query(
    `SELECT id, full_name FROM users WHERE role = 'user' AND is_active = TRUE ORDER BY created_at ASC LIMIT 1`,
  );
  const { rows: admin } = await db.query(
    `SELECT id, full_name FROM users WHERE role = 'admin' AND is_active = TRUE ORDER BY created_at ASC LIMIT 1`,
  );
  const { rows: settings } = await db.query(`SELECT notify_emails FROM app_settings WHERE id = 1`);
  const { rows: open } = await db.query(`SELECT id FROM count_sessions WHERE status = 'abierto' LIMIT 1`);
  // Real counts closed on or after the demo's first day would interleave with it in the Panel.
  const since = madridAt(addDays(madridDayKey(now), -DAYS), 0, 0);
  const { rows: real } = await db.query(
    `SELECT cs.id, cs.status, COALESCE(cs.first_submitted_at, cs.submitted_at, cs.closed_at) AS at,
            cs.counted_by_name,
            (SELECT COUNT(*)::int FROM count_lines cl WHERE cl.session_id = cs.id AND cl.reviewed = TRUE) AS products
     FROM count_sessions cs
     WHERE cs.status = 'cerrado' AND cs.notes IS DISTINCT FROM $1
       AND COALESCE(cs.first_submitted_at, cs.submitted_at, cs.closed_at) >= $2
     ORDER BY 3 ASC`,
    [DEMO_NOTE, since],
  );
  return {
    products: products.map((p) => ({
      ...p,
      unit: p.unit || '',
      compulsoryDays: (p.compulsory_days || []).map(Number),
      min: p.min == null ? 0 : Number(p.min),
      max: p.max == null ? null : Number(p.max),
    })),
    suppliers: suppliers.map((s) => ({ ...s, delivery_days: (s.delivery_days || []).map(Number) })),
    employees,
    shopUser: shop[0] || null,
    adminUser: admin[0] || null,
    recipients: (settings[0]?.notify_emails || []).map((e) => String(e).trim().toLowerCase()).filter(Boolean),
    hasOpenCount: open.length > 0,
    realSessions: real,
  };
}

/** The applied demo that has not been removed yet, if any. */
async function activeDemo(db) {
  const { rows } = await db.query(
    `SELECT a.id, a.metadata, a.created_at FROM audit_logs a
     WHERE a.action = 'demo_semana_applied'
       AND NOT EXISTS (
         SELECT 1 FROM audit_logs r
         WHERE r.action = 'demo_semana_removed' AND r.metadata->>'appliedId' = a.id::text
       )
     ORDER BY a.created_at DESC LIMIT 1`,
  );
  return rows[0] || null;
}

/* ------------------------------------------------------------------ the plan */

/**
 * Builds everything in memory from the current database state. Pure apart from `now`.
 */
export function buildPlan(state, now = new Date()) {
  const today = madridDayKey(now);
  const first = addDays(today, -DAYS);
  const days = Array.from({ length: DAYS }, (_, i) => addDays(first, i));
  const last = days[days.length - 1];
  const focusFrom = addDays(today, -FOCUS_DAYS);
  const notes = [];

  /* Minimums and maximums. */
  const products = state.products.map((p, idx) => {
    const fig = FIGURES[norm(p.name)];
    if (!fig) notes.push(`"${p.name}" no está en la tabla de la demo: mínimo y máximo por unidad.`);
    const [rawMin, rawMax, rawUse, english] = fig || fallbackFigures(p.unit);
    const step = p.step > 0 ? p.step : 1;
    const min = Math.max(step, roundStep(rawMin, step));
    let max = roundStep(rawMax, step);
    if (!(max > min)) max = min * 3;
    const daily = p.compulsoryDays.length === 7;
    return { ...p, idx, step, demoMin: min, demoMax: max, rawUse, english, daily };
  });

  /* Supplier settings for the suppliers with products. */
  const withProducts = new Map();
  for (const p of products) {
    if (!p.supplier_id) continue;
    if (!withProducts.has(p.supplier_id)) withProducts.set(p.supplier_id, []);
    withProducts.get(p.supplier_id).push(p);
  }
  const supplierById = new Map(state.suppliers.map((s) => [s.id, s]));
  const used = state.suppliers.filter((s) => withProducts.has(s.id));
  let noDays = used.filter((s) => NO_DAYS.includes(norm(s.name))).map((s) => s.id);
  if (noDays.length < 2) {
    const onlyWeekly = used
      .filter((s) => !noDays.includes(s.id) && withProducts.get(s.id).every((p) => !p.daily))
      .map((s) => s.id);
    noDays = [...noDays, ...onlyWeekly.slice(-(2 - noDays.length))];
  }
  noDays = noDays.slice(0, 2);
  let fallbackIdx = 0;
  const supplierSettings = used.map((s) => {
    if (noDays.includes(s.id)) {
      return { id: s.id, name: s.name, deliveryDays: [], leadDays: 1, cutoff: '12:00', how: 'telefono', minOrder: 'Sin mínimo' };
    }
    const cfg = SUPPLIER_SETTINGS[norm(s.name)] || FALLBACK_SETTINGS[fallbackIdx++ % FALLBACK_SETTINGS.length];
    const [deliveryDays, leadDays, cutoff, how, minOrder] = cfg;
    return { id: s.id, name: s.name, deliveryDays, leadDays, cutoff, how, minOrder };
  });
  const settingsById = new Map(supplierSettings.map((s) => [s.id, s]));
  const refillDaysOf = (p) => {
    const s = p.supplier_id ? settingsById.get(p.supplier_id) : null;
    return s && s.deliveryDays.length ? s.deliveryDays : PICKUP_DAYS;
  };

  /* Counted days: each product's own compulsory days; lunes when it has none. */
  const countedOn = (p, day) =>
    p.compulsoryDays.length ? p.compulsoryDays.includes(isoWeekday(day)) : isoWeekday(day) === 1;

  /* Focus events in the last 7 days. */
  const focusDays = days.filter((d) => d > focusFrom);
  const dailyWithSupplier = products.filter(
    (p) => p.daily && p.supplier_id && settingsById.get(p.supplier_id)?.deliveryDays.length,
  );
  const busy = new Set();
  // Hecho with no rise: a supplier of daily products whose delivery in the last week did not come.
  const hechos = [];
  const noDelivery = new Map(); // productId -> Set(day)
  // Suppliers of daily products, those with only daily products first (their rises are daily).
  const supplierOrder = [...new Set(dailyWithSupplier.map((p) => p.supplier_id))].sort(
    (a, b) =>
      Number(withProducts.get(b).every((p) => p.daily)) - Number(withProducts.get(a).every((p) => p.daily)) ||
      withProducts.get(a).length - withProducts.get(b).length,
  );
  for (const sid of supplierOrder) {
    const s = settingsById.get(sid);
    const d = [...focusDays].reverse().find((day) => s.deliveryDays.includes(isoWeekday(day)) && day <= addDays(last, -1));
    if (!d) continue;
    hechos.push({ supplierId: sid, deliveryDate: d, rise: false });
    for (const p of withProducts.get(sid)) {
      if (!noDelivery.has(p.id)) noDelivery.set(p.id, new Set());
      noDelivery.get(p.id).add(d);
      busy.add(p.id);
    }
    break;
  }
  for (const sid of supplierOrder) {
    if (hechos.length >= 3) break;
    if (hechos.some((h) => h.supplierId === sid)) continue;
    const s = settingsById.get(sid);
    const d = [...focusDays].reverse().find((day) => s.deliveryDays.includes(isoWeekday(day)));
    if (d) hechos.push({ supplierId: sid, deliveryDate: d, rise: true });
  }
  // Their deliveries must stay visible: keep their products out of the other events.
  for (const h of hechos) for (const p of withProducts.get(h.supplierId)) busy.add(p.id);

  /* Daily use, scaled so a product refilled to its maximum stays above the band until the next delivery. */
  const useOf = (p) => {
    const refill = refillDaysOf(p);
    let gap = 7;
    if (refill.length) {
      const sorted = [...refill].sort((a, b) => a - b);
      gap = Math.max(...sorted.map((d, i) => ((sorted[(i + 1) % sorted.length] - d + 7) % 7) || 7));
    }
    if (p.daily) {
      const room = (p.demoMax - 1.35 * p.demoMin) / (gap * 1.6);
      return Math.max(p.step / 4, Math.min(p.rawUse, room));
    }
    return Math.max(p.step / 8, Math.min(p.rawUse, 0.45 * (p.demoMax - p.demoMin)) / 7);
  };

  function simulate(p, forced = new Map()) {
    const r = rng(seedOf(`${p.name}|${first}`));
    const use = useOf(p);
    const refill = refillDaysOf(p);
    const trend = TREND_FACTORS[p.idx % TREND_FACTORS.length];
    const blocked = noDelivery.get(p.id) || new Set();
    let stock = p.demoMax * (0.6 + 0.3 * r());
    let prevCount = null;
    const values = new Map();
    for (const day of days) {
      const wd = isoWeekday(day);
      if (refill.includes(wd) && !blocked.has(day) && (p.daily || stock < 1.6 * p.demoMin)) {
        let target = p.demoMax * (0.88 + 0.1 * r());
        if (prevCount != null) target = Math.min(target, prevCount * 2.9);
        stock = Math.max(stock, target);
      }
      const factor = WEEKDAY_FACTOR[wd] * (0.85 + 0.3 * r()) * (day > focusFrom ? trend : 1);
      stock -= use * factor;
      const floor = Math.max(p.step, prevCount != null ? prevCount / 2.9 : 0);
      if (stock < floor) stock = floor;
      if (forced.has(day)) stock = forced.get(day);
      if (countedOn(p, day)) {
        let q = roundStep(stock, p.step);
        if (q <= 0) q = p.step;
        values.set(day, q);
        prevCount = q;
        stock = q;
      }
    }
    return { values, use };
  }

  // First pass.
  const sims = new Map(products.map((p) => [p.id, simulate(p)]));
  const lastValue = (id) => {
    const v = sims.get(id).values;
    return [...v.values()].pop();
  };
  const valueOn = (id, day) => sims.get(id).values.get(day);

  /* Landing paths: three steps from the value four counts back, never under a third per step. */
  const forcedBy = new Map();
  function land(p, target) {
    const a = valueOn(p.id, addDays(last, -3));
    if (a == null) return false;
    const f = new Map();
    for (let k = 1; k <= 3; k += 1) {
      const v = roundStep(a * (target / a) ** (k / 3), p.step);
      f.set(addDays(last, -3 + k), Math.max(p.step, v));
    }
    f.set(last, target);
    forcedBy.set(p.id, f);
    return true;
  }

  const unusual = [];
  const pickable = (p) => !busy.has(p.id);
  // Two unusual values: a delivery more than three times the stock the day before.
  for (const day of [addDays(last, -4), addDays(last, -2)]) {
    const p = dailyWithSupplier.find(
      (x) =>
        pickable(x) &&
        roundStep(x.demoMax * 0.95, x.step) > 3 * roundStep(x.demoMin * 0.9, x.step) + x.step &&
        !unusual.some((u) => u.productId === x.id),
    );
    if (!p) continue;
    const a = valueOn(p.id, addDays(day, -4)) ?? p.demoMax * 0.7;
    const low = roundStep(p.demoMin * 0.9, p.step);
    const f = new Map();
    for (let k = 1; k <= 3; k += 1) f.set(addDays(day, -4 + k), Math.max(p.step, roundStep(a * (low / a) ** (k / 3), p.step)));
    f.set(day, roundStep(p.demoMax * 0.95, p.step));
    forcedBy.set(p.id, f);
    busy.add(p.id);
    unusual.push({ productId: p.id, name: p.name, day });
  }

  // Status targets after the last count.
  const targets = { en_rotura: [], casi_minimo: [], encima_maximo: [] };
  for (const p of dailyWithSupplier) {
    if (!pickable(p) || p.demoMin < 2 * p.step) continue;
    if (targets.en_rotura.length < TARGETS.rotura) {
      const t = roundStep(p.demoMin * 0.55, p.step);
      if (t >= p.step && t < p.demoMin && land(p, t)) {
        targets.en_rotura.push(p.id);
        busy.add(p.id);
      }
      continue;
    }
    if (targets.casi_minimo.length < TARGETS.casi) {
      const t = roundStep(p.demoMin * 1.1, p.step);
      const a = valueOn(p.id, addDays(last, -3));
      if (t >= p.demoMin && t <= p.demoMin * 1.2 && a > t && land(p, t)) {
        targets.casi_minimo.push(p.id);
        busy.add(p.id);
      }
      continue;
    }
    if (targets.encima_maximo.length < TARGETS.encima) {
      const t = roundStep(p.demoMax * 1.15, p.step);
      const prev = valueOn(p.id, addDays(last, -1));
      if (t > p.demoMax && prev && t <= prev * 2.9) {
        forcedBy.set(p.id, new Map([[last, t]]));
        targets.encima_maximo.push(p.id);
        busy.add(p.id);
      }
    }
  }

  // Second pass with the forced values.
  for (const p of products) {
    if (forcedBy.has(p.id)) sims.set(p.id, simulate(p, forcedBy.get(p.id)));
  }

  // Everything else ends "Correcto": lift a stray last value into the band in one step.
  for (const p of products) {
    if (busy.has(p.id)) continue;
    const values = sims.get(p.id).values;
    const keys = [...values.keys()];
    const lastDay = keys[keys.length - 1];
    if (!lastDay) continue;
    const q = values.get(lastDay);
    if (statusOf(q, p.demoMin, p.demoMax) === 'ok') continue;
    const prev = keys.length > 1 ? values.get(keys[keys.length - 2]) : null;
    let t = roundStep(Math.min(p.demoMax, Math.max(p.demoMin * 1.5, p.demoMin * 1.2 + p.step)), p.step);
    if (prev && t > prev * 2.9) t = roundStep(prev * 2.9, p.step);
    if (prev && t < prev / 2.9) t = roundStep(prev / 2.9 + p.step, p.step);
    values.set(lastDay, t);
  }

  /* One correction, two days back: the first send had a wrong value. */
  const correctionDay = addDays(last, -2);
  const corrP = dailyWithSupplier.find((p) => !busy.has(p.id) && valueOn(p.id, correctionDay) != null);
  let correction = null;
  if (corrP) {
    const right = sims.get(corrP.id).values.get(correctionDay);
    const wrong = roundStep(right + Math.max(2 * corrP.step, right * 0.4), corrP.step);
    correction = { productId: corrP.id, name: corrP.name, day: correctionDay, oldQty: wrong, newQty: right };
    busy.add(corrP.id);
  }

  /* Sessions. */
  const sessions = days.map((day, i) => {
    const r = rng(seedOf(`session|${day}`));
    const startMin = 20 * 60 + 50 + Math.floor(r() * 30);
    const sentMin = startMin + 25 + Math.floor(r() * 20);
    const startedAt = madridAt(day, Math.floor(startMin / 60), startMin % 60);
    const sentAt = madridAt(day, Math.floor(sentMin / 60), sentMin % 60);
    const lines = [];
    for (const p of products) {
      const q = sims.get(p.id).values.get(day);
      if (q == null) continue;
      lines.push({ productId: p.id, qty: q });
    }
    const compulsory = products
      .filter((p) => p.compulsoryDays.includes(isoWeekday(day)))
      .map((p) => p.id);
    return {
      day,
      employee: EMPLOYEES[i % EMPLOYEES.length],
      startedAt,
      sentAt,
      lines,
      compulsory,
      // The 7 days before today get a daily email log row.
      focus: day >= addDays(today, -FOCUS_DAYS),
    };
  });

  /* Today: an open count started by the Tienda account, 5 products saved. */
  const nowMs = new Date(now).getTime();
  let openStart = madridAt(today, 17, 15);
  if (openStart.getTime() > nowMs - (2 * 60 + 15) * 60000) openStart = new Date(nowMs - (2 * 60 + 15) * 60000);
  const dayStart = madridAt(today, 0, 1);
  if (openStart < dayStart) openStart = dayStart;
  const openLines = products
    .filter((p) => p.daily && !busy.has(p.id))
    .slice(0, 5)
    .map((p, i) => {
      const prev = lastValue(p.id);
      return { productId: p.id, qty: Math.max(p.step, roundStep(prev - sims.get(p.id).use * 0.4, p.step)), minute: 3 + i * 4 };
    });

  /* Statuses and unusual values, as the app will compute them. */
  const statusCounts = { en_rotura: 0, casi_minimo: 0, encima_maximo: 0, ok: 0 };
  const unusualFound = [];
  for (const p of products) {
    const values = sims.get(p.id).values;
    let prev = null;
    for (const [day, q] of values) {
      if (day > focusFrom && isUnusual(q, prev)) unusualFound.push({ name: p.name, day, q, prev });
      prev = q;
    }
    const q = [...values.values()].pop();
    if (q != null) statusCounts[statusOf(q, p.demoMin, p.demoMax)] += 1;
  }

  return {
    today,
    days,
    first,
    last,
    focusFrom,
    products,
    sims,
    supplierSettings,
    noDays,
    hechos,
    unusual,
    unusualFound,
    targets,
    correction,
    sessions,
    openStart,
    openLines,
    statusCounts,
    notes,
    supplierById,
  };
}

/* ------------------------------------------------------------------ photos */

async function findPhotos(products, key, { log, fetchImpl = globalThis.fetch }) {
  const out = new Map();
  for (const p of products) {
    if (p.img_url) continue;
    for (const [query, locale] of [[p.english, 'en-US'], [p.name, 'es-ES']]) {
      if (!query) continue;
      try {
        const url = `https://api.pexels.com/v1/search?per_page=1&locale=${locale}&query=${encodeURIComponent(query)}`;
        const res = await fetchImpl(url, { headers: { Authorization: key }, signal: AbortSignal.timeout(10000) });
        if (!res.ok) {
          log(`Pexels respondió ${res.status} para "${query}".`);
          if (res.status === 401 || res.status === 429) return out;
          continue;
        }
        const body = await res.json();
        const photo = body.photos?.[0];
        if (photo?.src?.medium) {
          out.set(p.id, { url: photo.src.medium, photographer: photo.photographer || 'Sin nombre', page: photo.url });
          break;
        }
      } catch (e) {
        log(`Pexels no ha respondido para "${query}" (${e.message}).`);
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ apply */

async function insertLines(client, sessionId, lines, at, by) {
  if (!lines.length) return;
  await client.query(
    `INSERT INTO count_lines (session_id, product_id, counted_qty, submitted_qty, counted_by, counted_at,
                              reviewed, reviewed_at, expected_qty)
     SELECT $1, x.product_id, x.qty, x.submitted, $2, $3, TRUE, $3, x.expected
     FROM unnest($4::uuid[], $5::numeric[], $6::numeric[], $7::numeric[]) AS x(product_id, qty, submitted, expected)`,
    [sessionId, by, at, lines.map((l) => l.productId), lines.map((l) => l.qty), lines.map((l) => l.submitted ?? null), lines.map((l) => l.expected ?? null)],
  );
}

async function insertMovements(client, sessionId, moves, at, by, reason) {
  if (!moves.length) return;
  await client.query(
    `INSERT INTO stock_movements (product_id, quantity, type, reason, ref_type, ref_id, occurred_at, created_by)
     SELECT x.product_id, x.quantity, 'conteo_ajuste', $1, 'count_session', $2, $3, $4
     FROM unnest($5::uuid[], $6::numeric[]) AS x(product_id, quantity)`,
    [reason, sessionId, at, by, moves.map((m) => m.productId), moves.map((m) => m.quantity)],
  );
}

function emailHtml(subject, header, rows) {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const list = rows.length
    ? `<ul>${rows.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`
    : '<p>Ningún producto en rotura.</p>';
  return `<!doctype html><html lang="es"><body style="font-family:sans-serif"><h1 style="font-size:20px">${esc(subject)}</h1><p>${esc(header)}</p>${list}<p>Datos de demostración.</p></body></html>`;
}

async function applyPlan(client, plan, state, photos) {
  const meta = {
    version: 1,
    today: plan.today,
    previous: { products: {}, suppliers: {} },
    created: { employees: [], sessions: [], hechos: [], emails: [] },
    cancelled: [],
  };

  /* Real counts in the window: cancelled while the demo is applied, restored by --remove. */
  for (const r of state.realSessions) {
    await client.query(`UPDATE count_sessions SET status = 'cancelado' WHERE id = $1`, [r.id]);
    meta.cancelled.push({ id: r.id, status: r.status });
  }

  /* Products: minimum, maximum and photo, keeping the previous values. */
  for (const p of plan.products) {
    const photo = photos.get(p.id);
    meta.previous.products[p.id] = { min: p.min, max: p.max, img: p.img_url ?? null, photoSet: Boolean(photo) };
    await client.query(
      `UPDATE products SET min_stock = $2, max_stock = $3, img_url = COALESCE($4, img_url), updated_at = now() WHERE id = $1`,
      [p.id, p.demoMin, p.demoMax, photo?.url ?? null],
    );
  }

  /* Suppliers. */
  for (const s of plan.supplierSettings) {
    const prev = plan.supplierById.get(s.id);
    meta.previous.suppliers[s.id] = {
      deliveryDays: prev.delivery_days,
      leadDays: prev.lead_days,
      cutoff: prev.cutoff_time,
      how: prev.order_method,
      minOrder: prev.min_order,
    };
    await client.query(
      `UPDATE suppliers SET delivery_days = $2::smallint[], lead_days = $3, cutoff_time = $4::time,
              order_method = $5, min_order = $6, updated_at = now()
       WHERE id = $1`,
      [s.id, s.deliveryDays, s.leadDays, s.cutoff, s.how, s.minOrder],
    );
  }

  /* Employees. */
  const employeeIds = {};
  for (const name of EMPLOYEES) {
    const found = state.employees.find((e) => norm(e.name) === norm(name));
    if (found) {
      employeeIds[name] = found.id;
      continue;
    }
    const { rows } = await client.query(`INSERT INTO employees (name) VALUES ($1) RETURNING id`, [name]);
    employeeIds[name] = rows[0].id;
    meta.created.employees.push(rows[0].id);
  }

  const shopId = state.shopUser?.id ?? null;
  const stock = new Map(plan.products.map((p) => [p.id, p.stock]));
  const productById = new Map(plan.products.map((p) => [p.id, p]));
  const correctionByDay = plan.correction ? plan.correction : null;

  /* 35 sent counts. */
  for (const s of plan.sessions) {
    const isCorrected = correctionByDay && correctionByDay.day === s.day;
    const correctedAt = isCorrected ? madridAt(addDays(s.day, 1), 9, 12) : null;
    const revision = isCorrected ? 2 : 1;
    const submittedAt = isCorrected ? correctedAt : s.sentAt;
    const emailDue = new Date(submittedAt.getTime() + 15 * 60000);
    const { rows } = await client.query(
      `INSERT INTO count_sessions (status, started_by, started_at, closed_by, closed_at, notes,
                                   counted_by_employee_id, counted_by_name, submitted_at, first_submitted_at,
                                   email_due_at, email_sent_at, email_sent_revision, revision, compulsory_product_ids)
       VALUES ('cerrado', $1, $2, $1, $3, $4, $5, $6, $7, $3, $8, $8, $9, $9, $10::uuid[])
       RETURNING id`,
      [shopId, s.startedAt, s.sentAt, DEMO_NOTE, employeeIds[s.employee], s.employee, submittedAt, emailDue, revision, s.compulsory],
    );
    const sessionId = rows[0].id;
    meta.created.sessions.push(sessionId);

    // Lines and the ledger, as closing a count does: expected = stock before, adjust to counted.
    const lines = [];
    const moves = [];
    for (const l of s.lines) {
      const sent = isCorrected && l.productId === correctionByDay.productId ? correctionByDay.oldQty : l.qty;
      const before = stock.get(l.productId);
      lines.push({ productId: l.productId, qty: l.qty, submitted: l.qty, expected: before });
      const diff = Math.round((sent - before) * 1000) / 1000;
      if (diff !== 0) moves.push({ productId: l.productId, quantity: diff });
      stock.set(l.productId, sent);
    }
    await insertLines(client, sessionId, lines, s.sentAt, shopId);
    await insertMovements(client, sessionId, moves, s.sentAt, shopId, 'Ajuste por cierre de conteo');

    if (isCorrected) {
      const c = correctionByDay;
      const other = EMPLOYEES[(EMPLOYEES.indexOf(s.employee) + 1) % EMPLOYEES.length];
      await client.query(
        `INSERT INTO count_corrections (session_id, product_id, old_qty, new_qty, employee_id, employee_name, created_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [sessionId, c.productId, c.oldQty, c.newQty, employeeIds[other], other, shopId, correctedAt],
      );
      await insertMovements(
        client, sessionId, [{ productId: c.productId, quantity: Math.round((c.newQty - c.oldQty) * 1000) / 1000 }],
        correctedAt, shopId, 'Corrección de conteo',
      );
      stock.set(c.productId, c.newQty);
    }

    // Daily email log row for the last 7 days: only logged, never sent.
    if (s.focus) {
      let rotura = 0;
      const roturaNames = [];
      const pedidos = new Set();
      for (const l of s.lines) {
        const p = productById.get(l.productId);
        const st = statusOf(l.qty, p.demoMin, p.demoMax);
        if (st === 'en_rotura') {
          rotura += 1;
          roturaNames.push(`${p.name}: ${fmt(l.qty)} ${p.unit}, mínimo ${fmt(p.demoMin)} ${p.unit}`);
        }
        if ((st === 'en_rotura' || st === 'casi_minimo') && p.supplier_id) pedidos.add(p.supplier_id);
      }
      const subject = `Conteo del ${longDay(s.day)}: ${rotura} en rotura, ${pedidos.size} ${pedidos.size === 1 ? 'pedido pendiente' : 'pedidos pendientes'}`;
      const header = `Enviado a las ${madridTime(s.sentAt)} por ${s.employee}. ${s.lines.length} ${s.lines.length === 1 ? 'producto contado' : 'productos contados'}.`;
      const html = emailHtml(subject, header, roturaNames);
      const text = [subject, header, ...roturaNames, 'Datos de demostración.'].join('\n');
      const snapshot = {
        version: 1,
        kind: 'count_summary',
        reason: 'hora',
        subject,
        recipients: state.recipients,
        builtAt: emailDue.toISOString(),
        day: s.day,
        html,
        text,
        content: { kind: 'count_summary', demo: true },
      };
      const { rows: er } = await client.query(
        `INSERT INTO email_log (session_id, kind, revision, recipients, subject, provider, status, error, snapshot, email_day, created_at)
         VALUES ($1, 'count_summary', 1, $2, $3, 'none', 'skipped', NULL, $4, $5, $6)
         RETURNING id`,
        [sessionId, state.recipients, subject, JSON.stringify(snapshot), s.day, emailDue],
      );
      meta.created.emails.push(er[0].id);
    }
  }

  /* Hecho marks: done the day before the delivery, at a plausible time. */
  const doneBy = state.adminUser;
  for (const h of plan.hechos) {
    const doneAt = madridAt(addDays(h.deliveryDate, -1), 10, 40);
    const { rows } = await client.query(
      `INSERT INTO supplier_orders_done (supplier_id, done_by, done_by_name, done_at, delivery_date)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [h.supplierId, doneBy?.id ?? null, doneBy?.full_name || 'Administrador', doneAt, h.deliveryDate],
    );
    meta.created.hechos.push(rows[0].id);
  }

  /* Today: an open count by the Tienda account, 5 products saved, not sent. */
  if (!state.hasOpenCount) {
    const { rows } = await client.query(
      `INSERT INTO count_sessions (status, started_by, started_at, notes) VALUES ('abierto', $1, $2, $3) RETURNING id`,
      [shopId, plan.openStart, DEMO_NOTE],
    );
    const openId = rows[0].id;
    meta.created.sessions.push(openId);
    for (const l of plan.openLines) {
      const at = new Date(plan.openStart.getTime() + l.minute * 60000);
      await client.query(
        `INSERT INTO count_lines (session_id, product_id, counted_qty, counted_by, counted_at, reviewed, reviewed_at)
         VALUES ($1, $2, $3, $4, $5, TRUE, $5)`,
        [openId, l.productId, l.qty, shopId, at],
      );
    }
  }

  const { rows: audit } = await client.query(
    `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
     VALUES (NULL, 'demo_semana_applied', 'count_session', NULL, $1::jsonb) RETURNING id`,
    [JSON.stringify(meta)],
  );
  return { meta, auditId: audit[0].id };
}

/* ------------------------------------------------------------------ remove */

async function removeDemo(client, demo) {
  const meta = demo.metadata || {};
  const { rows: marked } = await client.query(`SELECT id FROM count_sessions WHERE notes = $1`, [DEMO_NOTE]);
  const sessions = [...new Set([...(meta.created?.sessions || []), ...marked.map((r) => r.id)])];
  const counts = {};
  const del = async (label, sql, params) => {
    const res = await client.query(sql, params);
    counts[label] = (counts[label] || 0) + res.rowCount;
  };
  await del('email_log', `DELETE FROM email_log WHERE id = ANY($1::uuid[]) OR session_id = ANY($2::uuid[])`, [meta.created?.emails || [], sessions]);
  await del('count_corrections', `DELETE FROM count_corrections WHERE session_id = ANY($1::uuid[])`, [sessions]);
  await del('count_discarded_corrections', `DELETE FROM count_discarded_corrections WHERE session_id = ANY($1::uuid[])`, [sessions]);
  await del('stock_movements', `DELETE FROM stock_movements WHERE ref_type = 'count_session' AND ref_id = ANY($1::uuid[])`, [sessions]);
  await del('notifications', `DELETE FROM notifications WHERE session_id = ANY($1::uuid[])`, [sessions]);
  await del('count_lines', `DELETE FROM count_lines WHERE session_id = ANY($1::uuid[])`, [sessions]);
  await del('count_sessions', `DELETE FROM count_sessions WHERE id = ANY($1::uuid[])`, [sessions]);
  await del('supplier_orders_done', `DELETE FROM supplier_orders_done WHERE id = ANY($1::uuid[])`, [meta.created?.hechos || []]);
  await del(
    'employees',
    `DELETE FROM employees e WHERE e.id = ANY($1::uuid[])
       AND NOT EXISTS (SELECT 1 FROM count_sessions s WHERE s.counted_by_employee_id = e.id)
       AND NOT EXISTS (SELECT 1 FROM count_corrections c WHERE c.employee_id = e.id)`,
    [meta.created?.employees || []],
  );
  for (const c of meta.cancelled || []) {
    await del('count_sessions (restaurados)', `UPDATE count_sessions SET status = $2 WHERE id = $1 AND status = 'cancelado'`, [c.id, c.status || 'cerrado']);
  }
  let products = 0;
  for (const [id, prev] of Object.entries(meta.previous?.products || {})) {
    const res = await client.query(
      `UPDATE products SET min_stock = $2, max_stock = $3,
              img_url = CASE WHEN $5 THEN $4 ELSE img_url END, updated_at = now()
       WHERE id = $1`,
      [id, prev.min ?? 0, prev.max, prev.img, prev.photoSet === true],
    );
    products += res.rowCount;
  }
  counts['products (restaurados)'] = products;
  let suppliers = 0;
  for (const [id, prev] of Object.entries(meta.previous?.suppliers || {})) {
    const res = await client.query(
      `UPDATE suppliers SET delivery_days = $2::smallint[], lead_days = $3, cutoff_time = $4::time,
              order_method = $5, min_order = $6, updated_at = now()
       WHERE id = $1`,
      [id, prev.deliveryDays || [], prev.leadDays ?? 1, prev.cutoff || '12:00', prev.how ?? null, prev.minOrder ?? null],
    );
    suppliers += res.rowCount;
  }
  counts['suppliers (restaurados)'] = suppliers;
  await client.query(
    `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
     VALUES (NULL, 'demo_semana_removed', 'count_session', NULL, $1::jsonb)`,
    [JSON.stringify({ appliedId: demo.id, counts })],
  );
  return counts;
}

/* ------------------------------------------------------------------ entry point */

/**
 * @param {import('pg').Pool} pool
 * @param {{ apply?: boolean, remove?: boolean, now?: Date, pexelsKey?: string|null,
 *           dbLabel?: string, log?: (s: string) => void, fetchImpl?: typeof fetch }} opts
 */
export async function runDemoSemana(pool, opts = {}) {
  const { apply = false, remove = false, now = new Date(), pexelsKey = null, dbLabel = '(desconocida)', log = console.log, fetchImpl } = opts;
  log(`Base de datos: ${dbLabel}`);
  const demo = await activeDemo(pool);

  if (remove) {
    if (!demo) {
      log('No hay datos de demostración aplicados. Nada que quitar.');
      return { removed: false };
    }
    const meta = demo.metadata || {};
    log(`Demo aplicada el ${madridDayKey(demo.created_at)}.`);
    log(`Se borrarán: ${meta.created?.sessions?.length || 0} conteos (con sus líneas, correcciones y movimientos), ` +
      `${meta.created?.emails?.length || 0} filas de email, ${meta.created?.hechos?.length || 0} marcas Hecho, ` +
      `${meta.created?.employees?.length || 0} empleados creados por la demo.`);
    if (meta.cancelled?.length) log(`Se devolverán a cerrado: ${meta.cancelled.length} conteos reales cancelados por la demo.`);
    log(`Se restaurarán: mínimo, máximo y foto de ${Object.keys(meta.previous?.products || {}).length} productos, ` +
      `y los ajustes de ${Object.keys(meta.previous?.suppliers || {}).length} proveedores.`);
    if (!apply) {
      log('');
      log('Simulación: no se ha borrado nada. Para borrar: node scripts/demo-semana.mjs --remove --apply');
      return { removed: false, demoId: demo.id };
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const counts = await removeDemo(client, demo);
      await client.query('COMMIT');
      log('');
      for (const [k, v] of Object.entries(counts)) log(`${k}: ${v}`);
      log('Demo quitada.');
      return { removed: true, counts };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  if (demo) {
    log(`Ya hay una demo aplicada (${madridDayKey(demo.created_at)}). Quítala antes con --remove --apply.`);
    return { applied: false, alreadyApplied: true };
  }

  const state = await readState(pool, now);
  const plan = buildPlan(state, now);
  const linesTotal = plan.sessions.reduce((n, s) => n + s.lines.length, 0) + (state.hasOpenCount ? 0 : plan.openLines.length);
  const name = (id) => plan.products.find((p) => p.id === id)?.name;

  log(`Hoy: ${plan.today}. Conteos del ${plan.first} al ${plan.last} (${DAYS}), foco en los últimos ${FOCUS_DAYS} días.`);
  log('');
  log('Filas por tabla:');
  log(`- products: mínimo y máximo en ${plan.products.length}`);
  log(`- suppliers: ajustes de pedido en ${plan.supplierSettings.length} (sin días de reparto: ${plan.noDays.map((id) => plan.supplierById.get(id).name).join(', ') || 'ninguno'})`);
  log(`- employees: ${EMPLOYEES.filter((n) => !state.employees.some((e) => norm(e.name) === norm(n))).length} nuevos (${EMPLOYEES.join(', ')})`);
  log(`- count_sessions: ${DAYS} enviados${state.hasOpenCount ? '' : ' y 1 abierto hoy'}; ${state.realSessions.length} reales pasan a cancelado`);
  log(`- count_lines: ${linesTotal}`);
  log(`- count_corrections: ${plan.correction ? 1 : 0}`);
  log(`- stock_movements: hasta ${linesTotal + (plan.correction ? 1 : 0)} (ajustes de conteo)`);
  log(`- supplier_orders_done: ${plan.hechos.length}`);
  log(`- email_log: ${plan.sessions.filter((s) => s.focus).length} (solo registrado)`);
  log(`- photos: ${pexelsKey ? `se buscarán en Pexels para ${plan.products.filter((p) => !p.img_url).length} productos sin foto` : 'sin PEXELS_API_KEY, no se añaden fotos'}`);
  log('');
  const sc = plan.statusCounts;
  log(`Después del último conteo: ${sc.en_rotura} en rotura, ${sc.casi_minimo} casi en el mínimo, ${sc.encima_maximo} por encima del máximo, ${sc.ok} correctos.`);
  log(`Valores inusuales en los últimos 7 días: ${plan.unusualFound.length} (${plan.unusualFound.map((u) => `${u.name}, ${u.day}: de ${fmt(u.prev)} a ${fmt(u.q)}`).join('; ') || 'ninguno'}).`);
  if (plan.correction) {
    const c = plan.correction;
    log(`Corrección: ${c.name}, conteo del ${c.day}: de ${fmt(c.oldQty)} a ${fmt(c.newQty)}.`);
  }
  for (const h of plan.hechos) {
    log(`Hecho: ${plan.supplierById.get(h.supplierId).name}, entrega el ${h.deliveryDate}${h.rise ? '' : ' (no sube nada)'}.`);
  }
  if (state.realSessions.length) {
    log(`Conteos reales cerrados desde el ${plan.first} (se cancelan con --apply y vuelven con --remove --apply): ${state.realSessions.length}`);
    for (const r of state.realSessions) {
      log(`- ${madridDayKey(r.at)} ${madridTime(r.at)}, ${r.counted_by_name || 'Sin nombre'}, ${r.products} ${r.products === 1 ? 'producto' : 'productos'}`);
    }
  } else {
    log(`Conteos reales cerrados desde el ${plan.first}: ninguno.`);
  }
  if (state.hasOpenCount) log('Ya hay un conteo abierto (real): se deja como está y no se crea el de hoy.');
  else log(`Hoy: conteo abierto a las ${madridTime(plan.openStart)} por ${state.shopUser?.full_name || 'Sin nombre'}, ${plan.openLines.length} productos guardados.`);
  if (!state.shopUser) log('ATENCIÓN: no hay cuenta Tienda activa; los conteos quedan sin usuario.');
  log('');
  log('Muestra (últimos 7 días):');
  const sample = [
    ...plan.targets.en_rotura.slice(0, 2),
    ...plan.targets.casi_minimo.slice(0, 1),
    ...plan.targets.encima_maximo.slice(0, 1),
    ...plan.products.filter((p) => p.daily && !plan.targets.en_rotura.includes(p.id)).map((p) => p.id),
  ].filter((id, i, a) => a.indexOf(id) === i).slice(0, 5);
  for (const id of sample) {
    const p = plan.products.find((x) => x.id === id);
    const vals = plan.days.slice(-FOCUS_DAYS).map((d) => plan.sims.get(id).values.get(d)).filter((v) => v != null).map(fmt);
    log(`- ${name(id)} (mínimo ${fmt(p.demoMin)}, máximo ${fmt(p.demoMax)} ${p.unit}): ${vals.join(', ')}`);
  }
  if (plan.notes.length) {
    log('');
    log('Notas:');
    for (const n of plan.notes) log(`- ${n}`);
  }

  if (!apply) {
    log('');
    log('Simulación: no se ha escrito nada. Para aplicar: node scripts/demo-semana.mjs --apply');
    return { applied: false, plan };
  }

  const photos = pexelsKey ? await findPhotos(plan.products, pexelsKey, { log, fetchImpl }) : new Map();
  const client = await pool.connect();
  let result;
  try {
    await client.query('BEGIN');
    result = await applyPlan(client, plan, state, photos);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
  log('');
  log('Aplicado.');
  if (photos.size) {
    log('');
    log(`Fotos de Pexels (${photos.size}), créditos:`);
    for (const [id, ph] of photos) log(`- ${name(id)}: foto de ${ph.photographer} en Pexels (${ph.page})`);
  }
  return { applied: true, plan, auditId: result.auditId, photos: photos.size };
}

async function main() {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const { default: dotenv } = await import('dotenv');
  dotenv.config({ path: path.join(root, 'backend', '.env') });
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL es obligatorio');
    process.exit(1);
  }
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url });
  try {
    await runDemoSemana(pool, {
      apply: process.argv.includes('--apply'),
      remove: process.argv.includes('--remove'),
      pexelsKey: process.env.PEXELS_API_KEY || null,
      dbLabel: dbHost(url),
    });
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
