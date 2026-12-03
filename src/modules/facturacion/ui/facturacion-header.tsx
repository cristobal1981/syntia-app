'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { ChevronDown, Copy, Plus } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { facturacion } from '@/content/facturacion'
import { cn } from '@/lib/utils'
import { duplicateAsDraft, ledgerDate, recentToDuplicate } from '@/src/modules/facturacion/domain/ledger'
import { formatCents } from '@/src/modules/facturacion/domain/money'
import { activeHomeTab, HOME_TABS, invoiceEditHref, NEW_INVOICE_HREF } from '@/src/modules/facturacion/domain/sections'
import type { Invoice } from '@/src/modules/facturacion/domain/types'
import { localInvoicingRepository } from '@/src/modules/facturacion/infrastructure/local-invoice-store'
import { useFacturacion } from '@/src/modules/facturacion/ui/facturacion-provider'

const copy = facturacion.ledger
const RECENT_LIMIT = 6

/** Facturas, Clientes y Productos: la navegación de Facturación vive en su cabecera, no en el sidebar. */
export function FacturacionTabs() {
  const active = activeHomeTab(usePathname())

  return (
    <nav aria-label={facturacion.tabs.label} className="-mx-1 flex gap-1 overflow-x-auto px-1">
      {HOME_TABS.map((tab) => {
        const current = tab.id === active
        return (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={current ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-9 shrink-0 items-center rounded-full px-3.5 text-sm font-semibold transition-colors',
              'focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              current ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            {facturacion.tabs[tab.id]}
          </Link>
        )
      })}
    </nav>
  )
}

/** Empezar desde una factura reciente: el borrador hereda cliente, líneas e importes, con fecha de hoy. */
function DuplicateRecent({ invoices, today }: { invoices: Invoice[]; today: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const recent = useMemo(() => recentToDuplicate(invoices, RECENT_LIMIT), [invoices])
  const text = copy.duplicate

  async function duplicate(source: Invoice) {
    setBusyId(source.id)
    try {
      const result = await localInvoicingRepository.saveDraft(duplicateAsDraft(source, today))
      if (!result.ok) {
        toast.error(text.failed)
        return
      }
      setOpen(false)
      toast.success(text.done)
      router.push(invoiceEditHref(result.invoice.id))
    } catch {
      toast.error(text.failed)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className="h-11 md:h-9">
          <Copy aria-hidden />
          {text.trigger}
          <ChevronDown className="opacity-60" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <div className="border-b border-border px-4 py-3">
          <p className="font-sans text-sm font-semibold text-foreground">{text.title}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{text.hint}</p>
        </div>
        {recent.length === 0 ? (
          <p className="px-4 py-4 text-sm text-muted-foreground">{text.empty}</p>
        ) : (
          <ul className="flex flex-col p-1.5">
            {recent.map((invoice) => (
              <li key={invoice.id}>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => duplicate(invoice)}
                  className="flex w-full cursor-pointer items-baseline justify-between gap-3 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-wait disabled:opacity-60"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-foreground">{invoice.counterpartyName}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {invoice.concept} · {ledgerDate(invoice.issueDate, today)}
                    </span>
                  </span>
                  <span className="shrink-0 font-sans text-sm tabular-nums text-foreground">{formatCents(invoice.totalCents)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** Acciones del inicio: lo más frecuente, crear; y lo segundo, repetir una que ya se hizo. */
export function LedgerActions() {
  const { allInvoices, today } = useFacturacion()

  return (
    <div className="flex flex-wrap gap-2">
      <DuplicateRecent invoices={allInvoices} today={today} />
      <Button asChild className="h-11 md:h-9">
        <Link href={NEW_INVOICE_HREF}>
          <Plus aria-hidden />
          {copy.newInvoice}
        </Link>
      </Button>
    </div>
  )
}
