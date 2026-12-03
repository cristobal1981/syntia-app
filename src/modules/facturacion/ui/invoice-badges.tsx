import { facturacion } from '@/content/facturacion'
import { ledgerRowStatus } from '@/src/modules/facturacion/domain/ledger'
import type { Invoice } from '@/src/modules/facturacion/domain/types'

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
