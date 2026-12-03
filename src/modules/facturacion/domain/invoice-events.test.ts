import { describe, expect, it } from 'vitest'

import { eventsOf, type InvoiceEvent } from '@/src/modules/facturacion/domain/invoice-events'

const event = (id: string, invoiceId: string | null): InvoiceEvent => ({
  id,
  at: `2026-12-0${id}T10:00:00.000Z`,
  invoiceId,
  type: 'modificada',
  summary: id,
})

describe('eventsOf', () => {
  it('solo los apuntes de esa factura, del más reciente al más antiguo', () => {
    const events = [event('1', 'a'), event('2', 'b'), event('3', 'a'), event('4', null)]
    expect(eventsOf(events, 'a').map((item) => item.id)).toEqual(['3', '1'])
  })

  it('no altera el historial original', () => {
    const events = [event('1', 'a'), event('2', 'a')]
    eventsOf(events, 'a')
    expect(events.map((item) => item.id)).toEqual(['1', '2'])
  })
})
