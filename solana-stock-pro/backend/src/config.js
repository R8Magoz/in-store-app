import dotenv from 'dotenv';

dotenv.config();

const isProd = process.env.NODE_ENV === 'production';

export const config = {
  port: parseInt(process.env.PORT || '4000', 10),
  databaseUrl: process.env.DATABASE_URL,
  sessionSecret: process.env.SESSION_SECRET,
  cookieSecure: process.env.COOKIE_SECURE === 'true' || (isProd && process.env.COOKIE_SECURE !== 'false'),
  trustProxy: process.env.TRUST_PROXY === 'true' || isProd,
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  initialSuperAdminEmail: process.env.INITIAL_SUPER_ADMIN_EMAIL || 'r8magoz@gmail.com',
  initialSuperAdminPassword: process.env.INITIAL_SUPER_ADMIN_PASSWORD,
};

export function assertConfig() {
  if (!config.databaseUrl) {
    throw new Error('DATABASE_URL es obligatorio');
  }
  if (!config.sessionSecret || config.sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET debe tener al menos 32 caracteres');
  }
}
