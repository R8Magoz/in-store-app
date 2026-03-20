/**
 * SOLANA AUTH SERVER — Seed / Bootstrap Script
 * ─────────────────────────────────────────────────────────────────────────────
 * Creates or resets dev/staging test accounts in data/users.json.
 * NEVER run this in production.
 *
 * Usage:
 *   ALLOW_SEED=true node seed.js
 *   ALLOW_SEED=true SEED_RESET=true node seed.js   ← hard-reset test users only
 *
 * Required env vars:
 *   ALLOW_SEED=true          — must be explicitly set; absent in production .env
 *   SEED_ADMIN_EMAIL         — email for the bootstrap superadmin (your email)
 *   SEED_ADMIN_PASSWORD      — password for the bootstrap superadmin (min 8 chars)
 *
 * Optional env vars:
 *   SEED_RESET=true          — resets test users to seed state without touching real users
 *   SEED_USER_EMAIL          — email for the approved normal test user
 *   SEED_USER_PASSWORD       — password for the approved normal test user
 *   SEED_PENDING_EMAIL       — email for the pending-approval test user
 *   SEED_PENDING_PASSWORD    — password for the pending-approval test user
 *
 * Seeded accounts:
 *   bootstrap-admin   → accountStatus: active, role: superadmin (your account)
 *   approved-user     → accountStatus: active, role: user       (test normal flow)
 *   pending-user      → accountStatus: pending_admin_approval   (test approval UI)
 *
 * Safety:
 *   - Guards: ALLOW_SEED=true required, exits otherwise.
 *   - Idempotent: updates by email, never creates duplicates.
 *   - Writes audit entries for every operation.
 *   - Does NOT modify users who are not in the seed list.
 * ─────────────────────────────────────────────────────────────────────────────
 */

'use strict';

// ── SAFETY GATE — must be the very first check ───────────────────────────────
if (process.env.ALLOW_SEED !== 'true') {
  console.error(
    '[SEED] Refused: ALLOW_SEED is not set to "true".\n' +
    '       Set ALLOW_SEED=true in your .env only for dev/staging environments.\n' +
    '       NEVER set this in production.'
  );
  process.exit(1);
}

const bcrypt = require('bcrypt');
const crypto = require('crypto');
const fs     = require('fs');
const path   = require('path');

const BCRYPT_ROUNDS = 12;
const DATA_DIR      = path.join(__dirname, 'data');
const USERS_FILE    = path.join(DATA_DIR, 'users.json');
const AUDIT_FILE    = path.join(DATA_DIR, 'audit.log');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const readJSON  = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const writeJSON = (f, d) => fs.writeFileSync(f, JSON.stringify(d, null, 2), 'utf8');

function seedAudit(event, data = {}) {
  const line = JSON.stringify({ ts: new Date().toISOString(), event, source: 'seed', ...data });
  fs.appendFileSync(AUDIT_FILE, line + '\n', 'utf8');
  console.log('[SEED-AUDIT]', event, data);
}

// ── ENV ───────────────────────────────────────────────────────────────────────
const ADMIN_EMAIL    = process.env.SEED_ADMIN_EMAIL    || 'r8magoz@gmail.com';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD;
const USER_EMAIL     = process.env.SEED_USER_EMAIL     || `testuser+${Date.now()}@solana-dev.local`;
const USER_PASSWORD  = process.env.SEED_USER_PASSWORD  || 'SolanaTestUser99!';
const PEND_EMAIL     = process.env.SEED_PENDING_EMAIL  || `pending+${Date.now()}@solana-dev.local`;
const PEND_PASSWORD  = process.env.SEED_PENDING_PASSWORD || 'SolanaPending99!';

if (!ADMIN_PASSWORD) {
  console.error(
    '[SEED] Error: SEED_ADMIN_PASSWORD is required.\n' +
    '       Set it in your .env file. Minimum 8 characters.'
  );
  process.exit(1);
}
if (ADMIN_PASSWORD.length < 8) {
  console.error('[SEED] Error: SEED_ADMIN_PASSWORD must be at least 8 characters.');
  process.exit(1);
}

// ── SEED DEFINITIONS ─────────────────────────────────────────────────────────
// These are the canonical identifiers used to detect/reset seeded accounts.
// The seedTag field is written to each seeded user record.
const SEED_TAG = 'seeded';
const BOOTSTRAP_ID = 'bootstrap-admin'; // stable ID for the bootstrap account

async function buildSeedUsers() {
  const now = Date.now();
  return [
    {
      // ── Bootstrap superadmin — your account ──
      _seedRole: 'bootstrap_admin',
      id:            BOOTSTRAP_ID,
      email:         ADMIN_EMAIL,
      name:          'Bootstrap Admin',
      passwordHash:  await bcrypt.hash(ADMIN_PASSWORD, BCRYPT_ROUNDS),
      role:          'superadmin',
      color:         '#3C0A37',
      accountStatus: 'active',
      approvalStatus:'approved',
      emailVerifiedAt: now,
      approvedBy:    'seed',
      approvedAt:    now,
      deniedAt:      null,
      deniedBy:      null,
      createdAt:     now,
      seedTag:       SEED_TAG,
    },
    {
      // ── Approved regular user — for testing normal access ──
      _seedRole: 'approved_user',
      id:            'seed-approved-user',
      email:         USER_EMAIL,
      name:          'Test User (Approved)',
      passwordHash:  await bcrypt.hash(USER_PASSWORD, BCRYPT_ROUNDS),
      role:          'user',
      color:         '#4A7C59',
      accountStatus: 'active',
      approvalStatus:'approved',
      emailVerifiedAt: now,
      approvedBy:    'seed',
      approvedAt:    now,
      deniedAt:      null,
      deniedBy:      null,
      createdAt:     now,
      seedTag:       SEED_TAG,
    },
    {
      // ── Pending user — for testing approval UI ──
      _seedRole: 'pending_user',
      id:            'seed-pending-user',
      email:         PEND_EMAIL,
      name:          'Test User (Pending)',
      passwordHash:  await bcrypt.hash(PEND_PASSWORD, BCRYPT_ROUNDS),
      role:          'user',
      color:         '#7A5C74',
      accountStatus: 'pending_admin_approval',
      approvalStatus:'pending',
      emailVerifiedAt: now,
      approvedBy:    null,
      approvedAt:    null,
      deniedAt:      null,
      deniedBy:      null,
      createdAt:     now,
      seedTag:       SEED_TAG,
    },
  ];
}

// ── UPSERT LOGIC ──────────────────────────────────────────────────────────────
async function runSeed() {
  const isReset = process.env.SEED_RESET === 'true';
  const seedUsers = await buildSeedUsers();
  const existingUsers = readJSON(USERS_FILE, []);

  console.log(`\n[SEED] Mode: ${isReset ? 'RESET (overwrite seed accounts)' : 'UPSERT (create or update)'}`);
  console.log(`[SEED] Bootstrap admin email: ${ADMIN_EMAIL}`);
  console.log(`[SEED] Approved test user:    ${USER_EMAIL}`);
  console.log(`[SEED] Pending test user:     ${PEND_EMAIL}`);
  console.log(`[SEED] Existing users in file: ${existingUsers.length}`);

  let created = 0, updated = 0;
  let finalUsers = [...existingUsers];

  for (const seedUser of seedUsers) {
    const { _seedRole, ...userRecord } = seedUser; // strip internal marker
    const existingIdx = finalUsers.findIndex(u => u.email === userRecord.email || u.id === userRecord.id);

    if (existingIdx === -1) {
      // Create
      finalUsers.push(userRecord);
      created++;
      seedAudit('seed_created', {
        userId: userRecord.id, email: userRecord.email,
        role: userRecord.role, accountStatus: userRecord.accountStatus,
        seedRole: _seedRole,
      });
      console.log(`  ✓ Created: ${userRecord.email} (${_seedRole})`);
    } else if (isReset || existingUsers[existingIdx]?.seedTag === SEED_TAG) {
      // Update only if: SEED_RESET=true, OR the existing record is itself a seed account
      // This prevents overwriting real users who happened to register with the same email
      const existing = finalUsers[existingIdx];

      // Preserve createdAt if it existed; update everything else
      finalUsers[existingIdx] = {
        ...userRecord,
        createdAt: existing.createdAt || userRecord.createdAt,
        // Re-hash password (seed may have changed)
        passwordHash: userRecord.passwordHash,
      };
      updated++;
      seedAudit('seed_updated', {
        userId: userRecord.id, email: userRecord.email,
        role: userRecord.role, accountStatus: userRecord.accountStatus,
        seedRole: _seedRole, reset: isReset,
      });
      console.log(`  ↺ Updated: ${userRecord.email} (${_seedRole})`);
    } else {
      // Email exists but belongs to a real user — do not overwrite
      console.log(`  ⚠ Skipped: ${userRecord.email} — real user exists with this email (not a seed account)`);
      seedAudit('seed_skipped', {
        email: userRecord.email, reason: 'real_user_exists', seedRole: _seedRole,
      });
    }
  }

  writeJSON(USERS_FILE, finalUsers);

  console.log(`\n[SEED] Done. Created: ${created}, Updated: ${updated}`);
  console.log('[SEED] Accounts ready:');
  console.log(`  email=${ADMIN_EMAIL}      role=superadmin  status=active`);
  console.log(`  email=${USER_EMAIL}  role=user        status=active`);
  console.log(`  email=${PEND_EMAIL}  role=user        status=pending_admin_approval`);
}

// ── RESET-ONLY MODE ───────────────────────────────────────────────────────────
// SEED_RESET=true removes ALL seed-tagged users, then re-creates them fresh.
// This does NOT touch users who are not tagged as seeds.
async function runReset() {
  const existingUsers = readJSON(USERS_FILE, []);
  const realUsers = existingUsers.filter(u => u.seedTag !== SEED_TAG);
  const seedCount = existingUsers.length - realUsers.length;

  console.log(`[SEED] Removing ${seedCount} seed-tagged accounts, keeping ${realUsers.length} real users.`);
  seedAudit('seed_reset_start', { removedSeedCount: seedCount, realUserCount: realUsers.length });

  // Write real users first, then run upsert
  writeJSON(USERS_FILE, realUsers);
  await runSeed();
}

// ── ENTRY POINT ───────────────────────────────────────────────────────────────
(async () => {
  try {
    if (process.env.SEED_RESET === 'true') {
      await runReset();
    } else {
      await runSeed();
    }
    process.exit(0);
  } catch (err) {
    console.error('[SEED] Fatal error:', err.message);
    process.exit(1);
  }
})();
