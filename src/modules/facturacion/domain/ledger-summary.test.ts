import { describe, expect, it } from 'vitest'

import { computeInvoiceAmounts } from '@/src/modules/facturacion/domain/compute-invoice'
import { ledgerSummary } from '@/src/modules/facturacion/domain/ledger-summary'
import { makeInvoice } from '@/src/modules/facturacion/domain/test-fixtures'
import type { Invoice } from '@/src/modules/facturacion/domain/types'

const today = '2026-12-03'

function issued(id: string, name: string, base: number, overrides: Partial<Invoice> = {}): Invoice {
  return makeInvoice({
    id,
    invoiceNumber: `F-2026-${id}`,
    counterpartyName: name,
    issueDate: '2026-12-01',
    dueDate: '2026-12-31',
    ...computeInvoiceAmounts(base, 7, 0),
    ...overrides,
  })
}

function draft(id: string, overrides: Partial<Invoice> = {}): Invoice {
  return makeInvoice({
    id,
    status: 'borrador',
    invoiceNumber: '',
    series: '',
    sequence: null,
    issuedAt: null,
    issuer: null,
    issueDate: today,
    ...overrides,
  })
}

describe('ledgerSummary · pendientes', () => {
  const invoices = [
    issued('a', 'Hotel', 100000, { dueDate: '2026-12-05' }), // vence en 2 días: 107000
    issued('b', 'Hotel', 50000, { dueDate: '2026-11-20' }), // vencida: 53500
    issued('c', 'Bodega', 120000, { dueDate: '2026-12-20' }), // 128400
    issued('d', 'Bodega', 10000, { paymentDate: '2026-12-02' }), // cobrada: no cuenta
    makeInvoice({ id: 'r', kind: 'rectificativa', counterpartyName: 'Hotel', ...computeInvoiceAmounts(-5000, 7, 0) }),
    draft('x'),
  ]
  const summary = ledgerSummary(invoices, 'pendientes', today)

  it('el total de lo que se espera cobrar, vencido incluido', () => {
    expect(summary).toMatchObject({ view: 'pendientes', total: { cents: 107000 + 53500 + 128400, count: 3 } })
  })

  it('lo que vence en los próximos 7 días (hoy incluido), sin contar lo ya vencido', () => {
    expect(summary).toMatchObject({ dueSoon: { cents: 107000, count: 1 } })
  })

  it('el cliente que más debe suma todas sus facturas pendientes', () => {
    expect(summary).toMatchObject({ topDebtor: { name: 'Hotel', cents: 160500 } })
  })

  it('el próximo vencimiento es el más cercano que aún no ha pasado', () => {
    expect(summary).toMatchObject({ nextDue: { name: 'Hotel', dueDate: '2026-12-05', days: 2 } })
  })

  it('sin nada pendiente: ceros y sin cliente ni vencimiento', () => {
    expect(ledgerSummary([draft('x')], 'pendientes', today)).toEqual({
      view: 'pendientes',
      total: { cents: 0, count: 0 },
      dueSoon: { cents: 0, count: 0 },
      topDebtor: null,
      nextDue: null,
    })
  })
})

describe('ledgerSummary · vencidas', () => {
  const invoices = [
    issued('a', 'Hotel', 100000, { dueDate: '2026-11-23' }), // 10 días
    issued('b', 'Bodega', 50000, { dueDate: '2026-11-03' }), // 30 días
    issued('c', 'Bodega', 10000, { dueDate: '2026-11-03', paymentDate: '2026-11-04' }),
    issued('d', 'Cabildo', 90000, { dueDate: '2026-12-20' }),
  ]
  const summary = ledgerSummary(invoices, 'vencidas', today)

  it('total vencido, la más antigua, quién debe más y el retraso medio', () => {
    expect(summary).toEqual({
      view: 'vencidas',
      total: { cents: 107000 + 53500, count: 2 },
      oldest: { name: 'Bodega', days: 30, invoiceNumber: 'F-2026-b' },
      topDebtor: { name: 'Hotel', cents: 107000 },
      averageDays: 20,
    })
  })

  it('sin vencidas no hay más antigua ni media', () => {
    expect(ledgerSummary([invoices[3]], 'vencidas', today)).toMatchObject({ oldest: null, topDebtor: null, averageDays: null })
  })
})

describe('ledgerSummary · borradores', () => {
  it('cuántos, su base, cuántos no se pueden emitir aún y el más antiguo', () => {
    const invoices = [
      draft('a', { ...computeInvoiceAmounts(30000, 7, 0), createdAt: '2026-11-25T09:00:00.000Z' }),
      draft('b', { counterpartyName: '', ...computeInvoiceAmounts(20000, 7, 0), createdAt: '2026-12-02T09:00:00.000Z' }),
      issued('c', 'Hotel', 99999),
    ]
    expect(ledgerSummary(invoices, 'borradores', today)).toEqual({
      view: 'borradores',
      count: 2,
      baseCents: 50000,
      incomplete: 1,
      oldestDays: 8,
    })
  })

  it('sin borradores, el más antiguo no existe', () => {
    expect(ledgerSummary([], 'borradores', today)).toMatchObject({ count: 0, oldestDays: null })
  })
})

describe('ledgerSummary · este mes', () => {
  it('facturado frente al mes anterior, cobrado, emitidas, IVA e IRPF del mes', () => {
    const invoices = [
      issued('a', 'Hotel', 100000, { ...computeInvoiceAmounts(100000, 7, 15) }),
      issued('b', 'Bodega', 20000, { paymentDate: '2026-12-02' }),
      issued('n', 'Bodega', 50000, { issueDate: '2026-11-10', paymentDate: '2026-12-01' }),
      makeInvoice({ id: 'r', kind: 'rectificativa', issueDate: '2026-12-02', ...computeInvoiceAmounts(-10000, 7, 0) }),
      draft('x'),
    ]
    expect(ledgerSummary(invoices, 'mes', today)).toEqual({
      view: 'mes',
      cents: 110000,
      previousCents: 50000,
      changePercent: 120,
      // Cobrado en diciembre: la de diciembre y la de noviembre cobrada ya en diciembre.
      collectedCents: 21400 + 53500,
      issuedCount: 3,
      taxCents: 7000 + 1400 - 700,
      withholdingCents: 15000,
    })
  })
})

describe('ledgerSummary · todas', () => {
  it('es el resumen general de siempre', () => {
    expect(ledgerSummary([issued('a', 'Hotel', 100000)], 'todas', today)).toMatchObject({
      view: 'todas',
      tiles: { pending: { cents: 107000, count: 1 } },
    })
  })
})
