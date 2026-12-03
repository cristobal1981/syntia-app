import { daysBetweenIso } from '@/src/modules/facturacion/domain/dates'
import { accountedInvoices } from '@/src/modules/facturacion/domain/invoice-rules'
import { buildLedgerTiles, draftGaps, filterLedger, type LedgerFilter, type LedgerTiles } from '@/src/modules/facturacion/domain/ledger'
import { daysOverdue, paymentStatus } from '@/src/modules/facturacion/domain/payment-status'
import type { Invoice } from '@/src/modules/facturacion/domain/types'

/** Ventana de «vence pronto»: hoy y los 7 días siguientes. */
const DUE_SOON_DAYS = 7

type Amount = { cents: number; count: number }
type Debtor = { name: string; cents: number }

/**
 * Lo que enseña la franja de arriba según el chip elegido. Siempre son cifras de la vista
 * entera (no dependen de la búsqueda) y la primera es el total de esa vista.
 */
export type LedgerSummary =
  | { view: 'todas'; tiles: LedgerTiles }
  | {
      view: 'pendientes'
      total: Amount
      dueSoon: Amount
      topDebtor: Debtor | null
      nextDue: { name: string; dueDate: string; days: number } | null
    }
  | {
      view: 'vencidas'
      total: Amount
      oldest: { name: string; days: number; invoiceNumber: string } | null
      topDebtor: Debtor | null
      averageDays: number | null
    }
  | { view: 'borradores'; count: number; baseCents: number; incomplete: number; oldestDays: number | null }
  | {
      view: 'mes'
      cents: number
      previousCents: number
      changePercent: number | null
      collectedCents: number
      issuedCount: number
      taxCents: number
      withholdingCents: number
    }

const sumTotals = (invoices: Invoice[]): Amount => ({
  cents: invoices.reduce((total, invoice) => total + invoice.totalCents, 0),
  count: invoices.length,
})

/** El cliente con más importe entre estas facturas; a igualdad, por orden alfabético. */
function topDebtor(invoices: Invoice[]): Debtor | null {
  const byName = new Map<string, number>()
  for (const invoice of invoices) {
    const name = invoice.counterpartyName.trim()
    byName.set(name, (byName.get(name) ?? 0) + invoice.totalCents)
  }
  let best: Debtor | null = null
  for (const [name, cents] of byName) {
    if (!best || cents > best.cents || (cents === best.cents && name.localeCompare(best.name, 'es') < 0)) best = { name, cents }
  }
  return best
}

function pendingSummary(invoices: Invoice[], today: string): LedgerSummary {
  const pending = filterLedger(invoices, 'pendientes', today)
  const notYetDue = pending
    .filter((invoice) => paymentStatus(invoice, today) === 'pendiente')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.counterpartyName.localeCompare(b.counterpartyName, 'es'))
  const dueSoon = notYetDue.filter((invoice) => daysBetweenIso(today, invoice.dueDate) <= DUE_SOON_DAYS)
  const next = notYetDue[0]

  return {
    view: 'pendientes',
    total: sumTotals(pending),
    dueSoon: sumTotals(dueSoon),
    topDebtor: topDebtor(pending),
    nextDue: next ? { name: next.counterpartyName, dueDate: next.dueDate, days: daysBetweenIso(today, next.dueDate) } : null,
  }
}

function overdueSummary(invoices: Invoice[], today: string): LedgerSummary {
  const overdue = filterLedger(invoices, 'vencidas', today)
  const days = overdue.map((invoice) => daysOverdue(invoice, today))
  let oldestIndex = -1
  days.forEach((value, index) => {
    if (oldestIndex === -1 || value > days[oldestIndex]) oldestIndex = index
  })
  const oldest = overdue[oldestIndex]

  return {
    view: 'vencidas',
    total: sumTotals(overdue),
    oldest: oldest ? { name: oldest.counterpartyName, days: days[oldestIndex], invoiceNumber: oldest.invoiceNumber } : null,
    topDebtor: topDebtor(overdue),
    averageDays: days.length === 0 ? null : Math.round(days.reduce((total, value) => total + value, 0) / days.length),
  }
}

function draftsSummary(invoices: Invoice[], today: string): LedgerSummary {
  const drafts = invoices.filter((invoice) => invoice.status === 'borrador')
  const ages = drafts.map((invoice) => daysBetweenIso(invoice.createdAt.slice(0, 10), today))

  return {
    view: 'borradores',
    count: drafts.length,
    baseCents: drafts.reduce((total, invoice) => total + invoice.baseCents, 0),
    incomplete: drafts.filter((invoice) => draftGaps(invoice).length > 0).length,
    oldestDays: ages.length === 0 ? null : Math.max(...ages),
  }
}

function monthSummary(invoices: Invoice[], today: string): LedgerSummary {
  const month = today.slice(0, 7)
  const accounted = accountedInvoices(invoices)
  const issuedThisMonth = accounted.filter((invoice) => invoice.issueDate.slice(0, 7) === month)
  // Lo cobrado en el mes, se emitiera cuando se emitiera.
  const collected = accounted.filter((invoice) => invoice.kind === 'ordinaria' && invoice.paymentDate?.slice(0, 7) === month)
  const { cents, previousCents, changePercent } = buildLedgerTiles(invoices, today).month

  return {
    view: 'mes',
    cents,
    previousCents,
    changePercent,
    collectedCents: collected.reduce((total, invoice) => total + invoice.totalCents, 0),
    issuedCount: issuedThisMonth.length,
    taxCents: issuedThisMonth.reduce((total, invoice) => total + invoice.taxCents, 0),
    withholdingCents: issuedThisMonth.reduce((total, invoice) => total + invoice.withholdingCents, 0),
  }
}

export function ledgerSummary(invoices: Invoice[], view: LedgerFilter, today: string): LedgerSummary {
  switch (view) {
    case 'todas':
      return { view, tiles: buildLedgerTiles(invoices, today) }
    case 'pendientes':
      return pendingSummary(invoices, today)
    case 'vencidas':
      return overdueSummary(invoices, today)
    case 'borradores':
      return draftsSummary(invoices, today)
    case 'mes':
      return monthSummary(invoices, today)
  }
}
