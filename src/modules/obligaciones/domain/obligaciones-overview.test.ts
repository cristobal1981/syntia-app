import { describe, expect, it } from 'vitest'

import type { ObligacionListRowWithDeadline } from '@/src/modules/obligaciones/domain/categorize-obligaciones'
import { buildObligacionesOverview } from '@/src/modules/obligaciones/domain/obligaciones-overview'

function row(overrides: Partial<ObligacionListRowWithDeadline>): ObligacionListRowWithDeadline {
  return {
    id: 1,
    name: 'Modelo 303 - Cliente',
    state: '01_in_progress',
    attachmentCount: 0,
    year: 2026,
    yearLabel: '2026',
    periodLabel: 'Trimestre 1',
    periodSortKey: [1, 1, 'trimestre 1'],
    deadline: null,
    deadlineStatus: 'none',
    ...overrides,
  }
}

describe('buildObligacionesOverview', () => {
  it('pendientes: por fecha de vencimiento, las atrasadas primero y las sin fecha al final', () => {
    const { open } = buildObligacionesOverview([
      row({ id: 1, deadline: new Date(2026, 6, 20), deadlineStatus: 'onTrack' }),
      row({ id: 2, deadline: null }),
      row({ id: 3, deadline: new Date(2026, 3, 1), deadlineStatus: 'overdue' }),
      row({ id: 4, deadline: new Date(2026, 4, 20), deadlineStatus: 'dueSoon' }),
    ])

    expect(open.map((entry) => entry.id)).toEqual([3, 4, 1, 2])
  })

  it('pendientes sin fecha: el año más reciente y el periodo más reciente primero', () => {
    const { open } = buildObligacionesOverview([
      row({ id: 1, year: 2025, periodSortKey: [1, 4, 'trimestre 4'] }),
      row({ id: 2, year: 2026, periodSortKey: [1, 1, 'trimestre 1'] }),
      row({ id: 3, year: 2026, periodSortKey: [1, 2, 'trimestre 2'] }),
    ])

    expect(open.map((entry) => entry.id)).toEqual([3, 2, 1])
  })

  it('presentadas y canceladas no son pendientes: van a su año, del más reciente al más antiguo', () => {
    const { open, closedYears } = buildObligacionesOverview([
      row({ id: 1, state: '1_done', year: 2025, yearLabel: '2025' }),
      row({ id: 2, state: '01_in_progress' }),
      row({ id: 3, state: '1_canceled', year: 2026, yearLabel: '2026' }),
    ])

    expect(open.map((entry) => entry.id)).toEqual([2])
    expect(closedYears.map((group) => [group.year, group.rows.map((entry) => entry.id)])).toEqual([
      [2026, [3]],
      [2025, [1]],
    ])
  })

  it('dentro de un año, el periodo más reciente primero', () => {
    const { closedYears } = buildObligacionesOverview([
      row({ id: 1, state: '1_done', periodSortKey: [1, 1, 'trimestre 1'] }),
      row({ id: 2, state: '1_done', periodSortKey: [1, 3, 'trimestre 3'] }),
      row({ id: 3, state: '1_done', periodSortKey: [1, 2, 'trimestre 2'] }),
    ])

    expect(closedYears[0]?.rows.map((entry) => entry.id)).toEqual([2, 3, 1])
  })
})
