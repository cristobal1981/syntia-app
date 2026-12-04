import { describe, expect, it } from 'vitest'

import { buildIssueRecord, invoiceRecordType, lastRecordOf, recordTrail, type InvoiceRecord } from '@/src/modules/facturacion/domain/invoice-record'
import { DEMO_ISSUER } from '@/src/modules/facturacion/domain/issuer'
import { makeInvoice } from '@/src/modules/facturacion/domain/test-fixtures'

const now = new Date('2026-12-03T10:42:18.000Z')

function record(overrides: Partial<InvoiceRecord> = {}): InvoiceRecord {
  return {
    id: 'rec-1',
    kind: 'alta',
    invoiceId: 'inv-0',
    issuerTaxId: DEMO_ISSUER.taxId,
    invoiceNumber: 'F-2026-0001',
    issueDate: '2026-01-10',
    invoiceType: 'F1',
    taxCents: 7000,
    totalCents: 107000,
    generatedAt: '2026-01-10T10:00:00.000Z',
    previousRecordId: null,
    previousHash: null,
    hash: null,
    ...overrides,
  }
}

describe('invoiceRecordType', () => {
  it('una ordinaria es F1 (factura completa)', () => {
    expect(invoiceRecordType(makeInvoice())).toBe('F1')
  })

  it('una rectificativa toma el tipo de su motivo', () => {
    expect(invoiceRecordType(makeInvoice({ kind: 'rectificativa', rectificationCode: 'R3' }))).toBe('R3')
  })

  it('una rectificativa sin motivo tipificado (datos antiguos) cae en R4, el resto de causas', () => {
    expect(invoiceRecordType(makeInvoice({ kind: 'rectificativa', rectificationCode: null }))).toBe('R4')
  })
})

describe('buildIssueRecord', () => {
  it('copia los datos de la factura emitida y sella el momento', () => {
    const invoice = makeInvoice({ id: 'inv-9', invoiceNumber: 'F-2026-0009', issueDate: '2026-12-03' })
    const result = buildIssueRecord(invoice, [], { id: 'rec-9', now })

    expect(result).toEqual({
      id: 'rec-9',
      kind: 'alta',
      invoiceId: 'inv-9',
      issuerTaxId: DEMO_ISSUER.taxId,
      invoiceNumber: 'F-2026-0009',
      issueDate: '2026-12-03',
      invoiceType: 'F1',
      taxCents: invoice.taxCents,
      totalCents: invoice.totalCents,
      generatedAt: '2026-12-03T10:42:18.000Z',
      previousRecordId: null,
      previousHash: null,
      hash: null,
    })
  })

  it('se encadena al último registro del mismo emisor y arrastra su huella', () => {
    const previous = [record({ id: 'rec-1' }), record({ id: 'rec-2', hash: 'abc' })]
    const result = buildIssueRecord(makeInvoice({ id: 'inv-3' }), previous, { id: 'rec-3', now })

    expect(result.previousRecordId).toBe('rec-2')
    expect(result.previousHash).toBe('abc')
    expect(result.hash).toBeNull()
  })

  it('no se encadena a registros de otro emisor', () => {
    const previous = [record({ id: 'rec-otro', issuerTaxId: 'B00000000' })]
    expect(buildIssueRecord(makeInvoice(), previous, { id: 'rec-2', now }).previousRecordId).toBeNull()
  })

  it('toma el NIF de los datos del emisor congelados en la factura, no de los actuales', () => {
    const invoice = makeInvoice({ issuer: { ...DEMO_ISSUER, taxId: '12345678Z' } })
    expect(buildIssueRecord(invoice, [], { id: 'rec-1', now }).issuerTaxId).toBe('12345678Z')
  })

  it('se niega con un borrador: solo se registra lo emitido', () => {
    const draft = makeInvoice({ status: 'borrador', invoiceNumber: '', sequence: null, issuedAt: null, issuer: null })
    expect(() => buildIssueRecord(draft, [], { id: 'rec-1', now })).toThrow()
  })

  it('tampoco registra un borrador aunque ya lleve los datos del emisor', () => {
    const draft = makeInvoice({ status: 'borrador', invoiceNumber: '', sequence: null, issuedAt: null })
    expect(() => buildIssueRecord(draft, [], { id: 'rec-1', now })).toThrow()
  })
})

describe('lastRecordOf', () => {
  it('devuelve el más reciente del emisor, o null si no hay ninguno', () => {
    const records = [record({ id: 'a' }), record({ id: 'b', issuerTaxId: 'otro' }), record({ id: 'c' })]
    expect(lastRecordOf(records, DEMO_ISSUER.taxId)?.id).toBe('c')
    expect(lastRecordOf(records, 'nadie')).toBeNull()
  })
})

describe('recordTrail', () => {
  it('los registros de una factura, cada uno con el anterior al que se encadena', () => {
    const records = [
      record({ id: 'r1', invoiceId: 'a' }),
      record({ id: 'r2', invoiceId: 'b', previousRecordId: 'r1' }),
      record({ id: 'r3', invoiceId: 'c', previousRecordId: 'r2' }),
    ]
    expect(recordTrail(records, 'b')).toEqual([{ record: records[1], previous: records[0] }])
    expect(recordTrail(records, 'a')).toEqual([{ record: records[0], previous: null }])
  })

  it('una factura sin registro (un borrador) no tiene rastro', () => {
    expect(recordTrail([record({ invoiceId: 'a' })], 'borrador')).toEqual([])
  })

  it('si el anterior ya no está entre los registros, queda sin enlazar en vez de fallar', () => {
    expect(recordTrail([record({ id: 'r2', invoiceId: 'b', previousRecordId: 'perdido' })], 'b')[0].previous).toBeNull()
  })
})
