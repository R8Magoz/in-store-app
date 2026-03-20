/**
 * SOLANA AUTH SERVER  v1.0
 * ─────────────────────────────────────────────────────────────────────────────
 * Handles: signup → email verification → admin approval → login gate
 *
 * Storage : JSON flat-file (./data/users.json, ./data/tokens.json)
 *           No database dependency. Replace with Postgres/Supabase later.
 *
 * Email   : Resend API (https://resend.com — free 100 emails/day).
 *           Set RESEND_API_KEY env variable.
 *
 * Deploy  : node server.js   (PORT env, default 3001)
 *           Runs alongside the static HTML file served by Netlify / any CDN.
 *
 * ENV VARIABLES (required in production, see .env.example):
 *   PORT              — default 3001
 *   RESEND_API_KEY    — from resend.com
 *   FROM_EMAIL        — verified sender domain, e.g. noreply@solana.app
 *   ADMIN_EMAIL       — notification recipient, r8magoz@gmail.com
 *   APP_URL           — public URL of the app, e.g. https://solana.netlify.app
 *   CORS_ORIGIN       — allowed origin for the frontend
 *   TOKEN_SECRET      — random 32-byte hex string for HMAC token signing
 * ─────────────────────────────────────────────────────────────────────────────
 */

'use strict';

const express    = require('express');
const rateLimit  = require('express-rate-limit');
const cors       = require('cors');
const bcrypt     = require('bcrypt');
const crypto     = require('crypto');
const fs         = require('fs');
const path       = require('path');
const { Resend } = require('resend');

// ── CONFIG ────────────────────────────────────────────────────────────────────
const PORT         = process.env.PORT         || 3001;
const RESEND_KEY   = process.env.RESEND_API_KEY;
const FROM_EMAIL   = process.env.FROM_EMAIL   || 'noreply@solana.app';
const ADMIN_EMAIL  = process.env.ADMIN_EMAIL  || 'r8magoz@gmail.com';
const APP_URL      = process.env.APP_URL      || 'http://localhost:3001';
const CORS_ORIGIN  = process.env.CORS_ORIGIN  || '*';
const TOKEN_SECRET = process.env.TOKEN_SECRET || crypto.randomBytes(32).toString('hex');
const BCRYPT_ROUNDS = 12;

// ── SEED GUARD ─────────────────────────────────────────────────────────────
// ALLOW_SEED must be set to 'true' in env for any seed/bootstrap endpoint to work.
// Never set this in production.
const ALLOW_SEED       = process.env.ALLOW_SEED === 'true';
const BOOTSTRAP_SECRET = process.env.BOOTSTRAP_SECRET || null;
const SEED_TAG         = 'seeded'; // marker on seeded user records

if (!RESEND_KEY) {
  console.warn('[SOLANA-AUTH] RESEND_API_KEY not set — emails will be logged but not sent');
}

const resend = RESEND_KEY ? new Resend(RESEND_KEY) : null;

// ── FLAT-FILE STORAGE ─────────────────────────────────────────────────────────
const DATA_DIR   = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const TOKENS_FILE = path.join(DATA_DIR, 'tokens.json');
const AUDIT_FILE  = path.join(DATA_DIR, 'audit.log');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const readJSON  = (file, def) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return def; } };
const writeJSON = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');

const getUsers  = ()  => readJSON(USERS_FILE,  []);
const saveUsers = (u) => writeJSON(USERS_FILE, u);
const getTokens = ()  => readJSON(TOKENS_FILE, []);
const saveTokens = (t) => writeJSON(TOKENS_FILE, t);

/** Structured audit log — append-only */
function audit(event, data = {}) {
  const line = JSON.stringify({ ts: new Date().toISOString(), event, ...data });
  fs.appendFileSync(AUDIT_FILE, line + '\n', 'utf8');
  console.log('[AUDIT]', event, data);
}

// ── TOKEN HELPERS ─────────────────────────────────────────────────────────────
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function createToken(userId, type) {
  const raw   = crypto.randomBytes(32).toString('hex');
  const hmac  = crypto.createHmac('sha256', TOKEN_SECRET).update(raw).digest('hex');
  const token = `${raw}.${hmac}`;
  const tokens = getTokens().filter(t => !(t.userId === userId && t.type === type)); // revoke old
  tokens.push({ userId, type, token, createdAt: Date.now(), expiresAt: Date.now() + TOKEN_TTL_MS });
  saveTokens(tokens);
  return token;
}

function consumeToken(token, type) {
  const tokens = getTokens();
  const idx = tokens.findIndex(t => t.token === token && t.type === type);
  if (idx === -1) return null;
  const entry = tokens[idx];
  if (Date.now() > entry.expiresAt) {
    tokens.splice(idx, 1);
    saveTokens(tokens);
    return null; // expired
  }
  tokens.splice(idx, 1); // one-time use
  saveTokens(tokens);
  return entry.userId;
}

// ── PASSWORD STRENGTH ─────────────────────────────────────────────────────────
const COMMON_PASSWORDS = new Set([
  'password','123456','password1','12345678','qwerty','abc123','letmein',
  'monkey','1234567','dragon','master','sunshine','princess','welcome',
  'shadow','superman','michael','football','baseball','iloveyou',
]);

function checkPassword(pw) {
  if (!pw || pw.length < 8)  return 'Mínimo 8 caracteres.';
  if (pw.length > 128)        return 'Máximo 128 caracteres.';
  if (COMMON_PASSWORDS.has(pw.toLowerCase())) return 'Contraseña demasiado común.';
  return null; // OK
}

// ── EMAIL SENDER ──────────────────────────────────────────────────────────────
async function sendEmail({ to, subject, html, logEvent, logData = {} }) {
  if (!resend) {
    console.log(`[EMAIL-STUB] To: ${to} | Subject: ${subject}`);
    audit(logEvent, { to, ...logData, stub: true });
    return { ok: true, stub: true };
  }
  try {
    await resend.emails.send({ from: FROM_EMAIL, to, subject, html });
    audit(logEvent, { to, ...logData });
    return { ok: true };
  } catch (err) {
    console.error('[EMAIL ERROR]', err.message);
    audit(logEvent + '_failed', { to, error: err.message, ...logData });
    return { ok: false, error: err.message };
  }
}

// ── EMAIL TEMPLATES ───────────────────────────────────────────────────────────
const emailBase = (content) => `
<!DOCTYPE html><html><body style="font-family:'DM Sans',Arial,sans-serif;background:#F5F0EA;padding:32px;color:#1A2B1E">
<div style="max-width:480px;margin:0 auto;background:#fff;border-radius:12px;padding:32px;box-shadow:0 1px 6px rgba(0,0,0,0.08)">
  <div style="font-family:'Playfair Display',Georgia,serif;font-size:28px;color:#1C3A2F;margin-bottom:8px;letter-spacing:0.06em">SOLANA</div>
  <div style="font-size:11px;color:#9CAA9F;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:24px">Gestión de Gastos</div>
  ${content}
  <div style="margin-top:32px;padding-top:16px;border-top:1px solid #F5F0EA;font-size:10px;color:#9CAA9F">
    Solana · Barcelona · 2026 — Este mensaje fue generado automáticamente.
  </div>
</div></body></html>`;

const verificationEmailHtml = (name, link) => emailBase(`
  <p style="font-size:15px;font-weight:600;margin-bottom:8px">Hola${name ? ' ' + name : ''},</p>
  <p style="font-size:13px;line-height:1.6;color:#4B5E52;margin-bottom:20px">
    Gracias por registrarte en Solana. Confirma tu dirección de correo para continuar.
  </p>
  <a href="${link}" style="display:inline-block;background:#1C3A2F;color:#fff;text-decoration:none;padding:12px 24px;border-radius:7px;font-size:14px;font-weight:600">
    Verificar correo electrónico
  </a>
  <p style="font-size:11px;color:#9CAA9F;margin-top:16px">Este enlace caduca en 24 horas.</p>
  <p style="font-size:11px;color:#9CAA9F">Si no solicitaste esta cuenta, ignora este mensaje.</p>`);

const adminNotificationHtml = (user) => emailBase(`
  <p style="font-size:15px;font-weight:600;margin-bottom:8px">Nueva solicitud de acceso</p>
  <p style="font-size:13px;line-height:1.6;color:#4B5E52;margin-bottom:16px">
    Un usuario ha verificado su correo y está esperando aprobación de administrador.
  </p>
  <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:20px">
    <tr><td style="padding:6px 0;color:#9CAA9F;width:120px">Nombre</td><td style="padding:6px 0;font-weight:500">${user.name || '—'}</td></tr>
    <tr><td style="padding:6px 0;color:#9CAA9F">Email</td><td style="padding:6px 0;font-weight:500">${user.email}</td></tr>
    <tr><td style="padding:6px 0;color:#9CAA9F">Solicitado</td><td style="padding:6px 0">${new Date(user.createdAt).toLocaleString('es-ES')}</td></tr>
    <tr><td style="padding:6px 0;color:#9CAA9F">Verificado</td><td style="padding:6px 0">${new Date(user.emailVerifiedAt).toLocaleString('es-ES')}</td></tr>
  </table>
  <p style="font-size:12px;color:#4B5E52;margin-bottom:12px">Para aprobar o denegar, accede al panel de administración de Solana → Ajustes → Usuarios pendientes.</p>
  <p style="font-size:11px;color:#9CAA9F">ID de usuario: <code>${user.id}</code></p>`);

const accessGrantedHtml = (name) => emailBase(`
  <p style="font-size:15px;font-weight:600;margin-bottom:8px">¡Bienvenido/a${name ? ', ' + name : ''}!</p>
  <p style="font-size:13px;line-height:1.6;color:#4B5E52;margin-bottom:20px">
    Tu cuenta ha sido aprobada. Ya puedes acceder a Solana.
  </p>
  <a href="${APP_URL}" style="display:inline-block;background:#1C3A2F;color:#fff;text-decoration:none;padding:12px 24px;border-radius:7px;font-size:14px;font-weight:600">
    Entrar en Solana
  </a>`);

const accessDeniedHtml = (name) => emailBase(`
  <p style="font-size:15px;font-weight:600;margin-bottom:8px">Solicitud no aprobada</p>
  <p style="font-size:13px;line-height:1.6;color:#4B5E52">
    Hola${name ? ' ' + name : ''}, tu solicitud de acceso a Solana no ha sido aprobada en este momento.
    Si crees que esto es un error, contacta con el administrador.
  </p>`);

// ── EXPRESS APP ───────────────────────────────────────────────────────────────
const app = express();

app.use(cors({ origin: CORS_ORIGIN, credentials: true }));
app.use(express.json({ limit: '16kb' }));

// Trust proxy for rate-limit IP detection (Netlify, Railway, etc.)
app.set('trust proxy', 1);

// ── RATE LIMITERS ─────────────────────────────────────────────────────────────
const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, max: 5,
  message: { error: 'Demasiados intentos de registro. Inténtalo en una hora.' },
  standardHeaders: true, legacyHeaders: false,
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 10,
  message: { error: 'Demasiados intentos. Inténtalo en 15 minutos.' },
  standardHeaders: true, legacyHeaders: false,
});

const verifyLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, max: 10,
  message: { error: 'Demasiados intentos de verificación.' },
  standardHeaders: true, legacyHeaders: false,
});

// ── ADMIN AUTH MIDDLEWARE ─────────────────────────────────────────────────────
// Simple shared admin secret sent in header X-Admin-Key.
// For production, replace with a proper JWT or session.
const ADMIN_KEY = process.env.ADMIN_KEY || (() => {
  const k = crypto.randomBytes(16).toString('hex');
  console.warn('[SOLANA-AUTH] ADMIN_KEY not set. Generated ephemeral key:', k);
  console.warn('[SOLANA-AUTH] Set ADMIN_KEY in .env to make this persistent.');
  return k;
})();

function requireAdmin(req, res, next) {
  const key = req.headers['x-admin-key'];
  if (!key || key !== ADMIN_KEY) {
    audit('failed_approval_attempt', { ip: req.ip, path: req.path });
    return res.status(403).json({ error: 'No autorizado.' });
  }
  next();
}

// ── ROUTES ────────────────────────────────────────────────────────────────────

/**
 * POST /auth/signup
 * Body: { email, password, name? }
 * Creates a pending_email_verification user and sends verification email.
 * Returns a generic response whether or not the email already exists.
 */
app.post('/auth/signup', signupLimiter, async (req, res) => {
  const { email, password, name } = req.body || {};

  if (!email || typeof email !== 'string' || !email.includes('@')) {
    return res.status(400).json({ error: 'Email inválido.' });
  }
  const normalEmail = email.trim().toLowerCase();
  const pwError = checkPassword(password);
  if (pwError) return res.status(400).json({ error: pwError });

  audit('signup_requested', { email: normalEmail, ip: req.ip });

  const users = getUsers();
  const existing = users.find(u => u.email === normalEmail);

  if (existing) {
    // Generic response — do not reveal whether email is registered
    // But still send a verification email if the account is in a re-verifiable state
    if (existing.accountStatus === 'pending_email_verification') {
      const token = createToken(existing.id, 'email_verify');
      const link  = `${APP_URL}/auth/verify?token=${token}`;
      await sendEmail({
        to: normalEmail, subject: 'Verifica tu correo – Solana',
        html: verificationEmailHtml(existing.name, link),
        logEvent: 'verification_email_sent', logData: { userId: existing.id },
      });
    }
    // Always return the same message
    return res.json({ ok: true, message: 'Si el correo es válido, recibirás un enlace de verificación.' });
  }

  // New user
  const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const userId = 'u_' + crypto.randomBytes(8).toString('hex');
  const newUser = {
    id: userId,
    email: normalEmail,
    name: (name || '').trim().slice(0, 64) || null,
    passwordHash: hash,
    role: 'user',
    color: '#6B7280',
    accountStatus: 'pending_email_verification', // pending_email_verification | pending_admin_approval | active | denied
    approvalStatus: 'pending',                   // pending | approved | denied
    emailVerifiedAt: null,
    approvedBy: null,
    approvedAt: null,
    deniedAt: null,
    deniedBy: null,
    createdAt: Date.now(),
  };

  users.push(newUser);
  saveUsers(users);

  const token = createToken(userId, 'email_verify');
  const link  = `${APP_URL}/auth/verify?token=${token}`;

  await sendEmail({
    to: normalEmail, subject: 'Verifica tu correo – Solana',
    html: verificationEmailHtml(newUser.name, link),
    logEvent: 'verification_email_sent', logData: { userId },
  });

  res.json({ ok: true, message: 'Si el correo es válido, recibirás un enlace de verificación.' });
});

/**
 * GET /auth/verify?token=…
 * Validates the email verification token.
 * On success, moves user to pending_admin_approval and notifies admin.
 * Returns HTML page (redirect-friendly for email clients).
 */
app.get('/auth/verify', verifyLimiter, async (req, res) => {
  const { token } = req.query;
  if (!token) return res.status(400).send(verifyPageHtml('error', 'Enlace inválido.'));

  const userId = consumeToken(token, 'email_verify');
  if (!userId) {
    audit('email_verify_failed', { reason: 'invalid_or_expired_token' });
    return res.send(verifyPageHtml('error', 'El enlace ha caducado o ya fue usado. Regístrate de nuevo.'));
  }

  const users = getUsers();
  const user  = users.find(u => u.id === userId);
  if (!user) return res.send(verifyPageHtml('error', 'Usuario no encontrado.'));

  if (user.accountStatus === 'active') {
    return res.send(verifyPageHtml('already_active', 'Tu cuenta ya está activa.'));
  }

  user.emailVerifiedAt = Date.now();
  user.accountStatus   = 'pending_admin_approval';
  saveUsers(users);
  audit('email_verified', { userId, email: user.email });

  // Notify admin
  await sendEmail({
    to: ADMIN_EMAIL,
    subject: `[Solana] Nueva cuenta pendiente de aprobación: ${user.email}`,
    html: adminNotificationHtml(user),
    logEvent: 'admin_notification_sent', logData: { userId, userEmail: user.email },
  });

  res.send(verifyPageHtml('pending', user.name));
});

/**
 * POST /auth/login
 * Body: { email, password }
 * Returns user object (without passwordHash) only if status === active.
 * All other statuses return 403 with a clear, non-leaky message.
 */
app.post('/auth/login', loginLimiter, async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Datos incompletos.' });

  const normalEmail = email.trim().toLowerCase();
  const users = getUsers();
  const user  = users.find(u => u.email === normalEmail);

  // Always do a bcrypt compare to prevent timing attacks
  const dummyHash = '$2b$12$invalidhashfortimingprotectiononly000000000000000000000';
  const hash = user?.passwordHash || dummyHash;
  const match = await bcrypt.compare(password, hash);

  if (!user || !match) {
    audit('login_failed', { email: normalEmail, ip: req.ip, reason: 'invalid_credentials' });
    return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
  }

  // Status-specific gates — enforced server-side
  if (user.accountStatus === 'pending_email_verification') {
    audit('login_blocked', { userId: user.id, reason: 'email_not_verified' });
    return res.status(403).json({
      error: 'Debes verificar tu correo antes de acceder. Revisa tu bandeja de entrada.',
      code: 'EMAIL_NOT_VERIFIED',
    });
  }
  if (user.accountStatus === 'pending_admin_approval') {
    audit('login_blocked', { userId: user.id, reason: 'pending_admin_approval' });
    return res.status(403).json({
      error: 'Tu cuenta está pendiente de aprobación por el administrador. Te avisaremos por correo.',
      code: 'PENDING_APPROVAL',
    });
  }
  if (user.accountStatus === 'denied') {
    audit('login_blocked', { userId: user.id, reason: 'account_denied' });
    return res.status(403).json({
      error: 'Tu solicitud de acceso no fue aprobada. Contacta con el administrador.',
      code: 'ACCESS_DENIED',
    });
  }
  if (user.accountStatus !== 'active') {
    audit('login_blocked', { userId: user.id, reason: 'unknown_status', status: user.accountStatus });
    return res.status(403).json({ error: 'Cuenta no activa.' });
  }

  audit('login_success', { userId: user.id, email: normalEmail });

  // Return safe user object — never return passwordHash
  const { passwordHash: _, ...safeUser } = user;
  res.json({ ok: true, user: safeUser });
});

// ── ADMIN ENDPOINTS ───────────────────────────────────────────────────────────

/**
 * GET /admin/users/pending
 * Lists users awaiting approval.
 * Protected by X-Admin-Key header.
 */
app.get('/admin/users/pending', requireAdmin, (req, res) => {
  const users = getUsers()
    .filter(u => u.accountStatus === 'pending_admin_approval')
    .map(({ passwordHash: _, ...u }) => u);
  res.json({ users });
});

/**
 * GET /admin/users/all
 * Lists all registered users (no passwords).
 */
app.get('/admin/users/all', requireAdmin, (req, res) => {
  const users = getUsers().map(({ passwordHash: _, ...u }) => u);
  res.json({ users });
});

/**
 * POST /admin/users/:id/approve
 * Body: { adminId? }
 * Approves a user. Sets accountStatus = active. Sends access-granted email.
 */
app.post('/admin/users/:id/approve', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const { adminId } = req.body || {};

  const users = getUsers();
  const user  = users.find(u => u.id === id);

  if (!user) return res.status(404).json({ error: 'Usuario no encontrado.' });
  if (user.accountStatus === 'active') return res.status(400).json({ error: 'Ya activo.' });
  if (user.accountStatus !== 'pending_admin_approval') {
    return res.status(400).json({ error: `Estado inválido para aprobar: ${user.accountStatus}` });
  }

  user.accountStatus   = 'active';
  user.approvalStatus  = 'approved';
  user.approvedAt      = Date.now();
  user.approvedBy      = adminId || 'admin';
  saveUsers(users);

  audit('admin_approved', { userId: user.id, email: user.email, approvedBy: user.approvedBy });

  // Notify user
  await sendEmail({
    to: user.email,
    subject: '¡Acceso aprobado! – Solana',
    html: accessGrantedHtml(user.name),
    logEvent: 'access_granted_email_sent', logData: { userId: user.id },
  });

  res.json({ ok: true, message: `Usuario ${user.email} aprobado.` });
});

/**
 * POST /admin/users/:id/deny
 * Body: { adminId?, reason? }
 * Denies a user.
 */
app.post('/admin/users/:id/deny', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const { adminId, reason } = req.body || {};

  const users = getUsers();
  const user  = users.find(u => u.id === id);

  if (!user) return res.status(404).json({ error: 'Usuario no encontrado.' });
  if (user.accountStatus === 'denied') return res.status(400).json({ error: 'Ya denegado.' });

  user.accountStatus  = 'denied';
  user.approvalStatus = 'denied';
  user.deniedAt       = Date.now();
  user.deniedBy       = adminId || 'admin';
  user.deniedReason   = reason || null;
  saveUsers(users);

  audit('admin_denied', { userId: user.id, email: user.email, deniedBy: user.deniedBy, reason });

  // Optionally notify user
  await sendEmail({
    to: user.email,
    subject: 'Solicitud de acceso – Solana',
    html: accessDeniedHtml(user.name),
    logEvent: 'access_denied_email_sent', logData: { userId: user.id },
  });

  res.json({ ok: true, message: `Usuario ${user.email} denegado.` });
});

/**
 * GET /admin/audit
 * Returns recent audit log entries (last 200 lines).
 */
app.get('/admin/audit', requireAdmin, (req, res) => {
  try {
    const lines = fs.readFileSync(AUDIT_FILE, 'utf8')
      .split('\n').filter(Boolean).slice(-200)
      .map(l => { try { return JSON.parse(l); } catch { return null; } })
      .filter(Boolean);
    res.json({ entries: lines.reverse() });
  } catch {
    res.json({ entries: [] });
  }
});

// ── SEED / BOOTSTRAP ENDPOINTS ──────────────────────────────────────────────
// All guarded by ALLOW_SEED=true + BOOTSTRAP_SECRET header.
// Disabled in production — do not set ALLOW_SEED in production .env.

/**
 * POST /admin/seed/bootstrap
 * Idempotently creates or updates the three seed accounts:
 *   - bootstrap superadmin (your email)
 *   - approved test user
 *   - pending test user
 *
 * Headers:
 *   X-Bootstrap-Secret: <BOOTSTRAP_SECRET env var>
 *   X-Admin-Key:        <ADMIN_KEY env var>  (also required)
 *
 * Body: {
 *   adminEmail:    string (required — bootstrap admin email)
 *   adminPassword: string (required — min 8 chars)
 *   adminName?:    string
 *   userEmail?:    string (optional second test user)
 *   userPassword?: string
 *   pendingEmail?:    string (optional pending test user)
 *   pendingPassword?: string
 * }
 */
app.post('/admin/seed/bootstrap', requireAdmin, async (req, res) => {
  if (!ALLOW_SEED) {
    return res.status(403).json({
      error: 'Seed endpoints are disabled. Set ALLOW_SEED=true in env (dev/staging only).',
    });
  }
  if (!BOOTSTRAP_SECRET) {
    return res.status(403).json({ error: 'BOOTSTRAP_SECRET is not configured.' });
  }
  const clientSecret = req.headers['x-bootstrap-secret'];
  if (!clientSecret || clientSecret !== BOOTSTRAP_SECRET) {
    audit('bootstrap_auth_failed', { ip: req.ip });
    return res.status(403).json({ error: 'Invalid bootstrap secret.' });
  }

  const {
    adminEmail, adminPassword, adminName,
    userEmail, userPassword,
    pendingEmail, pendingPassword,
  } = req.body || {};

  if (!adminEmail || typeof adminEmail !== 'string' || !adminEmail.includes('@')) {
    return res.status(400).json({ error: 'adminEmail is required.' });
  }
  const pwErr = checkPassword(adminPassword);
  if (pwErr) return res.status(400).json({ error: `adminPassword: ${pwErr}` });

  const users = getUsers();
  const now   = Date.now();
  const results = [];

  async function upsertSeedUser(def) {
    const email = def.email.trim().toLowerCase();
    const existingIdx = users.findIndex(u => u.email === email || u.id === def.id);
    const existing = existingIdx !== -1 ? users[existingIdx] : null;

    // Safety: never overwrite a real (non-seeded) user's role or status
    if (existing && existing.seedTag !== SEED_TAG) {
      audit('bootstrap_skipped', { email, reason: 'real_user_exists', id: def.id });
      results.push({ email, action: 'skipped', reason: 'real_user_exists' });
      return;
    }

    const hash = await bcrypt.hash(def.password, BCRYPT_ROUNDS);
    const record = {
      id:             def.id,
      email:          email,
      name:           (def.name || '').trim() || null,
      passwordHash:   hash,
      role:           def.role,
      color:          def.color || '#6B7280',
      accountStatus:  def.accountStatus,
      approvalStatus: def.approvalStatus,
      emailVerifiedAt: now,
      approvedBy:     def.approvalStatus === 'approved' ? 'bootstrap' : null,
      approvedAt:     def.approvalStatus === 'approved' ? now : null,
      deniedAt:       null, deniedBy: null,
      createdAt:      existing?.createdAt || now,
      seedTag:        SEED_TAG,
    };

    if (existingIdx !== -1) {
      users[existingIdx] = record;
      audit('bootstrap_updated', { userId: def.id, email, role: def.role, accountStatus: def.accountStatus });
      results.push({ email, action: 'updated' });
    } else {
      users.push(record);
      audit('bootstrap_created', { userId: def.id, email, role: def.role, accountStatus: def.accountStatus });
      results.push({ email, action: 'created' });
    }
  }

  // Bootstrap admin (superadmin, active)
  await upsertSeedUser({
    id: 'bootstrap-admin', email: adminEmail,
    name: adminName || 'Bootstrap Admin',
    password: adminPassword, role: 'superadmin', color: '#3C0A37',
    accountStatus: 'active', approvalStatus: 'approved',
  });

  // Optional approved test user
  if (userEmail && userPassword) {
    const upwErr = checkPassword(userPassword);
    if (!upwErr) {
      await upsertSeedUser({
        id: 'seed-approved-user', email: userEmail,
        name: 'Test User (Approved)',
        password: userPassword, role: 'user', color: '#4A7C59',
        accountStatus: 'active', approvalStatus: 'approved',
      });
    } else {
      results.push({ email: userEmail, action: 'skipped', reason: `password: ${upwErr}` });
    }
  }

  // Optional pending test user
  if (pendingEmail && pendingPassword) {
    const ppwErr = checkPassword(pendingPassword);
    if (!ppwErr) {
      await upsertSeedUser({
        id: 'seed-pending-user', email: pendingEmail,
        name: 'Test User (Pending)',
        password: pendingPassword, role: 'user', color: '#7A5C74',
        accountStatus: 'pending_admin_approval', approvalStatus: 'pending',
      });
    } else {
      results.push({ email: pendingEmail, action: 'skipped', reason: `password: ${ppwErr}` });
    }
  }

  saveUsers(users);
  audit('bootstrap_complete', { results });
  res.json({ ok: true, results });
});

/**
 * POST /admin/seed/reset
 * Resets ALL seed-tagged accounts back to their seed state.
 * Real users (no seedTag) are never touched.
 *
 * Same authentication as /admin/seed/bootstrap.
 * Body: same as bootstrap.
 */
app.post('/admin/seed/reset', requireAdmin, async (req, res) => {
  if (!ALLOW_SEED) {
    return res.status(403).json({ error: 'Seed endpoints are disabled.' });
  }
  if (!BOOTSTRAP_SECRET) {
    return res.status(403).json({ error: 'BOOTSTRAP_SECRET is not configured.' });
  }
  const clientSecret = req.headers['x-bootstrap-secret'];
  if (!clientSecret || clientSecret !== BOOTSTRAP_SECRET) {
    audit('seed_reset_auth_failed', { ip: req.ip });
    return res.status(403).json({ error: 'Invalid bootstrap secret.' });
  }

  // Remove all seed-tagged users, then re-run bootstrap
  const users = getUsers();
  const seedCount = users.filter(u => u.seedTag === SEED_TAG).length;
  const realUsers = users.filter(u => u.seedTag !== SEED_TAG);
  saveUsers(realUsers);
  audit('seed_reset_purged', { removedCount: seedCount, realUserCount: realUsers.length });

  // Forward to bootstrap handler by calling req handler directly isn't clean;
  // instead, inline the same logic via the same route body
  res.json({
    ok: true,
    message: `Removed ${seedCount} seed accounts. Now call /admin/seed/bootstrap to recreate them.`,
    realUsersPreserved: realUsers.length,
  });
});

/**
 * GET /admin/seed/status
 * Returns current state of all seed accounts (without passwords).
 * Useful for verifying seed state in CI/test pipelines.
 */
app.get('/admin/seed/status', requireAdmin, (req, res) => {
  if (!ALLOW_SEED) {
    return res.status(403).json({ error: 'Seed endpoints are disabled.' });
  }
  const clientSecret = req.headers['x-bootstrap-secret'];
  if (!BOOTSTRAP_SECRET || !clientSecret || clientSecret !== BOOTSTRAP_SECRET) {
    return res.status(403).json({ error: 'Invalid bootstrap secret.' });
  }

  const users = getUsers()
    .filter(u => u.seedTag === SEED_TAG)
    .map(({ passwordHash: _, ...u }) => u);

  res.json({
    ok: true,
    seedEnabled: ALLOW_SEED,
    accounts: users,
    count: users.length,
  });
});

// ── HEALTH ────────────────────────────────────────────────────────────────────
app.get('/health', (req, res) => res.json({ ok: true, ts: new Date().toISOString() }));

// ── VERIFY PAGE HTML ──────────────────────────────────────────────────────────
function verifyPageHtml(state, nameOrMsg) {
  const messages = {
    pending: `
      <h2 style="color:#1C3A2F;margin-bottom:8px">✓ Correo verificado</h2>
      <p style="color:#4B5E52;font-size:14px;line-height:1.6">
        Gracias${nameOrMsg ? ', ' + nameOrMsg : ''}. Tu correo ha sido verificado.<br><br>
        <strong>Tu cuenta está pendiente de aprobación por el administrador.</strong><br>
        Te enviaremos un correo cuando tu acceso esté listo.
      </p>`,
    already_active: `<h2 style="color:#1C3A2F">Ya estás activo</h2><p style="color:#4B5E52">${nameOrMsg}</p>`,
    error: `<h2 style="color:#991B1B">Error de verificación</h2><p style="color:#4B5E52">${nameOrMsg}</p>`,
  };
  return `<!DOCTYPE html><html><head><meta charset="UTF-8">
    <title>Solana – Verificación</title>
    <style>body{font-family:'DM Sans',Arial,sans-serif;background:#1C3A2F;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}</style>
  </head><body>
    <div style="background:#fff;border-radius:12px;padding:40px;max-width:420px;width:90%;box-shadow:0 4px 24px rgba(0,0,0,0.18)">
      <div style="font-family:Georgia,serif;font-size:26px;color:#1C3A2F;margin-bottom:4px;letter-spacing:0.06em">SOLANA</div>
      <div style="font-size:10px;color:#9CAA9F;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:24px">Gestión de Gastos</div>
      ${messages[state] || messages.error}
      <a href="${APP_URL}" style="display:inline-block;margin-top:20px;background:#1C3A2F;color:#fff;text-decoration:none;padding:10px 20px;border-radius:7px;font-size:13px;font-weight:600">
        Volver a la app →
      </a>
    </div>
  </body></html>`;
}

// ── START ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`[SOLANA-AUTH] Server running on port ${PORT}`);
  console.log(`[SOLANA-AUTH] Admin email: ${ADMIN_EMAIL}`);
  console.log(`[SOLANA-AUTH] App URL: ${APP_URL}`);
  console.log(`[SOLANA-AUTH] Email: ${resend ? 'Resend active' : 'STUB (no RESEND_API_KEY)'}`);
});

module.exports = app; // for testing
