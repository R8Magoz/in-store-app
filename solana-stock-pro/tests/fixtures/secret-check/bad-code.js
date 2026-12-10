// Fixture: literal secrets in code. Each line below must be flagged.
const config = { password: 'xyz' };
const API_KEY = "abc123";
const sessionSecret = process.env.SESSION_SECRET || 'dev-secret';
const adminPassword = "hunter22";
