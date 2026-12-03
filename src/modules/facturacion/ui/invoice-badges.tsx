import { Lock } from 'lucide-react'

import { facturacion } from '@/content/facturacion'
import { isLocked } from '@/src/modules/facturacion/domain/invoice-rules'
import { ledgerRowStatus } from '@/src/modules/facturacion/domain/ledger'
import { paymentStatus } from '@/src/modules/facturacion/domain/payment-status'
import type { Invoice } from '@/src/modules/facturacion/domain/types'

const PILL_TONE = { pagada: 'done', pendiente: 'pending', vencida: 'canceled' } as const

export function Pill({
  tone,
  children,
  icon,
}: {
  tone: 'done' | 'pending' | 'canceled' | 'neutral'
  children: React.ReactNode
  icon?: React.ReactNode
}) {
  const toneClass = tone === 'neutral' ? 'bg-muted text-muted-foreground' : `badge-status-${tone}`
  return (
    <span className={`${toneClass} inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap`}>
      {icon}
      {children}
    </span>
  )
}

function PaymentPill({ invoice, today }: { invoice: Invoice; today: string }) {
  const status = paymentStatus(invoice, today)
  return <Pill tone={PILL_TONE[status]}>{facturacion.invoices.status[status]}</Pill>
}

/**
 * Un único estado por fila de la lista: borrador, rectificativa o, en el resto, si está cobrada,
 * pendiente o vencida. «Rectificada» y la revisión se ven en la ficha, no en cada fila.
 */
export function InvoiceStatusPill({ invoice, today }: { invoice: Invoice; today: string }) {
  const lifecycle = facturacion.lifecycle
  if (invoice.status === 'borrador') return <Pill tone="pending">{lifecycle.status.borrador}</Pill>
  if (invoice.kind === 'rectificativa') return <Pill tone="neutral">{lifecycle.kind.rectificativa}</Pill>
  return <PaymentPill invoice={invoice} today={today} />
}

/** Estado de vida de la factura: borrador, expedida (con candado) o rectificativa. */
export function LifecyclePills({ invoice, rectified = false }: { invoice: Invoice; rectified?: boolean }) {
  const copy = facturacion.lifecycle

  if (invoice.status === 'borrador') return <Pill tone="pending">{copy.status.borrador}</Pill>

  return (
    <>
      <Pill tone="done" icon={isLocked(invoice) ? <Lock className="size-3" aria-hidden /> : undefined}>
        {copy.status.definitiva}
      </Pill>
      {invoice.kind === 'rectificativa' ? <Pill tone="neutral">{copy.kind.rectificativa}</Pill> : null}
      {rectified ? <Pill tone="canceled">{copy.rectified}</Pill> : null}
    </>
  )
}

/** Estado de una factura en la lista y en su panel: borrador, corrección, cobrada o los días de su vencimiento. */
export function LedgerStatusPill({ invoice, today }: { invoice: Invoice; today: string }) {
  const status = ledgerRowStatus(invoice, today)
  const text = facturacion.ledger.status
  switch (status.kind) {
    case 'borrador':
      return <Pill tone="neutral">{text.borrador}</Pill>
    case 'correccion':
      return <Pill tone="neutral">{text.correccion}</Pill>
    case 'cobrada':
      return <Pill tone="done">{text.cobrada}</Pill>
    case 'vencida':
      return <Pill tone="canceled">{text.vencida(status.days)}</Pill>
    case 'vence':
      return <Pill tone="neutral">{status.days === 0 ? text.venceHoy : text.vence(status.days)}</Pill>
  }
}
