import { describe, expect, it } from 'vitest'

import { computeInvoiceAmounts } from '@/src/modules/facturacion/domain/compute-invoice'
import {
  buildLedgerTiles,
  draftGaps,
  duplicateAsDraft,
  filterLedger,
  ledgerDate,
  ledgerRowStatus,
  recentToDuplicate,
} from '@/src/modules/facturacion/domain/ledger'
import { makeInvoice } from '@/src/modules/facturacion/domain/test-fixtures'
import type { Invoice } from '@/src/modules/facturacion/domain/types'

const today = '2026-12-03'

function issued(id: string, overrides: Partial<Invoice> = {}): Invoice {
  return makeInvoice({ id, invoiceNumber: `F-2026-${id}`, issueDate: '2026-12-01', dueDate: '2026-12-31', ...overrides })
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

const noClient = { counterpartyName: '', counterpartyTaxId: '', counterpartyAddress: '' }

const invoices: Invoice[] = [
  issued('pend', { ...computeInvoiceAmounts(100000, 7, 0) }),
  issued('venc', { issueDate: '2026-11-01', dueDate: '2026-12-01', ...computeInvoiceAmounts(50000, 7, 0) }),
  issued('cobr', { paymentDate: '2026-12-02', ...computeInvoiceAmounts(20000, 7, 0) }),
  issued('nov', { issueDate: '2026-11-10', dueDate: '2026-12-10', paymentDate: '2026-11-20', ...computeInvoiceAmounts(80000, 7, 0) }),
  makeInvoice({ id: 'rect', kind: 'rectificativa', series: 'R', invoiceNumber: 'R-2026-0001', issueDate: '2026-12-02', dueDate: '2026-12-02', rectifies: 'cobr', ...computeInvoiceAmounts(-5000, 7, 0) }),
  draft('b1', noClient),
  draft('b2', { counterpartyAddress: '' }),
]

describe('buildLedgerTiles', () => {
  const tiles = buildLedgerTiles(invoices, today)

  it('pendiente: emitidas ordinarias sin cobrar, vencidas incluidas', () => {
    expect(tiles.pending).toEqual({ cents: 107000 + 53500, count: 2 })
  })

  it('vencido: solo las que pasaron su vencimiento', () => {
    expect(tiles.overdue).toEqual({ cents: 53500, count: 1 })
  })

  it('borradores, y cuántos no tienen cliente todavía', () => {
    expect(tiles.drafts).toEqual({ count: 2, withoutClient: 1 })
  })

  it('facturado del mes: base emitida del mes en curso (rectificativas restan) frente al mes anterior', () => {
    // dic: 100000 + 20000 − 5000 = 115000; nov: 50000 + 80000 = 130000
    expect(tiles.month).toEqual({ cents: 115000, previousCents: 130000, changePercent: -12 })
  })

  it('sin facturación el mes anterior no hay porcentaje que comparar', () => {
    const onlyDecember = invoices.filter((invoice) => invoice.issueDate >= '2026-12-01')
    expect(buildLedgerTiles(onlyDecember, today).month.changePercent).toBeNull()
  })

  it('en enero compara con diciembre del año anterior', () => {
    const january = [issued('ene', { issueDate: '2027-01-05' }), issued('dic', { issueDate: '2026-12-20' })]
    expect(buildLedgerTiles(january, '2027-01-10').month).toMatchObject({ cents: 100000, previousCents: 100000, changePercent: 0 })
  })
})

describe('filterLedger', () => {
  const ids = (list: Invoice[]) => list.map((invoice) => invoice.id)

  it('todas: primero los borradores, luego las emitidas de la más reciente a la más antigua', () => {
    expect(ids(filterLedger(invoices, 'todas', today))).toEqual(['b1', 'b2', 'rect', 'pend', 'cobr', 'nov', 'venc'])
  })

  it('cada cifra filtra lo que cuenta', () => {
    expect(ids(filterLedger(invoices, 'pendientes', today))).toEqual(['pend', 'venc'])
    expect(ids(filterLedger(invoices, 'vencidas', today))).toEqual(['venc'])
    expect(ids(filterLedger(invoices, 'borradores', today))).toEqual(['b1', 'b2'])
    expect(ids(filterLedger(invoices, 'mes', today))).toEqual(['rect', 'pend', 'cobr'])
  })

  it('la búsqueda se suma al filtro', () => {
    const named = [...invoices, issued('otro', { counterpartyName: 'Bodega El Grifo SA' })]
    expect(ids(filterLedger(named, 'pendientes', today, 'grifo'))).toEqual(['otro'])
  })
})

describe('draftGaps', () => {
  it('sin cliente, eso es lo único que se pide (el cliente trae NIF y domicilio)', () => {
    expect(draftGaps(draft('x', noClient))).toEqual(['cliente'])
  })

  it('con cliente, señala cada dato que falta para poder emitir', () => {
    expect(draftGaps(draft('x', { counterpartyTaxId: 'ABC', counterpartyAddress: ' ', concept: '', ...computeInvoiceAmounts(0, 7, 0) }))).toEqual([
      'nif',
      'domicilio',
      'concepto',
      'importe',
    ])
  })

  it('un borrador completo no tiene huecos', () => {
    expect(draftGaps(draft('x'))).toEqual([])
  })
})

describe('duplicar una reciente', () => {
  it('ofrece las últimas emitidas ordinarias, sin repetir cliente y concepto', () => {
    const list = [
      issued('a', { issueDate: '2026-11-01' }),
      issued('b', { issueDate: '2026-12-01' }),
      issued('c', { issueDate: '2026-11-15', concept: 'Otro trabajo' }),
      makeInvoice({ id: 'r', kind: 'rectificativa', series: 'R', issueDate: '2026-12-02' }),
      draft('d'),
    ]
    expect(recentToDuplicate(list, 5).map((invoice) => invoice.id)).toEqual(['b', 'c'])
    expect(recentToDuplicate(list, 1).map((invoice) => invoice.id)).toEqual(['b'])
  })

  it('el duplicado es un borrador nuevo con cliente, líneas e importes; fechas de hoy y sin historia', () => {
    const source = issued('src', { paymentDate: '2026-12-02', review: 'revisada', dateReason: 'Olvido' })
    const copy = duplicateAsDraft(source, today)

    expect(copy).toMatchObject({
      status: 'borrador',
      kind: 'ordinaria',
      invoiceNumber: '',
      series: '',
      sequence: null,
      issueDate: today,
      dueDate: '2027-01-02',
      counterpartyName: source.counterpartyName,
      concept: source.concept,
      totalCents: source.totalCents,
      paymentDate: null,
      review: 'pendiente',
      dateReason: '',
      issuedAt: null,
      issuer: null,
      rectifies: null,
      rectificationCode: null,
    })
    expect(copy).not.toHaveProperty('id')
    expect(copy.lines.map((line) => line.id)).not.toEqual(source.lines.map((line) => line.id))
    expect(copy.lines.map(({ description, quantity, unitPriceCents }) => ({ description, quantity, unitPriceCents }))).toEqual(
      source.lines.map(({ description, quantity, unitPriceCents }) => ({ description, quantity, unitPriceCents }))
    )
  })
})

describe('ledgerRowStatus', () => {
  it('un borrador es borrador, y una corrección, corrección (ni se cobra ni vence)', () => {
    expect(ledgerRowStatus(draft('b'), today)).toEqual({ kind: 'borrador' })
    expect(ledgerRowStatus(makeInvoice({ kind: 'rectificativa', dueDate: '2026-01-01' }), today)).toEqual({ kind: 'correccion' })
  })

  it('cobrada aunque ya hubiera vencido', () => {
    expect(ledgerRowStatus(issued('x', { dueDate: '2026-11-01', paymentDate: '2026-11-20' }), today)).toEqual({ kind: 'cobrada' })
  })

  it('vencida con los días que lleva; sin vencer, los días que faltan (0 = hoy)', () => {
    expect(ledgerRowStatus(issued('x', { dueDate: '2026-11-30' }), today)).toEqual({ kind: 'vencida', days: 3 })
    expect(ledgerRowStatus(issued('x', { dueDate: today }), today)).toEqual({ kind: 'vence', days: 0 })
    expect(ledgerRowStatus(issued('x', { dueDate: '2026-12-31' }), today)).toEqual({ kind: 'vence', days: 28 })
  })
})

describe('ledgerDate', () => {
  it('día y mes en el año en curso; con año si es de otro', () => {
    expect(ledgerDate('2026-12-03', today)).toBe('03/12')
    expect(ledgerDate('2025-11-28', today)).toBe('28/11/25')
  })
})
