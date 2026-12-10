/**
 * Outbound mail. Prefer Resend SDK when RESEND_API_KEY is set.
 * Tests / dry runs: MAIL_PROVIDER=mock (or missing key) records sends in-memory and never hits the network.
 *
 * EMAIL_SENDING_ENABLED defaults to false. When false, or when RESEND_API_KEY / MAIL_FROM
 * are missing (and not in explicit mock mode), callers should skip the provider and mark
 * the email processed — see isEmailDeliveryEnabled().
 */
import { Resend } from 'resend';
import { config } from '../config.js';

/** @type {{ to: string[], subject: string, text: string, html?: string, at: Date }[]} */
const mockSent = [];

export function resetMockMailbox() {
  mockSent.length = 0;
}

export function getMockMailbox() {
  return [...mockSent];
}

export function mailProviderName() {
  if (process.env.MAIL_PROVIDER === 'mock') return 'mock';
  if (process.env.MAIL_PROVIDER === 'resend' || process.env.RESEND_API_KEY) return 'resend';
  return 'mock';
}

/**
 * Whether processDueCountEmails may call a provider (Resend or in-memory mock).
 * - EMAIL_SENDING_ENABLED must be exactly "true"
 * - MAIL_PROVIDER=mock allows tests without Resend credentials
 * - otherwise RESEND_API_KEY + MAIL_FROM are required
 */
export function isEmailDeliveryEnabled() {
  // Read env at call time so tests can flip the flag without restarting.
  if (process.env.EMAIL_SENDING_ENABLED !== 'true') return false;
  if (process.env.MAIL_PROVIDER === 'mock') return true;
  const from = process.env.MAIL_FROM || config.mailFrom || null;
  return Boolean(process.env.RESEND_API_KEY && from);
}

/**
 * @param {{ to: string[], subject: string, text: string, html?: string }} payload
 * @returns {Promise<{ ok: boolean, provider: string, messageId?: string, error?: string, skipped?: boolean }>}
 */
export async function sendMail(payload) {
  const to = (payload.to || []).map((e) => String(e).trim().toLowerCase()).filter(Boolean);
  const subject = String(payload.subject || '').trim();
  const text = String(payload.text || '');
  const html = payload.html ? String(payload.html) : undefined;
  if (!to.length || !subject) {
    return { ok: false, provider: mailProviderName(), error: 'Destinatarios o asunto vacíos' };
  }

  if (!isEmailDeliveryEnabled()) {
    console.info(
      'Email no enviado (envío desactivado)',
      `Para: ${to.join(', ')}`,
      `| ${subject}`,
    );
    return {
      ok: true,
      provider: 'none',
      skipped: true,
      messageId: undefined,
    };
  }

  const provider = mailProviderName();
  const from = process.env.MAIL_FROM || config.mailFrom || null;

  if (provider === 'mock' || !process.env.RESEND_API_KEY || !from) {
    // Never call Resend without key/from — tests and staging without mail stay quiet.
    mockSent.push({ to, subject, text, html, at: new Date() });
    console.info('[mail:mock]', subject, '→', to.join(', '));
    return {
      ok: true,
      provider: 'mock',
      messageId: `mock-${mockSent.length}`,
      skipped: !process.env.RESEND_API_KEY || !from,
    };
  }

  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({
      from,
      to,
      subject,
      text,
      html,
    });
    if (error) {
      console.error('No se pudo enviar el correo', error);
      return { ok: false, provider: 'resend', error: error.message || String(error) };
    }
    return { ok: true, provider: 'resend', messageId: data?.id || undefined };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('No se pudo enviar el correo', msg);
    return { ok: false, provider: 'resend', error: msg };
  }
}
