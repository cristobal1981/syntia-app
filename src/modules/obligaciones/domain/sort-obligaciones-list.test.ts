import { describe, expect, it } from 'vitest'

import { flattenObligacionesYear } from '@/src/modules/obligaciones/domain/sort-obligaciones-list'
import type { ObligacionYear } from '@/src/modules/obligaciones/domain/types'

describe('flattenObligacionesYear', () => {
  const year: ObligacionYear = {
    year: 2026,
    label: '2026',
    periods: [
      {
        key: 'mensuales',
        label: 'Mensuales',
        tasks: [
          { id: 1, name: 'Marzo - Cliente', state: 'done', attachmentCount: 2 },
          { id: 2, name: 'Abril - Cliente', state: '01_in_progress', attachmentCount: 0 },
        ],
      },
      {
        key: 'anuales',
        label: 'Anuales',
        tasks: [{ id: 3, name: 'Modelo 100 - Cliente', state: 'done', attachmentCount: 1 }],
      },
    ],
  }

  it('flattens every task across every period into one row array, carrying year/period metadata down onto each row', () => {
    const rows = flattenObligacionesYear(year)
    expect(rows).toHaveLength(3)
    expect(rows[0]).toMatchObject({ id: 1, year: 2026, yearLabel: '2026', periodLabel: 'Marzo' })
    expect(rows[2]).toMatchObject({ id: 3, periodLabel: 'Anuales' })
  })

  it('an empty year (no periods) flattens to an empty array', () => {
    expect(flattenObligacionesYear({ year: 2026, label: '2026', periods: [] })).toEqual([])
  })
})
