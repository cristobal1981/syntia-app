import { extractModelCodeFromLabel } from '@/src/modules/obligaciones/domain/fiscal-model-guide'
import {
  getObligacionDeadlineStatus,
  resolveObligacionDeadline,
  type ObligacionDeadlineStatus,
} from '@/src/modules/obligaciones/domain/resolve-obligacion-deadline'
import type { ObligacionListRow } from '@/src/modules/obligaciones/domain/sort-obligaciones-list'
import { isTaskClosed } from '@/src/modules/tramites/domain/map-task-state'

export type ObligacionListRowWithDeadline = ObligacionListRow & {
  deadline: Date | null
  deadlineStatus: ObligacionDeadlineStatus
}

export function attachObligacionDeadlineInfo(
  rows: ObligacionListRow[]
): ObligacionListRowWithDeadline[] {
  return rows.map((row) => {
    const modelCode = extractModelCodeFromLabel(row.name)
    const deadline = modelCode
      ? resolveObligacionDeadline(modelCode, row.periodLabel, row.year)
      : null

    return {
      ...row,
      deadline,
      deadlineStatus: getObligacionDeadlineStatus(deadline, isTaskClosed(row.state)),
    }
  })
}
