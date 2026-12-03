'use client'

import { useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Search, TrendingDown, TrendingUp } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { facturacion } from '@/content/facturacion'
import { cn } from '@/lib/utils'
import { ledgerSummary, type LedgerSummary } from '@/src/modules/facturacion/domain/ledger-summary'
import {
  draftGaps,
  filterLedger,
  LEDGER_FILTERS,
  ledgerDate,
  type LedgerFilter,
} from '@/src/modules/facturacion/domain/ledger'
import { buildMonthlySeries } from '@/src/modules/facturacion/domain/dashboard'
import { formatCents } from '@/src/modules/facturacion/domain/money'
import type { Invoice } from '@/src/modules/facturacion/domain/types'
import { useFacturacion } from '@/src/modules/facturacion/ui/facturacion-provider'
import { LedgerStatusPill } from '@/src/modules/facturacion/ui/invoice-badges'
import { InvoicePanel } from '@/src/modules/facturacion/ui/invoice-panel'
import { MonthlyChart } from '@/src/modules/facturacion/ui/monthly-chart'
import { PortalFilterChip } from '@/src/modules/portal/ui/portal-filter-chip'
import { invoiceEditHref } from '@/src/modules/facturacion/domain/sections'

const copy = facturacion.ledger
const PAGE_SIZE = 50
const FILTER_PARAM = 'ver'
const INVOICE_PARAM = 'factura'

function isLedgerFilter(value: string | null): value is LedgerFilter {
  return value !== null && (LEDGER_FILTERS as readonly string[]).includes(value)
}

const monthShort = (month: number) => facturacion.monthsShort[(month + 11) % 12].toLowerCase()

/**
 * El filtro (`?ver=vencidas`) y la factura abierta en el panel (`?factura=id`) viven en la URL:
 * se pueden enlazar, el botón Atrás cierra el panel y al cerrarlo la lista sigue como estaba.
 * La búsqueda es local: se escribe y se borra al momento.
 */
function useLedgerUrl() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const raw = searchParams.get(FILTER_PARAM)
  const filter: LedgerFilter = isLedgerFilter(raw) ? raw : 'todas'
  const openInvoiceId = searchParams.get(INVOICE_PARAM)

  function hrefWith(changes: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString())
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) params.delete(key)
      else params.set(key, value)
    }
    const query = params.toString()
    return query ? `${pathname}?${query}` : pathname
  }

  return {
    filter,
    setFilter: (next: LedgerFilter) => router.replace(hrefWith({ [FILTER_PARAM]: next === 'todas' ? null : next }), { scroll: false }),
    openInvoiceId,
    panelHref: (invoiceId: string) => hrefWith({ [INVOICE_PARAM]: invoiceId }),
    openInvoice: (invoiceId: string) => router.push(hrefWith({ [INVOICE_PARAM]: invoiceId }), { scroll: false }),
    closePanel: () => router.replace(hrefWith({ [INVOICE_PARAM]: null }), { scroll: false }),
  }
}

type SummaryCard = {
  label: string
  value: string
  detail?: ReactNode
  alert?: boolean
  /** Capa de fondo de la tarjeta (detrás del texto). */
  background?: ReactNode
}

/** Una cifra del resumen. Solo informa: lo que filtra la lista son los chips. Alto fijo en todas las vistas. */
function SummaryCell({ label, value, detail, alert = false, background }: SummaryCard) {
  return (
    <div className="relative isolate flex h-[6.5rem] min-w-0 items-end overflow-hidden px-5 py-4">
      {background}
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className={cn('truncate text-sm', alert ? 'text-destructive' : 'text-muted-foreground')}>{label}</span>
        <span className={cn('truncate font-sans text-2xl font-semibold tabular-nums', alert ? 'text-destructive' : 'text-foreground')}>
          {value}
        </span>
        <span className="min-h-4 truncate text-xs text-muted-foreground">{detail}</span>
      </div>
    </div>
  )
}

/**
 * Lo facturado cada mes del año como fondo de la tarjeta: solo la forma, para verla de un vistazo.
 * Las barras nacen del borde inferior y llegan casi al superior; tan suaves que el texto de encima
 * conserva su contraste. El mes en curso, algo más marcado; los que faltan, sin barra.
 */
function YearBars({ invoices, today }: { invoices: Invoice[]; today: string }) {
  const year = Number(today.slice(0, 4))
  const currentMonth = Number(today.slice(5, 7))
  const series = useMemo(() => buildMonthlySeries(invoices, year), [invoices, year])
  const max = Math.max(1, ...series.map((point) => point.incomeCents))

  return (
    <span
      role="img"
      aria-label={copy.yearChart(year)}
      className="pointer-events-none absolute inset-x-0 top-3 bottom-0 -z-10 flex items-end gap-1 px-1"
    >
      {series.map((point) => (
        <span
          key={point.month}
          className={cn(
            'flex-1 rounded-t-[3px]',
            point.month === currentMonth ? 'bg-primary/30 dark:bg-primary/25' : 'bg-primary/12 dark:bg-primary/10'
          )}
          style={{ height: point.month > currentMonth || point.incomeCents === 0 ? '0' : `${Math.max(4, (point.incomeCents / max) * 100)}%` }}
        />
      ))}
    </span>
  )
}

function MonthDetail({ changePercent, previousMonth }: { changePercent: number | null; previousMonth: string }) {
  if (changePercent === null) return <>{copy.tiles.noPrevious(previousMonth)}</>
  const Icon = changePercent < 0 ? TrendingDown : TrendingUp
  return (
    <span className={cn('inline-flex items-center gap-1', changePercent > 0 && 'font-medium text-primary')}>
      {changePercent === 0 ? null : <Icon className="size-3.5" aria-hidden />}
      {copy.tiles.change(changePercent, previousMonth)}
    </span>
  )
}

function GapsNote({ invoice }: { invoice: Invoice }) {
  const gaps = draftGaps(invoice).filter((gap) => gap !== 'cliente')
  if (gaps.length === 0) return null
  return (
    <span className="block text-xs text-destructive">
      {copy.gaps.label}: {gaps.map((gap) => copy.gaps[gap]).join(', ')}
    </span>
  )
}

/** Datos que se repiten en la tabla (escritorio) y en la lista (móvil). */
function rowView(invoice: Invoice, today: string, panelHref: (invoiceId: string) => string) {
  const isDraft = invoice.status === 'borrador'
  const hasClient = invoice.counterpartyName.trim() !== ''
  return {
    isDraft,
    hasClient,
    // Un borrador se abre en el editor; una emitida, en el panel lateral sobre la lista.
    href: isDraft ? invoiceEditHref(invoice.id) : panelHref(invoice.id),
    number: isDraft ? copy.draftNumber : invoice.invoiceNumber,
    concept: invoice.concept.trim() || copy.noConcept,
    date: isDraft ? '—' : ledgerDate(invoice.issueDate, today),
    // Sin cliente aún no se sabe el impuesto: solo la base es segura.
    amount: isDraft && !hasClient ? `${formatCents(invoice.baseCents)} ${copy.baseOnly}` : formatCents(invoice.totalCents),
  }
}

type ListProps = { invoices: Invoice[]; today: string; panelHref: (invoiceId: string) => string }

function ClientCell({ invoice, href, hasClient }: { invoice: Invoice; href: string; hasClient: boolean }) {
  if (hasClient) return <span className="block truncate text-foreground">{invoice.counterpartyName}</span>
  return (
    <Link
      href={href}
      className="relative z-10 rounded-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {copy.assignClient}
    </Link>
  )
}

const ROW_LINK =
  'rounded-sm font-sans tabular-nums after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset'

function LedgerTable({ invoices, today, panelHref }: ListProps) {
  const columns = copy.columns
  return (
    <div className="hidden md:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <caption className="sr-only">{copy.tableCaption}</caption>
        <thead>
          <tr className="border-b border-border bg-muted/30 text-left text-xs tracking-wide text-muted-foreground uppercase dark:border-border/50">
            <th scope="col" className="w-36 py-3 pr-3 pl-5 font-semibold">
              {columns.number}
            </th>
            <th scope="col" className="py-3 pr-3 font-semibold">
              {columns.client}
            </th>
            <th scope="col" className="hidden py-3 pr-3 font-semibold lg:table-cell">
              {columns.concept}
            </th>
            <th scope="col" className="w-24 py-3 pr-3 font-semibold">
              {columns.date}
            </th>
            <th scope="col" className="w-36 py-3 pr-3 text-right font-semibold">
              {columns.total}
            </th>
            <th scope="col" className="w-40 py-3 pr-5 font-semibold">
              {columns.status}
            </th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((invoice) => {
            const row = rowView(invoice, today, panelHref)
            return (
              <tr
                key={invoice.id}
                className="relative border-b border-border transition-colors last:border-b-0 hover:bg-muted/50 dark:border-border/50"
              >
                <td className="py-3 pr-3 pl-5">
                  {/* El enlace del número cubre toda la fila: se pulsa en cualquier parte. */}
                  <Link href={row.href} className={cn(ROW_LINK, row.isDraft ? 'text-muted-foreground' : 'font-semibold text-foreground')}>
                    {row.number}
                  </Link>
                </td>
                <td className="py-3 pr-3">
                  <ClientCell invoice={invoice} href={row.href} hasClient={row.hasClient} />
                  <span className="block truncate text-xs text-muted-foreground lg:hidden">{row.concept}</span>
                  {row.isDraft && row.hasClient ? <GapsNote invoice={invoice} /> : null}
                </td>
                <td className="hidden truncate py-3 pr-3 text-muted-foreground lg:table-cell">{row.concept}</td>
                <td className="py-3 pr-3 font-sans text-muted-foreground tabular-nums">{row.date}</td>
                <td
                  className={cn(
                    'py-3 pr-3 text-right font-sans tabular-nums',
                    row.isDraft ? 'text-muted-foreground' : 'font-semibold text-foreground'
                  )}
                >
                  {row.amount}
                </td>
                <td className="py-3 pr-5">
                  <LedgerStatusPill invoice={invoice} today={today} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function LedgerList({ invoices, today, panelHref }: ListProps) {
  return (
    <ul className="flex flex-col divide-y divide-border md:hidden dark:divide-border/50">
      {invoices.map((invoice) => {
        const row = rowView(invoice, today, panelHref)
        return (
          <li key={invoice.id} className="relative flex flex-col gap-1.5 px-4 py-3 active:bg-muted/50">
            <div className="flex items-baseline justify-between gap-3">
              <Link
                href={row.href}
                className={cn(ROW_LINK, 'min-w-0 truncate text-sm', row.isDraft ? 'text-muted-foreground' : 'font-semibold text-foreground')}
              >
                {row.number}
                {row.isDraft ? null : <span className="font-normal text-muted-foreground"> · {row.date}</span>}
              </Link>
              <span
                className={cn('shrink-0 font-sans tabular-nums', row.isDraft ? 'text-muted-foreground' : 'font-semibold text-foreground')}
              >
                {row.amount}
              </span>
            </div>
            <div className="min-w-0 text-sm">
              <ClientCell invoice={invoice} href={row.href} hasClient={row.hasClient} />
              <span className="block truncate text-muted-foreground">{row.concept}</span>
              {row.isDraft && row.hasClient ? <GapsNote invoice={invoice} /> : null}
            </div>
            <div>
              <LedgerStatusPill invoice={invoice} today={today} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function EmptyState({ children }: { children: ReactNode }) {
  return <div className="flex flex-col items-start gap-2 px-5 py-10 text-sm">{children}</div>
}

const s = copy.summary
const none = s.none

/** Las cuatro tarjetas de cada vista; la primera es siempre el total de esa vista. */
function summaryCards(summary: LedgerSummary, invoices: Invoice[], today: string): SummaryCard[] {
  const month = Number(today.slice(5, 7))
  const t = copy.tiles
  const monthCard = (cents: number, changePercent: number | null, label: string): SummaryCard => ({
    label,
    value: formatCents(cents),
    detail: <MonthDetail changePercent={changePercent} previousMonth={monthShort(month - 1)} />,
    background: <YearBars invoices={invoices} today={today} />,
  })

  switch (summary.view) {
    case 'todas': {
      const { tiles } = summary
      return [
        { label: t.pending, value: formatCents(tiles.pending.cents), detail: t.count(tiles.pending.count) },
        { label: t.overdue, value: formatCents(tiles.overdue.cents), detail: t.count(tiles.overdue.count), alert: tiles.overdue.count > 0 },
        {
          label: t.drafts,
          value: String(tiles.drafts.count),
          detail:
            tiles.drafts.withoutClient > 0 ? (
              <span className="font-medium text-destructive">{t.withoutClient(tiles.drafts.withoutClient)}</span>
            ) : undefined,
        },
        monthCard(tiles.month.cents, tiles.month.changePercent, facturacion.months[month - 1]),
      ]
    }
    case 'pendientes': {
      const text = s.pendientes
      return [
        { label: text.total, value: formatCents(summary.total.cents), detail: t.count(summary.total.count) },
        { label: text.dueSoon, value: formatCents(summary.dueSoon.cents), detail: t.count(summary.dueSoon.count) },
        summary.topDebtor
          ? { label: text.topDebtor, value: formatCents(summary.topDebtor.cents), detail: summary.topDebtor.name }
          : { label: text.topDebtor, value: none },
        summary.nextDue
          ? {
              label: text.nextDue,
              value: s.inDays(summary.nextDue.days),
              detail: `${summary.nextDue.name} · ${ledgerDate(summary.nextDue.dueDate, today)}`,
            }
          : { label: text.nextDue, value: none, detail: text.nothingDue },
      ]
    }
    case 'vencidas': {
      const text = s.vencidas
      const alert = summary.total.count > 0
      return [
        { label: text.total, value: formatCents(summary.total.cents), detail: alert ? t.count(summary.total.count) : text.allClear, alert },
        summary.oldest
          ? { label: text.oldest, value: s.days(summary.oldest.days), detail: `${summary.oldest.name} · ${summary.oldest.invoiceNumber}` }
          : { label: text.oldest, value: none },
        summary.topDebtor
          ? { label: text.topDebtor, value: formatCents(summary.topDebtor.cents), detail: summary.topDebtor.name }
          : { label: text.topDebtor, value: none },
        { label: text.average, value: summary.averageDays === null ? none : s.days(summary.averageDays) },
      ]
    }
    case 'borradores': {
      const text = s.borradores
      return [
        { label: text.count, value: String(summary.count), detail: text.countDetail },
        { label: text.base, value: formatCents(summary.baseCents), detail: text.baseDetail },
        {
          label: text.incomplete,
          value: String(summary.incomplete),
          detail: summary.incomplete > 0 ? text.incompleteDetail : summary.count > 0 ? text.ready : undefined,
          alert: summary.incomplete > 0,
        },
        { label: text.oldest, value: summary.oldestDays === null ? none : s.ago(summary.oldestDays) },
      ]
    }
    case 'mes': {
      const text = s.mes
      return [
        monthCard(summary.cents, summary.changePercent, text.billed(facturacion.months[month - 1])),
        { label: text.collected, value: formatCents(summary.collectedCents), detail: text.collectedDetail },
        { label: text.issued, value: String(summary.issuedCount), detail: text.issuedDetail },
        { label: text.tax, value: formatCents(summary.taxCents), detail: text.withholding(formatCents(summary.withholdingCents)) },
      ]
    }
  }
}

/**
 * Inicio de Facturación: arriba una franja con las cifras del día —lo pendiente, lo vencido, los
 * borradores y lo facturado del mes, con su evolución en el año— y debajo la lista de facturas.
 * Solo filtran los chips de la lista; la franja cambia con ellos y enseña el detalle de esa vista.
 */
export function LedgerHome() {
  const { allInvoices, today } = useFacturacion()
  const url = useLedgerUrl()
  const { filter, setFilter } = url
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)

  const rows = useMemo(() => filterLedger(allInvoices, filter, today, query), [allInvoices, filter, today, query])
  const visible = rows.slice(0, limit)

  // La franja depende solo del chip, no de la búsqueda: así no cambia con cada tecla.
  const summary = useMemo(() => ledgerSummary(allInvoices, filter, today), [allInvoices, filter, today])
  const cards = summaryCards(summary, allInvoices, today)
  const year = Number(today.slice(0, 4))
  const yearSeries = useMemo(() => buildMonthlySeries(allInvoices, year), [allInvoices, year])
  const counts = useMemo(
    () => Object.fromEntries(LEDGER_FILTERS.map((key) => [key, filterLedger(allInvoices, key, today).length])) as Record<LedgerFilter, number>,
    [allInvoices, today]
  )

  function show(next: LedgerFilter) {
    setFilter(next)
    setLimit(PAGE_SIZE)
  }

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="facturas-resumen" className="flex flex-col gap-2">
        <h2 id="facturas-resumen" className="text-sm font-medium text-muted-foreground">
          {filter === 'todas' ? copy.summary.title : copy.summary.of(copy.filterNames[filter])}
        </h2>
        {/* Un único aviso por cambio de vista, no las cuatro tarjetas. */}
        <p className="sr-only" aria-live="polite">
          {copy.summary.announce(copy.filterNames[filter], `${cards[0].label} ${cards[0].value}`)}
        </p>
        <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-card shadow-xs max-md:[&>*:nth-child(-n+2)]:border-b max-md:[&>*:nth-child(odd)]:border-r md:grid-cols-4 md:divide-x md:divide-border dark:md:divide-border/50 [&>*]:border-border dark:[&>*]:border-border/50">
          {cards.map((card) => (
            <SummaryCell key={card.label} {...card} />
          ))}
        </div>
      </section>

      {/* En «Este mes», la evolución del año con detalle: cada barra dice su importe y se puede ver como tabla. */}
      {filter === 'mes' ? <MonthlyChart series={yearSeries} /> : null}

      <section aria-labelledby="facturas-lista" className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <h2 id="facturas-lista" className="sr-only">
          {copy.listTitle}
        </h2>
        <div className="flex flex-wrap items-center gap-3 border-b border-border p-3 dark:border-border/50">
          <div role="group" aria-label={copy.chipsLabel} className="flex min-w-0 flex-1 gap-2 overflow-x-auto [scrollbar-width:none]">
            {LEDGER_FILTERS.map((key) => (
              <PortalFilterChip key={key} label={copy.filterNames[key]} count={counts[key]} active={filter === key} onClick={() => show(key)} />
            ))}
          </div>
          <label className="relative w-full md:w-72">
            <span className="sr-only">{copy.searchLabel}</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setLimit(PAGE_SIZE)
              }}
              placeholder={copy.searchPlaceholder}
              className="h-11 w-full rounded-md border border-border bg-field pr-3 pl-9 text-base shadow-xs placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:h-9 md:text-sm"
            />
          </label>
        </div>

        {allInvoices.length === 0 ? (
          <EmptyState>
            <p className="font-sans text-base font-semibold text-foreground">{copy.empty.title}</p>
            <p className="text-muted-foreground">{copy.empty.description}</p>
          </EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState>
            <p className="font-sans text-base font-semibold text-foreground">{copy.noResults.title}</p>
            <p className="text-muted-foreground">
              {filter === 'todas' ? copy.noResults.search : copy.noResults.filtered(copy.filterNames[filter])}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery('')
                show('todas')
              }}
            >
              {copy.noResults.clear}
            </Button>
          </EmptyState>
        ) : (
          <>
            <LedgerTable invoices={visible} today={today} panelHref={url.panelHref} />
            <LedgerList invoices={visible} today={today} panelHref={url.panelHref} />
            {rows.length > visible.length ? (
              <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3 text-sm text-muted-foreground dark:border-border/50">
                <span>{copy.showing(visible.length, rows.length)}</span>
                <Button type="button" variant="outline" size="sm" onClick={() => setLimit((current) => current + PAGE_SIZE)}>
                  {copy.showMore}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </section>

      <InvoicePanel invoiceId={url.openInvoiceId} onClose={url.closePanel} onOpenInvoice={url.openInvoice} />
    </div>
  )
}
