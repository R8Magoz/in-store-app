import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { config } from './config.js';
import { pool } from './db.js';
import authRoutes from './routes/auth.js';
import usersRoutes from './routes/users.js';
import guidesRoutes from './routes/guides.js';
import videosRoutes from './routes/videos.js';
import catalogueRoutes from './routes/catalogue.js';
import settingsRoutes from './routes/settings.js';
import stockRoutes from './routes/stock.js';

/**
 * Build the Express app (no listen). Used by index.js and tests.
 */
export function createApp() {
  const app = express();
  const PgSession = connectPgSimple(session);

  if (config.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(
    cors({
      origin: config.corsOrigin,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '200kb' }));

  app.use(
    session({
      store: new PgSession({
        pool,
        tableName: 'session',
        createTableIfMissing: false,
      }),
      name: 'solana.sid',
      secret: config.sessionSecret,
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        secure: config.cookieSecure,
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      },
    }),
  );

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'solana-stock-pro-api' });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api/guides', guidesRoutes);
  app.use('/api/videos', videosRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/stock', stockRoutes);
  app.use('/api', catalogueRoutes);

  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'Error interno' });
  });

  return app;
}
