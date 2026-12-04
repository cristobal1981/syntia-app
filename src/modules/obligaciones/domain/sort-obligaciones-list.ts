import { formatObligacionPeriodLabel } from '@/src/modules/obligaciones/domain/format-obligacion-period-label'
import type {
  ObligacionTask,
  ObligacionYear,
} from '@/src/modules/obligaciones/domain/types'

export type ObligacionListRow = ObligacionTask & {
  year: number
  yearLabel: string
  periodLabel: string
  periodSortKey: readonly [number, number, string]
}

export function flattenObligacionesYear(year: ObligacionYear): ObligacionListRow[] {
  const rows: ObligacionListRow[] = []

  for (const period of year.periods) {
    for (const task of period.tasks) {
      const periodDisplay = formatObligacionPeriodLabel(period.label, task.name)

      rows.push({
        ...task,
        year: year.year,
        yearLabel: year.label,
        periodLabel: periodDisplay.label,
        periodSortKey: periodDisplay.sortKey,
      })
    }
  }

  return rows
}
