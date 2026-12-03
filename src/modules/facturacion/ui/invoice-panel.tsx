'use client'

import { useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { ExternalLink, FilePenLine, HandCoins, Lock, Undo2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { SideDrawer } from '@/components/ui/side-drawer'
import { facturacion } from '@/content/facturacion'
import { formatIsoDateEs } from '@/lib/format/date'
import { cn } from '@/lib/utils'
import { eventsOf } from '@/src/modules/facturacion/domain/invoice-events'
import { recordTrail, type InvoiceRecord } from '@/src/modules/facturacion/domain/invoice-record'
import { formatCents } from '@/src/modules/facturacion/domain/money'
import { canRectify, netAmountsAfterRectification, rectificationsOf } from '@/src/modules/facturacion/domain/rectification'
import { invoiceDetailHref, invoiceEditHref } from '@/src/modules/facturacion/domain/sections'
import type { Invoice } from '@/src/modules/facturacion/domain/types'
import { localInvoicingRepository } from '@/src/modules/facturacion/infrastructure/local-invoice-store'
import { useFacturacion } from '@/src/modules/facturacion/ui/facturacion-provider'
import { InvoiceActionsMenu, type InvoiceMenuAction } from '@/src/modules/facturacion/ui/invoice-actions-menu'
import { LedgerStatusPill, Pill } from '@/src/modules/facturacion/ui/invoice-badges'
import { InvoiceDocument } from '@/src/modules/facturacion/ui/invoice-document'
import { RectifyDialog } from '@/src/modules/facturacion/ui/rectify-dialog'

const copy = facturacion.panel
const detail = facturacion.page.detail
const dateTime = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' })

const TABS = ['documento', 'historial', 'registro'] as const
type Tab = (typeof TABS)[number]

type InvoicePanelProps = {
  /** La factura abierta (`?factura=`), o `null` con el panel cerrado. */
  invoiceId: string | null
  onClose: () => void
  /** Abrir otra factura en el mismo panel (la corregida, o su corrección). */
  onOpenInvoice: (invoiceId: string) => void
}

/**
 * Ficha de una factura en un panel lateral sobre la lista: el documento, su historial y su
 * registro de facturación, con las acciones de cobro y corrección a mano.
 */
export function InvoicePanel({ invoiceId, onClose, onOpenInvoice }: InvoicePanelProps) {
  const { allInvoices } = useFacturacion()
  const invoice = invoiceId ? (allInvoices.find((candidate) => candidate.id === invoiceId) ?? null) : null

  return (
    <SideDrawer open={invoice !== null} onOpenChange={(open) => (open ? undefined : onClose())} size="document">
      {invoice ? <InvoicePanelContent key={invoice.id} invoice={invoice} onOpenInvoice={onOpenInvoice} /> : null}
    </SideDrawer>
  )
}

type InvoicePanelContentProps = {
  invoice: Invoice
  onOpenInvoice: (invoiceId: string) => void
  /** Pestaña con la que se abre; por defecto, el documento. */
  initialTab?: Tab
}

/** Contenido del panel (cabecera, pestañas y cuerpo); va dentro del `SideDrawer`. */
export function InvoicePanelContent({ invoice, onOpenInvoice, initialTab = 'documento' }: InvoicePanelContentProps) {
  const { allInvoices, issuer, events, records, today } = useFacturacion()
  const [tab, setTab] = useState<Tab>(initialTab)
  const [rectifying, setRectifying] = useState(false)

  const isDraft = invoice.status === 'borrador'
  const original = invoice.rectifies ? (allInvoices.find((candidate) => candidate.id === invoice.rectifies) ?? null) : null
  const rectifications = useMemo(() => rectificationsOf(invoice, allInvoices), [invoice, allInvoices])
  const collectable = !isDraft && invoice.kind === 'ordinaria'

  async function setPayment(paymentDate: string | null, message: string) {
    const previous = invoice.paymentDate
    const result = await localInvoicingRepository.setPayment(invoice.id, paymentDate)
    if (!result.ok) return
    toast.success(message, {
      action: { label: facturacion.detail.actions.undo, onClick: () => void localInvoicingRepository.setPayment(invoice.id, previous) },
    })
  }

  async function toggleReview() {
    const previous = invoice.review
    const next = previous === 'revisada' ? 'pendiente' : 'revisada'
    const result = await localInvoicingRepository.setReview(invoice.id, next)
    if (!result.ok) return
    toast.success(next === 'revisada' ? facturacion.detail.toasts.reviewed : facturacion.detail.toasts.pending, {
      action: { label: facturacion.detail.actions.undo, onClick: () => void localInvoicingRepository.setReview(invoice.id, previous) },
    })
  }

  // Cobrar nunca antes de la fecha de la factura.
  const paidOn = today < invoice.issueDate ? invoice.issueDate : today

  const menu: InvoiceMenuAction[] = [
    ...(collectable && invoice.paymentDate
      ? [{ key: 'unpay', label: detail.actions.markUnpaid, onSelect: () => void setPayment(null, facturacion.detail.toasts.unpaid) }]
      : []),
    ...(!isDraft
      ? [
          {
            key: 'review',
            label: invoice.review === 'revisada' ? detail.actions.markPending : detail.actions.markReviewed,
            onSelect: () => void toggleReview(),
          },
        ]
      : []),
  ]

  return (
    <>
      <header className="flex flex-col gap-3 border-b border-border px-6 pt-5 pb-4 pr-12 dark:border-border/60">
        <div className="min-w-0">
          <DialogTitle className="font-sans text-xl font-semibold text-foreground [overflow-wrap:anywhere]">
            {invoice.invoiceNumber || facturacion.document.pendingNumber}
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {invoice.counterpartyName || facturacion.ledger.assignClient} · {formatIsoDateEs(invoice.issueDate)}
          </DialogDescription>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="font-sans text-2xl font-semibold tabular-nums text-foreground">{formatCents(invoice.totalCents)}</span>
          <LedgerStatusPill invoice={invoice} today={today} />
          {rectifications.length > 0 ? <Pill tone="neutral">{facturacion.lifecycle.rectified}</Pill> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {isDraft ? (
            <Button asChild size="sm">
              <Link href={invoiceEditHref(invoice.id)}>
                <FilePenLine aria-hidden />
                {copy.editDraft}
              </Link>
            </Button>
          ) : null}
          {collectable && !invoice.paymentDate ? (
            <Button type="button" size="sm" onClick={() => void setPayment(paidOn, facturacion.detail.toasts.paid)}>
              <HandCoins aria-hidden />
              {detail.actions.markPaid}
            </Button>
          ) : null}
          {canRectify(invoice) ? (
            <Button type="button" size="sm" variant="outline" onClick={() => setRectifying(true)}>
              <Undo2 aria-hidden />
              {detail.actions.rectify}
            </Button>
          ) : null}
          <InvoiceActionsMenu label={detail.actions.more} actions={menu} />
          <Button asChild size="sm" variant="ghost" className="ml-auto">
            <Link href={isDraft ? invoiceEditHref(invoice.id) : invoiceDetailHref(invoice.id)}>
              <ExternalLink aria-hidden />
              {copy.openFull}
            </Link>
          </Button>
        </div>
      </header>

      <div role="tablist" aria-label={copy.tabsLabel} className="flex gap-1 border-b border-border px-4 dark:border-border/60">
        {TABS.map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            id={`panel-tab-${value}`}
            aria-selected={tab === value}
            aria-controls={`panel-tabpanel-${value}`}
            onClick={() => setTab(value)}
            className={cn(
              'relative cursor-pointer px-3 py-2.5 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset',
              'after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full',
              tab === value
                ? 'font-semibold text-foreground after:bg-secondary dark:after:bg-primary'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {copy.tabs[value]}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`panel-tabpanel-${tab}`}
        aria-labelledby={`panel-tab-${tab}`}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5"
      >
        {tab === 'documento' ? (
          <>
            {isDraft ? (
              <Note>{copy.draftHint}</Note>
            ) : (
              <Note icon={<Lock className="mt-0.5 size-4 shrink-0 text-foreground" aria-hidden />}>{copy.lockedNote}</Note>
            )}
            {original ? (
              <p className="text-sm text-foreground">
                <InvoiceButton onClick={() => onOpenInvoice(original.id)}>{copy.rectifies(original.invoiceNumber)}</InvoiceButton>
                {invoice.rectificationReason ? <span className="block text-muted-foreground">{invoice.rectificationReason}</span> : null}
              </p>
            ) : null}
            {rectifications.length > 0 ? (
              <RectifiedBy invoice={invoice} rectifications={rectifications} allInvoices={allInvoices} onOpenInvoice={onOpenInvoice} />
            ) : null}
            <div className="overflow-x-auto rounded-xl bg-muted/40 p-2 sm:p-4 dark:bg-muted/20">
              <InvoiceDocument invoice={invoice} currentIssuer={issuer} original={original} />
            </div>
          </>
        ) : null}

        {tab === 'historial' ? <History events={eventsOf(events, invoice.id)} /> : null}

        {tab === 'registro' ? <RecordTab records={records} invoiceId={invoice.id} /> : null}
      </div>

      {canRectify(invoice) ? (
        <RectifyDialog
          original={invoice}
          allInvoices={allInvoices}
          today={today}
          open={rectifying}
          onOpenChange={setRectifying}
          onRectified={onOpenInvoice}
        />
      ) : null}
    </>
  )
}

function Note({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground dark:bg-muted/30">
      {icon}
      <span>{children}</span>
    </p>
  )
}

function InvoiceButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {children}
    </button>
  )
}

function RectifiedBy({
  invoice,
  rectifications,
  allInvoices,
  onOpenInvoice,
}: {
  invoice: Invoice
  rectifications: Invoice[]
  allInvoices: Invoice[]
  onOpenInvoice: (invoiceId: string) => void
}) {
  const net = netAmountsAfterRectification(invoice, allInvoices)
  return (
    <section className="rounded-lg border border-border px-4 py-3 text-sm dark:border-border/60">
      <h3 className="text-xs font-medium text-muted-foreground">{copy.rectifiedBy}</h3>
      <ul className="mt-1.5 flex flex-col gap-1">
        {rectifications.map((rectification) => (
          <li key={rectification.id} className="flex items-center justify-between gap-3">
            <InvoiceButton onClick={() => onOpenInvoice(rectification.id)}>{rectification.invoiceNumber}</InvoiceButton>
            <span className="tabular-nums text-foreground">{formatCents(rectification.totalCents)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex items-center justify-between border-t border-border pt-2 font-semibold text-foreground dark:border-border/50">
        <span>{copy.net}</span>
        <span className="tabular-nums">{formatCents(net.totalCents)}</span>
      </p>
    </section>
  )
}

function History({ events }: { events: { id: string; summary: string; at: string }[] }) {
  const text = facturacion.history
  return (
    <section className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">{text.description}</p>
      {events.length === 0 ? (
        <p className="text-sm text-muted-foreground">{text.empty}</p>
      ) : (
        <ol className="flex flex-col gap-3 border-l border-border pl-4 dark:border-border/60">
          {events.map((event) => (
            <li key={event.id} className="relative text-sm">
              <span className="absolute top-1.5 -left-[1.3rem] size-2 rounded-full bg-secondary dark:bg-primary" aria-hidden />
              <p className="text-foreground">{event.summary}</p>
              <p className="text-xs text-muted-foreground">{dateTime.format(new Date(event.at))}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function RecordTab({ records, invoiceId }: { records: InvoiceRecord[]; invoiceId: string }) {
  const text = copy.record
  const trail = recordTrail(records, invoiceId)

  return (
    <section className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">{text.intro}</p>
      {trail.length === 0 ? (
        <p className="text-sm text-muted-foreground">{text.none}</p>
      ) : (
        trail.map(({ record, previous }) => (
          <dl key={record.id} className="grid gap-x-6 gap-y-3 rounded-lg border border-border px-4 py-3 text-sm sm:grid-cols-2 dark:border-border/60">
            <RecordField label={text.type}>
              {copy.recordTypes[record.invoiceType]} · {text.kind[record.kind]}
            </RecordField>
            <RecordField label={text.issuerTaxId}>{record.issuerTaxId}</RecordField>
            <RecordField label={text.number}>{record.invoiceNumber}</RecordField>
            <RecordField label={text.date}>{formatIsoDateEs(record.issueDate)}</RecordField>
            <RecordField label={text.tax}>{formatCents(record.taxCents)}</RecordField>
            <RecordField label={text.total}>{formatCents(record.totalCents)}</RecordField>
            <RecordField label={text.generatedAt}>{dateTime.format(new Date(record.generatedAt))}</RecordField>
            <RecordField label={text.previous}>{previous ? previous.invoiceNumber : text.first}</RecordField>
            <div className="sm:col-span-2">
              <RecordField label={text.hash}>
                {record.hash ?? <span className="text-muted-foreground">{text.hashPending}</span>}
              </RecordField>
            </div>
          </dl>
        ))
      )}
    </section>
  )
}

function RecordField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-foreground tabular-nums [overflow-wrap:anywhere]">{children}</dd>
    </div>
  )
}
