// Fixture: allowed or non-literal values. Must be clean.
const password = process.env.INITIAL_ADMIN_PASSWORD;
const token = req.headers['x-cron-secret'];
const passwordResetRequired = true;
const placeholder = { password: '' };
// secret-check: allow (documented demo value)
const demoPassword = 'demo';
const label = 'Contraseña'; const apiKeyName = getName(); // not literal
const user = { passwordResetRequired: false, colorToken: 'oliva' };
const AUDIT = { PASSWORD_CHANGE: 'password_change' };
