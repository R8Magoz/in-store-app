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
  UNIT_CREATED: 'unit_created',
  UNIT_UPDATED: 'unit_updated',
  UNIT_DEACTIVATED: 'unit_deactivated',
  UNIT_REORDERED: 'unit_reordered',
  FAMILY_CREATED: 'family_created',
  FAMILY_UPDATED: 'family_updated',
  FAMILY_DEACTIVATED: 'family_deactivated',
  FAMILY_REORDERED: 'family_reordered',
  SUPPLIER_CREATED: 'supplier_created',
  SUPPLIER_UPDATED: 'supplier_updated',
  SUPPLIER_DEACTIVATED: 'supplier_deactivated',
  SUPPLIER_MERGED: 'supplier_merged',
  PRODUCT_CREATED: 'product_created',
  PRODUCT_UPDATED: 'product_updated',
  PRODUCT_DEACTIVATED: 'product_deactivated',
  PRODUCT_SUPPLIERS_UPDATED: 'product_suppliers_updated',
  SETTINGS_UPDATED: 'settings_updated',
  STOCK_MERMA: 'stock_merma',
  STOCK_MOVEMENT: 'stock_movement',
  COUNT_SESSION_STARTED: 'count_session_started',
  COUNT_SESSION_CLOSED: 'count_session_closed',
  COUNT_SESSION_CANCELLED: 'count_session_cancelled',
  COUNT_SESSION_ABANDONED: 'count_session_abandoned',
  COUNT_SESSION_RESTORED_AS_SENT: 'count_session_restored_as_sent',
  COUNT_DISCARDED_CORRECTION_APPLIED: 'count_discarded_correction_applied',
  ORDER_CREATED: 'order_created',
  ORDER_RECEIVED: 'order_received',
  ORDER_REOPENED: 'order_reopened',
  ORDER_CANCELLED: 'order_cancelled',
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
