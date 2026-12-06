process.env.NODE_ENV = 'test';
process.env.TEST_DATABASE_URL =
  process.env.DATABASE_URL_TEST ||
  process.env.TEST_DATABASE_URL ||
  'postgresql://solana:solana@127.0.0.1:5432/solana_stock_test';
process.env.DATABASE_URL_TEST = process.env.TEST_DATABASE_URL;
process.env.SESSION_SECRET =
  process.env.SESSION_SECRET || 'test-session-secret-at-least-32-chars!!';
process.env.CORS_ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:5173';

/** @type {import('vitest').UserConfig} */
export default {
  test: {
    environment: 'node',
    globals: false,
    fileParallelism: false,
    sequence: { concurrent: false },
    globalSetup: ['./test/globalSetup.js'],
    setupFiles: ['./test/setup.js'],
    include: ['test/**/*.test.js'],
    testTimeout: 15000,
  },
};
