import { pool } from '../db.js';

const ACTIONS = {
  USER_CREATED: 'user_created',
  USER_UPDATED: 'user_updated',
  LOGIN: 'login',
  LOGOUT: 'logout',
  PASSWORD_CHANGE: 'password_change',
  PASSWORD_RESET: 'password_reset',
  ROLE_CHANGE: 'role_change',
  USER_ACTIVATED: 'user_activated',
  USER_DEACTIVATED: 'user_deactivated',
  GUIDE_CREATED: 'guide_created',
  GUIDE_UPDATED: 'guide_updated',
  GUIDE_PUBLISHED: 'guide_published',
  GUIDE_UNPUBLISHED: 'guide_unpublished',
  GUIDE_SOFT_DELETED: 'guide_soft_deleted',
  GUIDE_CATEGORY_CREATED: 'guide_category_created',
  VIDEO_UPSERT: 'video_upsert',
};

export { ACTIONS };

export async function writeAudit({
  actorUserId,
  action,
  entityType = 'user',
  entityId = null,
  metadata = null,
  req = null,
}) {
  const ip = req?.ip || req?.connection?.remoteAddress || null;
  const ua = req?.get?.('user-agent') || null;
  await pool.query(
    `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata, ip, user_agent)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::inet, $7)`,
    [
      actorUserId,
      action,
      entityType,
      entityId,
      metadata ? JSON.stringify(metadata) : null,
      ip,
      ua,
    ],
  );
}
