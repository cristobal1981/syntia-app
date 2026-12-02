import { invalidatePortalCachesForEvent } from '@/src/modules/portal/infrastructure/portal-cache-invalidation'
import { resolveStatusChange, type PortalEventInput } from '@/src/modules/push/domain/portal-event'
import {
  getLastStatusLabel,
  insertPortalEvent,
  insertStatusPortalEventResolvedViaRpc,
} from '@/src/modules/push/infrastructure/portal-events.supabase'

/**
 * Guarda el evento y, si es nuevo, deja viejas las cachés del cliente que
 * cambian con él. Lo usan el webhook y los barridos, que crean eventos igual.
 */
export async function insertPortalEventAndInvalidate(
  event: PortalEventInput
): Promise<'created' | 'duplicate'> {
  const status = await insertPortalEvent(event)
  if (status === 'created') invalidatePortalCachesForEvent(event)
  return status
}

export type StatusEventInsertResult =
  | { status: 'ignored' }
  | { status: 'created' | 'duplicate'; event: PortalEventInput }

/**
 * Para un evento de cambio de estado: lee el último estado visible y guarda en una sola llamada
 * con `insert_portal_event_resolved` (ver esa función SQL). Si no está disponible, hace lo mismo
 * con el camino anterior (`getLastStatusLabel` + `resolveStatusChange` + `insertPortalEventAndInvalidate`).
 * El evento devuelto lleva `previousStateLabel` ya resuelto, para el push que sale después.
 */
export async function resolveAndInsertStatusEvent(
  event: PortalEventInput
): Promise<StatusEventInsertResult> {
  const viaRpc = await insertStatusPortalEventResolvedViaRpc(event)
  if (viaRpc) {
    if (viaRpc.status === 'ignored') return { status: 'ignored' }
    const resolved: PortalEventInput = { ...event, previousStateLabel: viaRpc.previousStateLabel }
    if (viaRpc.status === 'created') invalidatePortalCachesForEvent(resolved)
    return { status: viaRpc.status, event: resolved }
  }

  const lastLabel = await getLastStatusLabel(event.scope, event.recordId)
  const resolved = resolveStatusChange(event, lastLabel)
  if (!resolved) return { status: 'ignored' }

  const status = await insertPortalEventAndInvalidate(resolved)
  return { status, event: resolved }
}
