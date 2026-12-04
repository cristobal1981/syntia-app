import { buildPendingSummary } from '@/src/modules/facturacion/domain/dashboard'
import { addDaysIso, daysBetweenIso } from '@/src/modules/facturacion/domain/dates'
import { accountedInvoices } from '@/src/modules/facturacion/domain/invoice-rules'
import { daysOverdue, DEFAULT_PAYMENT_TERM_DAYS, paymentStatus } from '@/src/modules/facturacion/domain/payment-status'
import { invoiceMatchesQuery, normalizeForSearch } from '@/src/modules/facturacion/domain/search'
import { isValidTaxId } from '@/src/modules/facturacion/domain/tax-id'
import type { Invoice, InvoiceDraft } from '@/src/modules/facturacion/domain/types'

/** Cifras del inicio de Facturación; cada una es también un filtro de la lista. */
export type LedgerTiles = {
  pending: { cents: number; count: number }
  overdue: { cents: number; count: number }
  drafts: { count: number; withoutClient: number }
  /** Base emitida del mes en curso frente al anterior; sin mes anterior no hay porcentaje. */
  month: { cents: number; previousCents: number; changePercent: number | null }
}

export type LedgerFilter = 'todas' | 'pendientes' | 'vencidas' | 'borradores' | 'mes'

export const LEDGER_FILTERS: readonly LedgerFilter[] = ['todas', 'pendientes', 'vencidas', 'borradores', 'mes']

/** Lo que falta en un borrador para poder emitirlo. Sin cliente solo se pide el cliente. */
export type DraftGap = 'cliente' | 'nif' | 'domicilio' | 'concepto' | 'importe'

function monthKey(isoDate: string): string {
  return isoDate.slice(0, 7)
}

function previousMonthKey(isoDate: string): string {
  const year = Number(isoDate.slice(0, 4))
  const month = Number(isoDate.slice(5, 7))
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`
}

function baseInMonth(invoices: Invoice[], key: string): number {
  return accountedInvoices(invoices)
    .filter((invoice) => monthKey(invoice.issueDate) === key)
    .reduce((total, invoice) => total + invoice.baseCents, 0)
}

function hasClient(invoice: Pick<Invoice, 'counterpartyName'>): boolean {
  return invoice.counterpartyName.trim() !== ''
}

export function buildLedgerTiles(invoices: Invoice[], today: string): LedgerTiles {
  const pending = buildPendingSummary(invoices, today)
  const drafts = invoices.filter((invoice) => invoice.status === 'borrador')
  const cents = baseInMonth(invoices, monthKey(today))
  const previousCents = baseInMonth(invoices, previousMonthKey(today))

  return {
    pending: { cents: pending.pendingCents, count: pending.pendingCount },
    overdue: { cents: pending.overdueCents, count: pending.overdueCount },
    drafts: { count: drafts.length, withoutClient: drafts.filter((invoice) => !hasClient(invoice)).length },
    month: {
      cents,
      previousCents,
      changePercent: previousCents === 0 ? null : Math.round(((cents - previousCents) / previousCents) * 100),
    },
  }
}

function matchesFilter(invoice: Invoice, filter: LedgerFilter, today: string): boolean {
  const isIssued = invoice.status === 'definitiva'
  switch (filter) {
    case 'todas':
      return true
    case 'borradores':
      return !isIssued
    case 'mes':
      return isIssued && monthKey(invoice.issueDate) === monthKey(today)
    case 'pendientes':
      return isIssued && invoice.kind === 'ordinaria' && paymentStatus(invoice, today) !== 'pagada'
    case 'vencidas':
      return isIssued && invoice.kind === 'ordinaria' && paymentStatus(invoice, today) === 'vencida'
  }
}

/** La lista del inicio: primero los borradores y luego las emitidas, de la más reciente a la más antigua. */
export function filterLedger(invoices: Invoice[], filter: LedgerFilter, today: string, query = ''): Invoice[] {
  const visible = invoices.filter((invoice) => matchesFilter(invoice, filter, today) && invoiceMatchesQuery(invoice, query))
  const drafts = visible.filter((invoice) => invoice.status === 'borrador')
  const issued = visible
    .filter((invoice) => invoice.status === 'definitiva')
    .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.invoiceNumber.localeCompare(a.invoiceNumber))
  return [...drafts, ...issued]
}

export function draftGaps(
  invoice: Pick<Invoice, 'counterpartyName' | 'counterpartyTaxId' | 'counterpartyAddress' | 'concept' | 'baseCents'>
): DraftGap[] {
  if (!hasClient(invoice)) return ['cliente']
  const gaps: DraftGap[] = []
  if (!isValidTaxId(invoice.counterpartyTaxId)) gaps.push('nif')
  if (!invoice.counterpartyAddress.trim()) gaps.push('domicilio')
  if (!invoice.concept.trim()) gaps.push('concepto')
  if (invoice.baseCents <= 0) gaps.push('importe')
  return gaps
}

/** Las últimas emitidas ordinarias para «Duplicar una reciente», una por cliente y concepto. */
export function recentToDuplicate(invoices: Invoice[], limit: number): Invoice[] {
  const seen = new Set<string>()
  const result: Invoice[] = []
  const candidates = invoices
    .filter((invoice) => invoice.status === 'definitiva' && invoice.kind === 'ordinaria')
    .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.invoiceNumber.localeCompare(a.invoiceNumber))

  for (const invoice of candidates) {
    const key = `${normalizeForSearch(invoice.counterpartyName)}|${normalizeForSearch(invoice.concept)}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push(invoice)
    if (result.length === limit) break
  }
  return result
}

/** Borrador nuevo a partir de una emitida: mismo cliente, líneas e importes; fechas de hoy y sin historia. */
export function duplicateAsDraft(source: Invoice, today: string): InvoiceDraft {
  return {
    invoiceNumber: '',
    status: 'borrador',
    kind: 'ordinaria',
    series: '',
    sequence: null,
    issueDate: today,
    dueDate: addDaysIso(today, DEFAULT_PAYMENT_TERM_DAYS),
    dateReason: '',
    operationDate: '',
    counterpartyName: source.counterpartyName,
    counterpartyTaxId: source.counterpartyTaxId,
    counterpartyAddress: source.counterpartyAddress,
    counterpartyTerritory: source.counterpartyTerritory,
    counterpartyKind: source.counterpartyKind,
    taxNote: source.taxNote,
    concept: source.concept,
    lines: source.lines.map((line, index) => ({ ...line, id: `copia-${source.id}-l${index + 1}` })),
    categoryId: source.categoryId,
    regime: source.regime,
    baseCents: source.baseCents,
    taxRate: source.taxRate,
    taxCents: source.taxCents,
    withholdingRate: source.withholdingRate,
    withholdingCents: source.withholdingCents,
    totalCents: source.totalCents,
    paymentDate: null,
    paymentMethod: source.paymentMethod,
    review: 'pendiente',
    rectifies: null,
    rectificationReason: '',
    rectificationCode: null,
    issuedAt: null,
    issuer: null,
    source: 'manual',
  }
}

/** Lo que dice la columna «Estado» de una fila del inicio. */
export type LedgerRowStatus =
  | { kind: 'borrador' | 'correccion' | 'cobrada' }
  | { kind: 'vencida' | 'vence'; days: number }

export function ledgerRowStatus(invoice: Invoice, today: string): LedgerRowStatus {
  if (invoice.status === 'borrador') return { kind: 'borrador' }
  if (invoice.kind === 'rectificativa') return { kind: 'correccion' }
  const status = paymentStatus(invoice, today)
  if (status === 'pagada') return { kind: 'cobrada' }
  if (status === 'vencida') return { kind: 'vencida', days: daysOverdue(invoice, today) }
  return { kind: 'vence', days: daysBetweenIso(today, invoice.dueDate) }
}

/** Fecha corta de la lista: `03/12`, o `28/11/25` si no es del año en curso. */
export function ledgerDate(isoDate: string, today: string): string {
  const [year, month, day] = isoDate.split('-')
  return year === today.slice(0, 4) ? `${day}/${month}` : `${day}/${month}/${year.slice(2)}`
}
