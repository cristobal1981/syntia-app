import type { ObligacionListRowWithDeadline } from '@/src/modules/obligaciones/domain/categorize-obligaciones'
import { comparePeriodSortKeys } from '@/src/modules/obligaciones/domain/sort-obligacion-periods'
import { isTaskClosed } from '@/src/modules/tramites/domain/map-task-state'

export type ObligacionClosedYear = {
  year: number
  yearLabel: string
  rows: ObligacionListRowWithDeadline[]
}

export type ObligacionesOverview = {
  /** Por presentar: por vencimiento (las atrasadas quedan primero); las que no tienen fecha, al final. */
  open: ObligacionListRowWithDeadline[]
  /** Presentadas o canceladas, por año (el más reciente primero) y, dentro, el periodo más reciente primero. */
  closedYears: ObligacionClosedYear[]
}

const newestPeriodFirst = (a: ObligacionListRowWithDeadline, b: ObligacionListRowWithDeadline) =>
  b.year - a.year || comparePeriodSortKeys(b.periodSortKey, a.periodSortKey)

function compareOpen(a: ObligacionListRowWithDeadline, b: ObligacionListRowWithDeadline): number {
  if (a.deadline && b.deadline) return a.deadline.getTime() - b.deadline.getTime()
  if (a.deadline) return -1
  if (b.deadline) return 1
  return newestPeriodFirst(a, b)
}

/** Vista de la página de obligaciones: lo que queda por presentar y el histórico por año. */
export function buildObligacionesOverview(rows: readonly ObligacionListRowWithDeadline[]): ObligacionesOverview {
  const open: ObligacionListRowWithDeadline[] = []
  const byYear = new Map<number, ObligacionClosedYear>()

  for (const row of rows) {
    if (!isTaskClosed(row.state)) {
      open.push(row)
      continue
    }
    const group = byYear.get(row.year) ?? { year: row.year, yearLabel: row.yearLabel, rows: [] }
    group.rows.push(row)
    byYear.set(row.year, group)
  }

  const closedYears = [...byYear.values()].sort((a, b) => b.year - a.year)
  for (const group of closedYears) group.rows.sort(newestPeriodFirst)

  return { open: open.sort(compareOpen), closedYears }
}
