'use client'

import { useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Search, TrendingDown, TrendingUp } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { facturacion } from '@/content/facturacion'
import { cn } from '@/lib/utils'
import { buildMonthlySeries } from '@/src/modules/facturacion/domain/dashboard'
import {
  buildLedgerTiles,
  draftGaps,
  filterLedger,
  LEDGER_FILTERS,
  ledgerDate,
  ledgerRowStatus,
  type LedgerFilter,
} from '@/src/modules/facturacion/domain/ledger'
import { formatCents } from '@/src/modules/facturacion/domain/money'
import type { Invoice } from '@/src/modules/facturacion/domain/types'
import { useFacturacion } from '@/src/modules/facturacion/ui/facturacion-provider'
import { Pill } from '@/src/modules/facturacion/ui/invoice-badges'
import { invoiceDetailHref, invoiceEditHref } from '@/src/modules/facturacion/domain/sections'

const copy = facturacion.ledger
const PAGE_SIZE = 50
const FILTER_PARAM = 'ver'

function isLedgerFilter(value: string | null): value is LedgerFilter {
  return value !== null && (LEDGER_FILTERS as readonly string[]).includes(value)
}

const monthShort = (month: number) => facturacion.monthsShort[(month + 11) % 12].toLowerCase()

/**
 * El filtro vive en la URL (`?ver=vencidas`): al volver de una ficha la lista sigue como estaba
 * y se puede enlazar. La búsqueda es local: se escribe y se borra al momento.
 */
function useLedgerFilter(): [LedgerFilter, (filter: LedgerFilter) => void] {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const raw = searchParams.get(FILTER_PARAM)
  const filter = isLedgerFilter(raw) ? raw : 'todas'

  function setFilter(next: LedgerFilter) {
    const params = new URLSearchParams(searchParams.toString())
    if (next === 'todas') params.delete(FILTER_PARAM)
    else params.set(FILTER_PARAM, next)
    const query = params.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }

  return [filter, setFilter]
}

type TileProps = {
  label: string
  value: string
  detail: ReactNode
  active: boolean
  onToggle: () => void
  alert?: boolean
}

/** Una cifra que es también un filtro: pulsada, la lista muestra solo lo que cuenta. */
function Tile({ label, value, detail, active, onToggle, alert = false }: TileProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onToggle}
      className={cn(
        'flex min-w-0 cursor-pointer flex-col gap-1 rounded-xl border bg-card p-4 text-left shadow-xs transition-[border-color,background-color,box-shadow] duration-200 ease-out',
        'hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        alert ? 'border-destructive/30 bg-destructive/[0.04] dark:bg-destructive/10' : 'border-border',
        active && 'border-primary bg-secondary/60 shadow-[0_0_0_1px_var(--primary)] dark:bg-primary/15'
      )}
    >
      <span className={cn('text-sm', alert ? 'text-destructive' : 'text-muted-foreground')}>{label}</span>
      <span className={cn('font-sans text-2xl font-semibold tabular-nums', alert ? 'text-destructive' : 'text-foreground')}>
        {value}
      </span>
      <span className="text-xs text-muted-foreground">{detail}</span>
    </button>
  )
}

/** Ingresos del año por mes: el mes en curso, resaltado; los que aún no han llegado, sin barra. */
function RevenueTile({ invoices, today }: { invoices: Invoice[]; today: string }) {
  const year = Number(today.slice(0, 4))
  const currentMonth = Number(today.slice(5, 7))
  const series = useMemo(() => buildMonthlySeries(invoices, year), [invoices, year])
  const max = Math.max(1, ...series.map((point) => point.incomeCents))

  return (
    <div className="col-span-2 flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-4 shadow-xs sm:col-span-1">
      <span className="text-sm text-muted-foreground">{copy.tiles.revenue(year)}</span>
      <div role="img" aria-label={copy.tiles.revenueChart(year)} className="flex h-12 flex-1 items-end gap-[3px]">
        {series.map((point) => (
          <span
            key={point.month}
            title={`${facturacion.monthsShort[point.month - 1]}: ${formatCents(point.incomeCents)}`}
            className={cn(
              'flex-1 rounded-[2px]',
              point.month === currentMonth ? 'bg-primary' : point.month < currentMonth ? 'bg-primary/30' : 'bg-muted'
            )}
            style={{ height: point.month > currentMonth ? '2px' : `${Math.max(4, (point.incomeCents / max) * 100)}%` }}
          />
        ))}
      </div>
    </div>
  )
}

function MonthDetail({ changePercent, previousMonth }: { changePercent: number | null; previousMonth: string }) {
  if (changePercent === null) return <>{copy.tiles.noPrevious(previousMonth)}</>
  const Icon = changePercent < 0 ? TrendingDown : TrendingUp
  return (
    <span className={cn('inline-flex items-center gap-1 font-medium', changePercent > 0 && 'text-primary')}>
      {changePercent === 0 ? null : <Icon className="size-3.5" aria-hidden />}
      {copy.tiles.change(changePercent, previousMonth)}
    </span>
  )
}

function StatusPill({ invoice, today }: { invoice: Invoice; today: string }) {
  const status = ledgerRowStatus(invoice, today)
  const text = copy.status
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
function rowView(invoice: Invoice, today: string) {
  const isDraft = invoice.status === 'borrador'
  const hasClient = invoice.counterpartyName.trim() !== ''
  return {
    isDraft,
    hasClient,
    href: isDraft ? invoiceEditHref(invoice.id) : invoiceDetailHref(invoice.id),
    number: isDraft ? copy.draftNumber : invoice.invoiceNumber,
    concept: invoice.concept.trim() || copy.noConcept,
    date: isDraft ? '—' : ledgerDate(invoice.issueDate, today),
    // Sin cliente aún no se sabe el impuesto: solo la base es segura.
    amount: isDraft && !hasClient ? `${formatCents(invoice.baseCents)} ${copy.baseOnly}` : formatCents(invoice.totalCents),
  }
}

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

function LedgerTable({ invoices, today }: { invoices: Invoice[]; today: string }) {
  const columns = copy.columns
  return (
    <div className="hidden overflow-hidden rounded-xl border border-border bg-card shadow-xs md:block">
      <table className="w-full table-fixed border-collapse text-sm">
        <caption className="sr-only">{copy.tableCaption}</caption>
        <thead>
          <tr className="border-b border-border text-left text-xs tracking-wide text-muted-foreground uppercase">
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
            const row = rowView(invoice, today)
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
                  <StatusPill invoice={invoice} today={today} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function LedgerList({ invoices, today }: { invoices: Invoice[]; today: string }) {
  return (
    <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card shadow-xs md:hidden dark:divide-border/50">
      {invoices.map((invoice) => {
        const row = rowView(invoice, today)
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
              <StatusPill invoice={invoice} today={today} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function EmptyState({ children }: { children: ReactNode }) {
  return <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-border px-5 py-8 text-sm">{children}</div>
}

/**
 * Inicio de Facturación (D1c): el libro de facturas. Arriba, lo que importa hoy —lo pendiente,
 * lo vencido, los borradores y lo facturado del mes— y cada cifra filtra la lista de debajo.
 */
export function LedgerHome() {
  const { allInvoices, today } = useFacturacion()
  const [filter, setFilter] = useLedgerFilter()
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)

  const tiles = useMemo(() => buildLedgerTiles(allInvoices, today), [allInvoices, today])
  const rows = useMemo(() => filterLedger(allInvoices, filter, today, query), [allInvoices, filter, today, query])
  const visible = rows.slice(0, limit)

  const month = Number(today.slice(5, 7))
  const t = copy.tiles

  function show(next: LedgerFilter) {
    setFilter(next)
    setLimit(PAGE_SIZE)
  }

  const toggle = (next: LedgerFilter) => show(filter === next ? 'todas' : next)

  return (
    <div className="flex flex-col gap-5">
      <div role="group" aria-label={copy.tilesLabel} className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <Tile
          label={t.pending}
          value={formatCents(tiles.pending.cents)}
          detail={t.count(tiles.pending.count)}
          active={filter === 'pendientes'}
          onToggle={() => toggle('pendientes')}
        />
        <Tile
          label={t.overdue}
          value={formatCents(tiles.overdue.cents)}
          detail={tiles.overdue.count === 0 ? t.noneOverdue : t.count(tiles.overdue.count)}
          active={filter === 'vencidas'}
          onToggle={() => toggle('vencidas')}
          alert={tiles.overdue.count > 0}
        />
        <Tile
          label={t.drafts}
          value={String(tiles.drafts.count)}
          detail={
            tiles.drafts.withoutClient > 0 ? (
              <span className="font-medium text-destructive">{t.withoutClient(tiles.drafts.withoutClient)}</span>
            ) : tiles.drafts.count > 0 ? (
              t.allReady
            ) : (
              t.draftsCount(0)
            )
          }
          active={filter === 'borradores'}
          onToggle={() => toggle('borradores')}
        />
        <Tile
          label={t.month(monthShort(month))}
          value={formatCents(tiles.month.cents)}
          detail={<MonthDetail changePercent={tiles.month.changePercent} previousMonth={monthShort(month - 1)} />}
          active={filter === 'mes'}
          onToggle={() => toggle('mes')}
        />
        <RevenueTile invoices={allInvoices} today={today} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-0 flex-[1_1_20rem]">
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
            className="h-11 w-full rounded-md border border-border bg-field pr-3 pl-9 text-base shadow-xs placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none md:h-10 md:text-sm"
          />
        </label>
        {filter === 'todas' ? null : (
          <Button type="button" variant="filterActive" size="sm" onClick={() => show('todas')}>
            {copy.filterNames[filter]} · {t.showAll}
          </Button>
        )}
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
          <LedgerTable invoices={visible} today={today} />
          <LedgerList invoices={visible} today={today} />
          {rows.length > visible.length ? (
            <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
              <span>{copy.showing(visible.length, rows.length)}</span>
              <Button type="button" variant="outline" size="sm" onClick={() => setLimit((current) => current + PAGE_SIZE)}>
                {copy.showMore}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
