import { pool } from '../db.js';

const MADRID = 'Europe/Madrid';

export async function noteLowStock(client, productId) {
  const { rows } = await client.query(
    `SELECT p.name, p.min_stock::float8 AS min_stock, COALESCE(ps.quantity, 0)::float8 AS quantity
     FROM products p
     LEFT JOIN product_stock ps ON ps.product_id = p.id
     WHERE p.id = $1`,
    [productId],
  );
  const row = rows[0];
  if (!row) return;
  const qty = Number(row.quantity);
  const min = Number(row.min_stock ?? 0);
  const sinStock = qty <= 0;
  const halfMin = min > 0 && qty < min * 0.5;
  if (!sinStock && !halfMin) return;

  const { rows: existing } = await client.query(
    `SELECT id FROM notifications
     WHERE kind = 'low_stock' AND product_id = $1 AND read_at IS NULL
     LIMIT 1`,
    [productId],
  );
  if (existing[0]) return;

  const title = sinStock ? `${row.name} sin stock` : `${row.name} por debajo de la mitad del mínimo`;
  const body = sinStock
    ? `${row.name} se ha quedado sin stock.`
    : `${row.name} está en ${qty}, por debajo de la mitad de su mínimo (${min}).`;
  await client.query(
    `INSERT INTO notifications (kind, product_id, title, body) VALUES ('low_stock', $1, $2, $3)`,
    [productId, title, body],
  );
}

export async function noteCountClosed(client, sessionId, adjustmentCount) {
  await client.query(
    `INSERT INTO notifications (kind, session_id, title, body)
     VALUES ('count_closed', $1, 'Conteo cerrado', $2)`,
    [sessionId, `Se cerró un conteo con ${adjustmentCount} ajustes de stock.`],
  );
}

/** Active admins who opted into alerts (`receives_alerts`). notify_emails settings are unused. */
async function recipientEmails() {
  const { rows } = await pool.query(
    `SELECT email FROM users
     WHERE role = 'admin' AND is_active = TRUE AND receives_alerts = TRUE
     ORDER BY email ASC`,
  );
  return rows.map((row) => String(row.email).trim().toLowerCase()).filter(Boolean);
}

/** Madrid calendar weekday 0=Sun … 6=Sat — weekly full summary is always Sunday. */
export function isMadridSummarySunday(at = new Date()) {
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: MADRID,
    weekday: 'short',
  }).format(at);
  return weekday === 'Sun';
}

async function sendMail({ to, subject, text }) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!key || !from || to.length === 0) return false;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from, to, subject, text }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error('No se pudo enviar el correo', res.status, detail.slice(0, 300));
    return false;
  }
  return true;
}

/** One email per closed count, and at most one low-stock digest per Madrid day. */
export async function deliverPendingEmails() {
  const to = await recipientEmails();
  if (to.length === 0 || !process.env.RESEND_API_KEY || !process.env.MAIL_FROM) return;

  const { rows: counts } = await pool.query(
    `SELECT n.id, n.body
     FROM notifications n
     LEFT JOIN count_sessions cs ON cs.id = n.session_id
     WHERE n.kind = 'count_closed' AND n.emailed_at IS NULL
       AND (cs.email_due_at IS NULL OR cs.email_due_at <= now())
     ORDER BY n.created_at ASC`,
  );
  for (const row of counts) {
    const ok = await sendMail({ to, subject: 'Conteo cerrado', text: row.body });
    if (!ok) break;
    await pool.query(`UPDATE notifications SET emailed_at = now() WHERE id = $1`, [row.id]);
  }

  const { rows: sentToday } = await pool.query(
    `SELECT 1 FROM notifications
     WHERE kind = 'low_stock' AND emailed_at IS NOT NULL
       AND (emailed_at AT TIME ZONE $1)::date = (now() AT TIME ZONE $1)::date
     LIMIT 1`,
    [MADRID],
  );
  if (sentToday[0]) return;

  const { rows: lows } = await pool.query(
    `SELECT id, body FROM notifications
     WHERE kind = 'low_stock' AND emailed_at IS NULL
     ORDER BY created_at ASC`,
  );
  if (!lows.length) return;
  const text = lows.map((row) => `• ${row.body}`).join('\n');
  const ok = await sendMail({
    to,
    subject: 'Stock bajo',
    text: `Productos muy bajos o sin stock:\n\n${text}`,
  });
  if (!ok) return;
  await pool.query(`UPDATE notifications SET emailed_at = now() WHERE id = ANY($1::uuid[])`, [
    lows.map((row) => row.id),
  ]);
}
