import { notificationMatchesTramiteRecord } from '@/src/modules/portal/domain/compute-portal-notifications'
import type { PortalNotification } from '@/src/modules/portal/domain/portal-notifications-types'
import { getTramiteListItemStateBadge } from '@/src/modules/tramites/domain/filter-tramites'
import { formatAssigneesLabel } from '@/src/modules/tramites/domain/format-assignees'
import type { TramiteListItem } from '@/src/modules/tramites/domain/merge-tramites-list'
import { getTramiteListRecordKind } from '@/src/modules/tramites/domain/merge-tramites-list'

/**
 * Lo que los avisos ya saben de la cabecera de un trámite: el estado nuevo (aviso de cambio de
 * estado) y quién lo lleva ahora (aviso de cambio de responsable). La prioridad no tiene aviso.
 */
export type TramiteHeaderExpectation = {
  stateLabel?: string
  assigneeLabel?: string
}

/** Lo que dicen los avisos pendientes de este trámite sobre su cabecera (vacío si no hay ninguno). */
export function tramiteHeaderExpectation(
  notifications: readonly PortalNotification[],
  item: TramiteListItem
): TramiteHeaderExpectation {
  const recordKind = getTramiteListRecordKind(item)
  const forItem = notifications.filter((notification) =>
    notificationMatchesTramiteRecord(notification, recordKind, item.id)
  )
  const status = forItem.find((notification) => notification.reason === 'status_change')
  const assignee = forItem.find((notification) => notification.reason === 'assignee_change')
  return {
    stateLabel: status?.newStateLabel,
    assigneeLabel: assignee?.assigneeLabel,
  }
}

/**
 * ¿Los datos de la lista van por detrás del aviso que se acaba de abrir? El drawer pinta la cabecera
 * con el elemento de la lista, que se pone al día con el refresco de la página unos segundos después
 * del aviso: enseñarla tal cual era ver el estado o el responsable viejo y que cambiara solo. Con
 * `true` en un campo, el drawer lo deja en esqueleto hasta que coincida (o hasta el plazo).
 */
export function tramiteHeaderBehind(
  item: TramiteListItem,
  expectation: TramiteHeaderExpectation
): { state: boolean; assignees: boolean } {
  return {
    state:
      Boolean(expectation.stateLabel) &&
      getTramiteListItemStateBadge(item).label !== expectation.stateLabel,
    assignees:
      Boolean(expectation.assigneeLabel) &&
      formatAssigneesLabel(item.assignees) !== expectation.assigneeLabel,
  }
}
