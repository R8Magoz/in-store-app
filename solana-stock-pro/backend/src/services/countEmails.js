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
  defaultTimes,
  isNoCountEmailDue,
  madridDayKey,
  normaliseTimes,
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

/** Daily email settings: switch, recipients (notify_emails) and send times. */
export async function loadDailyEmailSettings(client = pool) {
  const { rows } = await client.query(
    `SELECT notify_emails, daily_email_enabled, daily_email_times FROM app_settings WHERE id = 1`,
  );
  const row = rows[0] || {};
  return {
    enabled: row.daily_email_enabled !== false,
    recipients: (row.notify_emails || []).map((e) => String(e).trim().toLowerCase()).filter(Boolean),
    times: normaliseTimes(row.daily_email_times) || defaultTimes(),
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
async function deliverAndLog({ to, rendered, content, reason, sessionId, revision, day, now }) {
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
                            provider_message_id, status, error, snapshot, email_day)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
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

/**
 * Send what is due at `now`: count emails (at the day's time, late, or corrections)
 * and at most one "no count" email per day. Idempotent. `processed` counts count emails;
 * a "no count" email is reported in `results` with `noCount: true`.
 * @param {{ now?: Date }} [opts]
 */
export async function processDueCountEmails(opts = {}) {
  const now = opts.now || new Date();
  const settings = await loadDailyEmailSettings();
  if (!settings.enabled) {
    return { processed: 0, results: [{ skipped: true, reason: 'Email diario desactivado' }] };
  }
  const to = settings.recipients;
  const results = [];

  // Only sent counts (submitted, with email_due_at set on send); closed-without-sending
  // and abandoned counts never email.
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

  const due = [];
  for (const row of pending) {
    const correction =
      (row.email_sent_revision != null && Number(row.email_sent_revision) < Number(row.revision)) ||
      row.emailed_before;
    const session = { startedAt: row.started_at, submittedAt: row.submitted_at, correction };
    const { dueAt, reason } = countEmailDueAt(settings, session);
    if (dueAt && now.getTime() >= dueAt.getTime()) {
      due.push({ row, correction, reason, day: madridDayKey(row.started_at) });
    }
  }

  // Several counts sent before the same day's time: one email, with the latest count.
  const latestOnTime = new Map();
  for (const d of due) {
    if (d.reason === 'a_la_hora') latestOnTime.set(d.day, d.row.id);
  }

  for (const d of due) {
    if (d.reason === 'a_la_hora' && latestOnTime.get(d.day) !== d.row.id) {
      await markProcessed(d.row.id, now);
      results.push({ sessionId: d.row.id, ok: true, superseded: true });
      continue;
    }
    const content = await buildCountEmailContent(d.row.id, { correction: d.correction, now });
    const rendered = renderCountEmail(content);
    const out = await deliverAndLog({
      to,
      rendered,
      content,
      reason: d.reason,
      sessionId: d.row.id,
      revision: d.row.revision,
      day: d.day,
      now,
    });
    if (!out.ok) {
      results.push({ sessionId: d.row.id, ok: false, error: out.error });
      break;
    }
    await markProcessed(d.row.id, now);
    results.push({ sessionId: d.row.id, ok: true, subject: rendered.subject, skipped: out.status === 'skipped' });
  }

  const noCount = await processNoCountEmail({ settings, now });
  if (noCount) results.push(noCount);

  return { processed: results.filter((r) => r.ok && !r.superseded && !r.noCount).length, results };
}

/** At most one "Hoy no se ha enviado el conteo" email per Madrid day. */
async function processNoCountEmail({ settings, now }) {
  const day = madridDayKey(now);
  // On a two-count day only the night count stops this email: a midday count does not.
  const { rows: closedToday } = await pool.query(
    `SELECT submitted_at AS "submittedAt"
     FROM count_sessions
     WHERE status = 'cerrado' AND submitted_at IS NOT NULL
       AND turno IS DISTINCT FROM 'mediodia'
       AND (started_at AT TIME ZONE 'Europe/Madrid')::date = $1::date`,
    [day],
  );
  // Any email already built for today (a "no count" email, or a count email) means
  // a count was there: a later correction moves submitted_at past the time, but it
  // must not trigger the "no count" email.
  const { rows: logged } = await pool.query(
    `SELECT 1 FROM email_log WHERE email_day = $1::date AND status <> 'failed' LIMIT 1`,
    [day],
  );
  if (!isNoCountEmailDue(settings, { now, closedToday, alreadyLogged: logged.length > 0 })) {
    return null;
  }
  const content = await buildNoCountContent(now);
  const rendered = renderNoCountEmail(content);
  try {
    const out = await deliverAndLog({
      to: settings.recipients,
      rendered,
      content,
      reason: 'sin_conteo',
      sessionId: null,
      revision: null,
      day,
      now,
    });
    return { noCount: true, ok: out.ok, skipped: out.status === 'skipped', error: out.error };
  } catch (e) {
    // Two cron calls at once: the unique index keeps one row per day.
    if (e?.code === '23505') return null;
    throw e;
  }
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
