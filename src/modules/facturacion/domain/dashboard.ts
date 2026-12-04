import { accountedInvoices } from '@/src/modules/facturacion/domain/invoice-rules'
import { paymentStatus } from '@/src/modules/facturacion/domain/payment-status'
import type { Invoice } from '@/src/modules/facturacion/domain/types'

export type MonthlyPoint = { month: number; incomeCents: number }

/** Lo facturado (base de las facturas expedidas) en cada mes del año. */
export function buildMonthlySeries(invoices: Invoice[], year: number): MonthlyPoint[] {
  const points: MonthlyPoint[] = Array.from({ length: 12 }, (_, index) => ({
    month: index + 1,
    incomeCents: 0,
  }))

  for (const invoice of accountedInvoices(invoices)) {
    if (Number(invoice.issueDate.slice(0, 4)) !== year) continue
    const point = points[Number(invoice.issueDate.slice(5, 7)) - 1]
    point.incomeCents += invoice.baseCents
  }

  return points
}

export type PendingSummary = {
  pendingCents: number
  pendingCount: number
  overdueCents: number
  overdueCount: number
}

/** Lo pendiente de cobro a una fecha, y de ello lo ya vencido. Una corrección ni se cobra ni vence: no cuenta. */
export function buildPendingSummary(invoices: Invoice[], today: string): PendingSummary {
  const summary: PendingSummary = { pendingCents: 0, pendingCount: 0, overdueCents: 0, overdueCount: 0 }

  for (const invoice of accountedInvoices(invoices)) {
    if (invoice.kind !== 'ordinaria') continue
    const status = paymentStatus(invoice, today)
    if (status === 'pagada') continue

    summary.pendingCents += invoice.totalCents
    summary.pendingCount += 1
    if (status === 'vencida') {
      summary.overdueCents += invoice.totalCents
      summary.overdueCount += 1
    }
  }

  return summary
}

/**
 * Techo "redondo" (1, 2, 5 × 10ⁿ) por encima del valor, para el eje de un gráfico.
 * Con 0 o negativos devuelve un mínimo de 100 € para que el eje no se colapse.
 */
export function niceCeilCents(cents: number): number {
  const MIN = 10_000
  if (cents <= MIN) return MIN
  const magnitude = 10 ** Math.floor(Math.log10(cents))
  for (const step of [1, 2, 5, 10]) {
    if (step * magnitude >= cents) return step * magnitude
  }
  return 10 * magnitude
}
