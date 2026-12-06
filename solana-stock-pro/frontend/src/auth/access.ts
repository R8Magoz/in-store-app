import type { User } from '../api/client';

/** True for a real admin account or Modo encargado elevation. */
export function canAccessAdmin(user: User | null | undefined): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return Boolean(user.elevated?.id);
}
