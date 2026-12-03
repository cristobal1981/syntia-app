import type { PortalRole } from '@/src/modules/auth/domain/types'

/** Los roles del portal, en un solo sitio: antes había dos listas y una no tenía `worker`. */
const PORTAL_ROLES: readonly PortalRole[] = ['advisor', 'admin', 'client', 'worker']

/** El rol si es uno de los del portal (sin distinguir mayúsculas); si no, `null`. */
export function parsePortalRole(role: unknown): PortalRole | null {
  if (typeof role !== 'string' || !role) return null
  const normalized = role.toLowerCase()
  return PORTAL_ROLES.includes(normalized as PortalRole) ? (normalized as PortalRole) : null
}
