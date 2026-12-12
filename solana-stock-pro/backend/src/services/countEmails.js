/**
 * Daily email processing (called by the cron Worker every 5 minutes, all day).
 * When each email is due lives in dailyEmailSchedule.js; content and rendering in dailyEmail.js.
 * Every email built (sent, only logged with delivery off, or failed) stores a snapshot
 * with its email_log row.
 */
import { pool } from '../db.js';
import { isEmailDeliveryEnabled, sendMail } from './mail.js';
import {
  countEmailDueAt,
  currentSlot,
  defaultSlots,
  isNoCountAtSlot,
  madridDayKey,
  normaliseSlots,
  slotSends,
} from './dailyEmailSchedule.js';
import {
  SNAPSHOT_VERSION,
  buildCountEmailContent,
  buildNoCountContent,
  renderCountEmail,
  renderNoCountEmail,
} from './dailyEmail.js';

/** Counts older than this are never emailed late (e.g. after the switch was off for days). */
const MAX_AGE_HOURS = 36;

/** Daily email settings: switch, recipients (notify_emails) and send times per weekday (slots). */
export async function loadDailyEmailSettings(client = pool) {
  const { rows } = await client.query(
    `SELECT notify_emails, daily_email_enabled, daily_email_slots FROM app_settings WHERE id = 1`,
  );
  const row = rows[0] || {};
  return {
    enabled: row.daily_email_enabled !== false,
    recipients: (row.notify_emails || []).map((e) => String(e).trim().toLowerCase()).filter(Boolean),
    slots: normaliseSlots(row.daily_email_slots) || defaultSlots(),
  };
}

/** Recipients of the daily email (the list in Ajustes, Email diario). */
export async function recipientEmails(client = pool) {
  return (await loadDailyEmailSettings(client)).recipients;
}

/**
 * Deliver (or only log) one built email and store its snapshot.
 * @returns {Promise<{ ok: boolean, status: string, error?: string }>}
 */
async function deliverAndLog({ to, rendered, content, reason, sessionId, revision, day, now, slotAt = null }) {
  const deliveryOn = isEmailDeliveryEnabled();
  let send;
  if (to.length === 0) {
    send = { ok: true, provider: 'none', skipped: true, error: 'Sin destinatarios' };
  } else if (!deliveryOn) {
    console.info('Email no enviado (envío desactivado)', `Para: ${to.join(', ')}`, `| ${rendered.subject}`);
    send = { ok: true, provider: 'none', skipped: true, error: null };
  } else {
    send = await sendMail({ to, subject: rendered.subject, text: rendered.text, html: rendered.html });
  }
  const status = !send.ok ? 'failed' : send.skipped || !deliveryOn ? 'skipped' : 'sent';

  const snapshot = {
    version: SNAPSHOT_VERSION,
    kind: content.kind,
    reason,
    subject: rendered.subject,
    recipients: to,
    builtAt: new Date(now).toISOString(),
    day,
    html: rendered.html,
    text: rendered.text,
    content,
  };

  await pool.query(
    `INSERT INTO email_log (session_id, kind, revision, recipients, subject, provider,
                            provider_message_id, status, error, snapshot, email_day, slot_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [
      sessionId,
      content.kind,
      revision,
      to,
      rendered.subject,
      send.provider || 'none',
      send.messageId || null,
      status,
      send.error || null,
      JSON.stringify(snapshot),
      day,
      slotAt ? new Date(slotAt).toISOString() : null,
    ],
  );
  return { ok: send.ok, status, error: send.error };
}

async function markProcessed(sessionId, now) {
  await pool.query(
    `UPDATE count_sessions SET email_sent_at = $1, email_sent_revision = revision WHERE id = $2`,
    [new Date(now).toISOString(), sessionId],
  );
}

/** One cron call at a time: the slot rules read the log, then write to it. */
const EMAIL_LOCK_KEY = 4_221_035;

/**
 * Send what is due at `now`: the current send time (slot), late counts and corrections.
 * Idempotent: a slot is never emailed twice (unique `email_log.slot_at`), and a count's own
 * email marks it processed. `processed` counts the emails with a count (not "no count" or
 * "Sin cambios").
 * @param {{ now?: Date }} [opts]
 */
export async function processDueCountEmails(opts = {}) {
  const now = opts.now || new Date();
  const settings = await loadDailyEmailSettings();
  if (!settings.enabled) {
    return { processed: 0, results: [{ skipped: true, reason: 'Email diario desactivado' }] };
  }
  const lock = await pool.connect();
  try {
    const { rows } = await lock.query('SELECT pg_try_advisory_lock($1) AS ok', [EMAIL_LOCK_KEY]);
    if (!rows[0].ok) return { processed: 0, results: [{ skipped: true, reason: 'En curso' }] };
    try {
      const results = [];
      const slot = await processSlot({ settings, now });
      if (slot) results.push(slot);
      results.push(...(await processOwnEmails({ settings, now })));
      return { processed: results.filter((r) => r.ok && r.withCount).length, results };
    } finally {
      await lock.query('SELECT pg_advisory_unlock($1)', [EMAIL_LOCK_KEY]);
    }
  } finally {
    lock.release();
  }
}

/** Late counts (sent after the day's last slot) and corrections: 15 minutes later, their own email. */
async function processOwnEmails({ settings, now }) {
  const to = settings.recipients;
  const results = [];
  // Only sent counts (submitted, with email_due_at set on send; midday counts have none);
  // closed-without-sending and abandoned counts never email.
  const { rows: pending } = await pool.query(
    `SELECT cs.id, cs.revision, cs.started_at, cs.email_sent_revision, cs.submitted_at,
            EXISTS (SELECT 1 FROM email_log el
                    WHERE el.session_id = cs.id AND el.status IN ('sent', 'skipped')
                      AND el.revision < cs.revision) AS emailed_before
     FROM count_sessions cs
     WHERE cs.status = 'cerrado'
       AND cs.submitted_at IS NOT NULL
       AND cs.email_due_at IS NOT NULL
       AND (cs.email_sent_revision IS NULL OR cs.email_sent_revision < cs.revision)
       AND cs.submitted_at <= $1
       AND cs.submitted_at > $1::timestamptz - make_interval(hours => $2::int)
     ORDER BY cs.submitted_at ASC`,
    [now.toISOString(), MAX_AGE_HOURS],
  );
  for (const row of pending) {
    const correction =
      (row.email_sent_revision != null && Number(row.email_sent_revision) < Number(row.revision)) ||
      row.emailed_before;
    const { dueAt, reason } = countEmailDueAt(settings, {
      startedAt: row.started_at,
      submittedAt: row.submitted_at,
      correction,
    });
    if (!dueAt || now.getTime() < dueAt.getTime()) continue;
    const content = await buildCountEmailContent(row.id, { correction, now });
    const rendered = renderCountEmail(content);
    const out = await deliverAndLog({
      to,
      rendered,
      content,
      reason,
      sessionId: row.id,
      revision: row.revision,
      day: madridDayKey(row.started_at),
      now,
    });
    if (!out.ok) {
      results.push({ sessionId: row.id, ok: false, error: out.error });
      break;
    }
    await markProcessed(row.id, now);
    results.push({ sessionId: row.id, ok: true, withCount: true, subject: rendered.subject, skipped: out.status === 'skipped' });
  }
  return results;
}

/** Already handled: an email for this slot, or (before migration 035) the day's single email. */
async function slotHandled(slot) {
  const { rows } = await pool.query(
    `SELECT 1 FROM email_log
     WHERE status <> 'failed'
       AND (slot_at = $1
            OR (slot_at IS NULL AND email_day = $2::date AND created_at >= $1
                AND jsonb_extract_path_text(snapshot, 'reason') IN ('a_la_hora', 'sin_conteo')))
     LIMIT 1`,
    [slot.slotAt.toISOString(), slot.day],
  );
  return rows.length > 0;
}

/**
 * The current slot: the "no count" email at the day's last slot when the night count is missing;
 * otherwise the latest sent count, or "Sin cambios" when nothing changed since that day's
 * previous email (the first slot of the day always sends).
 */
async function processSlot({ settings, now }) {
  const slot = currentSlot(settings.slots, now);
  if (!slot || (await slotHandled(slot))) return null;
  const to = settings.recipients;

  if (slot.isLast) {
    const { rows: closedThatDay } = await pool.query(
      `SELECT submitted_at AS "submittedAt", turno
       FROM count_sessions
       WHERE status = 'cerrado' AND submitted_at IS NOT NULL
         AND (started_at AT TIME ZONE 'Europe/Madrid')::date = $1::date`,
      [slot.day],
    );
    if (isNoCountAtSlot(slot.slotAt, closedThatDay)) {
      const content = await buildNoCountContent(slot.slotAt);
      const rendered = renderNoCountEmail(content);
      try {
        const out = await deliverAndLog({
          to,
          rendered,
          content,
          reason: 'sin_conteo',
          sessionId: null,
          revision: null,
          day: slot.day,
          now,
          slotAt: slot.slotAt,
        });
        return { noCount: true, ok: out.ok, skipped: out.status === 'skipped', error: out.error };
      } catch (e) {
        if (e?.code === '23505') return null;
        throw e;
      }
    }
  }

  // The latest sent count at the slot, of either turn.
  const { rows: latestRows } = await pool.query(
    `SELECT id, revision, started_at FROM count_sessions
     WHERE status = 'cerrado' AND submitted_at IS NOT NULL AND submitted_at <= $1
     ORDER BY started_at DESC, submitted_at DESC
     LIMIT 1`,
    [slot.slotAt.toISOString()],
  );
  const latest = latestRows[0] || null;
  // What the previous email of that day carried (a slot, a late count or a correction).
  const { rows: prevRows } = await pool.query(
    `SELECT session_id AS "sessionId", revision FROM email_log
     WHERE email_day = $1::date AND session_id IS NOT NULL AND status IN ('sent', 'skipped', 'unchanged')
     ORDER BY created_at DESC
     LIMIT 1`,
    [slot.day],
  );
  const previous = prevRows[0] || null;

  try {
    if (!slotSends({ isFirst: slot.isFirst, latest, previous })) {
      await logUnchanged({ slot, latest, now });
      return { unchanged: true, ok: true };
    }
    const content = await buildCountEmailContent(latest.id, { correction: false, now });
    const rendered = renderCountEmail(content);
    const out = await deliverAndLog({
      to,
      rendered,
      content,
      reason: 'hora',
      sessionId: latest.id,
      revision: latest.revision,
      day: slot.day,
      now,
      slotAt: slot.slotAt,
    });
    if (out.ok) await markProcessed(latest.id, now);
    return { sessionId: latest.id, ok: out.ok, withCount: out.ok, subject: rendered.subject, skipped: out.status === 'skipped', error: out.error };
  } catch (e) {
    // Another call logged this slot first: nothing more to do.
    if (e?.code === '23505') return null;
    throw e;
  }
}

/** "Sin cambios": nothing new since that day's previous email; listed in Últimos envíos. */
async function logUnchanged({ slot, latest, now }) {
  const snapshot = { version: SNAPSHOT_VERSION, reason: 'sin_cambios', builtAt: new Date(now).toISOString(), day: slot.day, recipients: [] };
  await pool.query(
    `INSERT INTO email_log (session_id, kind, revision, recipients, subject, provider, status, snapshot, email_day, slot_at)
     VALUES ($1, 'count_summary', $2, '{}', 'Sin cambios', 'none', 'unchanged', $3, $4, $5)`,
    [latest?.id ?? null, latest?.revision ?? null, JSON.stringify(snapshot), slot.day, slot.slotAt.toISOString()],
  );
}

/** Admin preview: the daily email for the latest closed count, as it would be built now. */
export async function previewLatestCountEmails() {
  const settings = await loadDailyEmailSettings();
  const { rows } = await pool.query(
    `SELECT id FROM count_sessions WHERE status = 'cerrado'
     ORDER BY COALESCE(submitted_at, closed_at, started_at) DESC LIMIT 1`,
  );
  const base = {
    sendingEnabled: isEmailDeliveryEnabled(),
    note: 'Los emails están desactivados; esto es lo que se enviaría',
    recipients: settings.recipients,
  };
  if (!rows[0]) return { ...base, session: null, email: null };
  const content = await buildCountEmailContent(rows[0].id);
  const rendered = renderCountEmail(content);
  return {
    ...base,
    session: { id: rows[0].id, countedByName: content.countedBy, submittedAt: content.submittedAt },
    email: rendered,
  };
}

/** Latest built emails for Ajustes, Email diario, Últimos envíos. */
export async function listRecentEmails(limit = 10) {
  const { rows } = await pool.query(
    `SELECT id, kind, status, recipients, subject, created_at,
            to_char(email_day, 'YYYY-MM-DD') AS day,
            jsonb_extract_path_text(snapshot, 'reason') AS reason,
            jsonb_extract_path_text(snapshot, 'builtAt') AS built_at
     FROM email_log
     WHERE snapshot IS NOT NULL
     ORDER BY created_at DESC
     LIMIT $1`,
    [limit],
  );
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    status: r.status,
    reason: r.reason,
    recipients: r.recipients || [],
    subject: r.subject,
    createdAt: r.created_at,
    builtAt: r.built_at || new Date(r.created_at).toISOString(),
    day: r.day || null,
  }));
}

/** One stored snapshot, exactly as built. */
export async function getEmailSnapshot(id) {
  const { rows } = await pool.query(
    `SELECT id, status, created_at, snapshot FROM email_log WHERE id = $1 AND snapshot IS NOT NULL`,
    [id],
  );
  if (!rows[0]) return null;
  return { id: rows[0].id, status: rows[0].status, createdAt: rows[0].created_at, snapshot: rows[0].snapshot };
}
