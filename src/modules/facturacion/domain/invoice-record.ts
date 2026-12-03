import { DEFAULT_RECTIFICATION_CODE, type RectificationCode } from '@/src/modules/facturacion/domain/rectification-reasons'
import type { Invoice } from '@/src/modules/facturacion/domain/types'

/**
 * Tipo de factura del registro: F1 completa, F2 simplificada (reservado, aún no se
 * emiten) y R1 a R5 rectificativas según su motivo.
 */
export type InvoiceRecordType = 'F1' | 'F2' | RectificationCode | 'R5'

/**
 * Registro de facturación: se crea uno al emitir cada factura y nunca se modifica ni se
 * borra. `anulacion` queda reservado para cuando se anule una factura emitida por error.
 * `hash` y `previousHash` se reservan para la huella encadenada que exigirá Veri*factu:
 * hoy van vacíos.
 */
export type InvoiceRecord = {
  id: string
  kind: 'alta' | 'anulacion'
  invoiceId: string
  /** NIF del emisor tal como quedó congelado en la factura. */
  issuerTaxId: string
  invoiceNumber: string
  issueDate: string
  invoiceType: InvoiceRecordType
  taxCents: number
  totalCents: number
  /** Momento exacto en que se generó el registro (ISO). */
  generatedAt: string
  /** Registro anterior del mismo emisor; `null` en el primero. */
  previousRecordId: string | null
  previousHash: string | null
  hash: string | null
}

export function invoiceRecordType(invoice: Invoice): InvoiceRecordType {
  if (invoice.kind === 'ordinaria') return 'F1'
  return invoice.rectificationCode ?? DEFAULT_RECTIFICATION_CODE
}

/** El último registro de un emisor (los registros se guardan en el orden en que se crean). */
export function lastRecordOf(records: readonly InvoiceRecord[], issuerTaxId: string): InvoiceRecord | null {
  for (let index = records.length - 1; index >= 0; index -= 1) {
    if (records[index].issuerTaxId === issuerTaxId) return records[index]
  }
  return null
}

/** Registro de alta de una factura recién emitida, encadenado al anterior del mismo emisor. */
export function buildIssueRecord(
  invoice: Invoice,
  records: readonly InvoiceRecord[],
  context: { id: string; now: Date }
): InvoiceRecord {
  if (invoice.status !== 'definitiva' || !invoice.issuer) {
    throw new Error('Solo se registra una factura emitida')
  }

  const issuerTaxId = invoice.issuer.taxId
  const previous = lastRecordOf(records, issuerTaxId)

  return {
    id: context.id,
    kind: 'alta',
    invoiceId: invoice.id,
    issuerTaxId,
    invoiceNumber: invoice.invoiceNumber,
    issueDate: invoice.issueDate,
    invoiceType: invoiceRecordType(invoice),
    taxCents: invoice.taxCents,
    totalCents: invoice.totalCents,
    generatedAt: context.now.toISOString(),
    previousRecordId: previous?.id ?? null,
    previousHash: previous?.hash ?? null,
    hash: null,
  }
}

export type RecordLink = { record: InvoiceRecord; previous: InvoiceRecord | null }

/** Los registros de una factura, cada uno con el registro anterior del mismo emisor al que se encadena. */
export function recordTrail(records: readonly InvoiceRecord[], invoiceId: string): RecordLink[] {
  return records
    .filter((record) => record.invoiceId === invoiceId)
    .map((record) => ({
      record,
      previous: record.previousRecordId ? (records.find((candidate) => candidate.id === record.previousRecordId) ?? null) : null,
    }))
}
