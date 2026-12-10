import dotenv from 'dotenv';

dotenv.config();

const isProd = process.env.NODE_ENV === 'production';
const authTestMode = process.env.AUTH_TEST_MODE === 'true';

// No defaults: the initial admin comes only from env (Render: sync: false secrets).
const initialAdminEmail =
  process.env.INITIAL_ADMIN_EMAIL || process.env.INITIAL_SUPER_ADMIN_EMAIL || null;

const initialAdminPassword =
  process.env.INITIAL_ADMIN_PASSWORD || process.env.INITIAL_SUPER_ADMIN_PASSWORD || null;

if (!process.env.INITIAL_ADMIN_EMAIL && process.env.INITIAL_SUPER_ADMIN_EMAIL) {
  console.warn(
    '[deprecación] INITIAL_SUPER_ADMIN_EMAIL está obsoleto; usa INITIAL_ADMIN_EMAIL',
  );
}
if (!process.env.INITIAL_ADMIN_PASSWORD && process.env.INITIAL_SUPER_ADMIN_PASSWORD) {
  console.warn(
    '[deprecación] INITIAL_SUPER_ADMIN_PASSWORD está obsoleto; usa INITIAL_ADMIN_PASSWORD',
  );
}

export const config = {
  port: parseInt(process.env.PORT || '4000', 10),
  databaseUrl:
    process.env.NODE_ENV === 'test' && process.env.TEST_DATABASE_URL
      ? process.env.TEST_DATABASE_URL
      : process.env.DATABASE_URL,
  sessionSecret: process.env.SESSION_SECRET,
  proxySharedSecret: process.env.PROXY_SHARED_SECRET || null,
  /** Worker/cron only — never the Pages proxy secret. */
  cronSharedSecret: process.env.CRON_SHARED_SECRET || null,
  cookieSecure: process.env.COOKIE_SECURE === 'true' || (isProd && process.env.COOKIE_SECURE !== 'false'),
  trustProxy: process.env.TRUST_PROXY === 'true' || isProd,
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  initialAdminEmail,
  initialAdminPassword,
  authTestMode,
  cloudinaryUrl: process.env.CLOUDINARY_URL || null,
  mailFrom: process.env.MAIL_FROM || null,
  /**
   * Real outbound mail. Default off until the sender domain is verified.
   * Only `true` (string) enables delivery; mock/tests can still set MAIL_PROVIDER=mock
   * together with this flag.
   */
  emailSendingEnabled: process.env.EMAIL_SENDING_ENABLED === 'true',
  passwordPolicy: {
    minLength: authTestMode ? 4 : 10,
    defaultPassword: authTestMode ? '0000' : null,
  },
};

export function assertConfig() {
  if (config.authTestMode && process.env.NODE_ENV === 'production') {
    throw new Error('AUTH_TEST_MODE no se puede usar en producción');
  }
  if (!config.databaseUrl) {
    throw new Error('DATABASE_URL es obligatorio');
  }
  if (!config.sessionSecret || config.sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET debe tener al menos 32 caracteres');
  }
}
