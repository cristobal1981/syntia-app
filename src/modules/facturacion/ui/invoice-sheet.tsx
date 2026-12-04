'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, Lock, Trash2, UserRound } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { facturacion } from '@/content/facturacion'
import { formatIsoDateEs } from '@/lib/format/date'
import { cn } from '@/lib/utils'
import { categories } from '@/src/modules/facturacion/domain/categories'
import { computeInvoiceAmounts } from '@/src/modules/facturacion/domain/compute-invoice'
import { addDaysIso } from '@/src/modules/facturacion/domain/dates'
import {
  centsToInput,
  draftFromForm,
  DUE_TERMS,
  dueTermOf,
  emptyFormLine,
  emptyInvoiceForm,
  formFromInvoice,
  formLinesBaseCents,
  isBlankForm,
  isBlankLine,
  validateDraftForm,
  validateDraftLines,
  validateFormLines,
  validateInvoiceForm,
  withIssueDate,
  withParty,
  withTrailingBlank,
  type InvoiceFormLine,
  type InvoiceFormValues,
} from '@/src/modules/facturacion/domain/invoice-form'
import { lineTotalCents, parseQuantity } from '@/src/modules/facturacion/domain/invoice-lines'
import { isLocked } from '@/src/modules/facturacion/domain/invoice-rules'
import { formatIssuerAddress, isIssuerComplete } from '@/src/modules/facturacion/domain/issuer'
import { draftGaps } from '@/src/modules/facturacion/domain/ledger'
import { formatCents, parseAmountToCents } from '@/src/modules/facturacion/domain/money'
import { formatInvoiceNumber, INVOICE_SERIES, nextSequence } from '@/src/modules/facturacion/domain/numbering'
import type { Party } from '@/src/modules/facturacion/domain/party-directory'
import { invoiceEditHref } from '@/src/modules/facturacion/domain/sections'
import { issuerTaxProfile, resolveTax, type TaxClient } from '@/src/modules/facturacion/domain/tax-rules'
import { PAYMENT_METHODS, type PaymentMethod } from '@/src/modules/facturacion/domain/types'
import { localInvoicingRepository } from '@/src/modules/facturacion/infrastructure/local-invoice-store'
import { ClientPicker } from '@/src/modules/facturacion/ui/client-picker'
import { useFacturacion } from '@/src/modules/facturacion/ui/facturacion-provider'
import { NotFoundState } from '@/src/modules/facturacion/ui/not-found-state'
import { PortalConfirmDialog } from '@/src/modules/portal/ui/portal-confirm-dialog'
import { TramiteDrawerField, TramiteDrawerSelect } from '@/src/modules/tramites/ui/tramite-drawer-field'

const copy = facturacion.sheet
const editor = facturacion.editor
const HOME_HREF = '/facturacion'
const SETTINGS_HREF = '/perfil'
const AUTOSAVE_MS = 900

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'
type LineField = 'description' | 'quantity' | 'unitPrice'
type LineErrors = Record<string, Partial<Record<LineField, string>>>

const rate = (value: number) => `${String(value).replace('.', ',')} %`

function lineErrorsFrom(found: Record<string, Partial<Record<LineField, keyof typeof editor.lines.errors>>>): LineErrors {
  return Object.fromEntries(
    Object.entries(found).map(([lineId, fields]) => [
      lineId,
      Object.fromEntries(Object.entries(fields).map(([field, key]) => [field, editor.lines.errors[key]])),
    ])
  )
}

function fieldErrorsFrom(found: Partial<Record<keyof InvoiceFormValues, keyof typeof editor.errors>>) {
  return Object.fromEntries(Object.entries(found).map(([field, key]) => [field, editor.errors[key]])) as Partial<
    Record<keyof InvoiceFormValues, string>
  >
}

/** «el cliente», «el NIF del cliente y el importe»… para «Falta … para emitir». */
function joinGaps(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')}${copy.and}${items.at(-1)}`
}

type InvoiceSheetProps = { invoiceId?: string }

/**
 * Editor de una factura escrito sobre el propio documento: concepto, cantidades y precios en
 * su sitio, el cliente cuando se quiera (el impuesto depende de él) y los datos de fecha y
 * cobro al lado. Se guarda solo mientras se escribe; emitir la numera y la cierra.
 */
export function InvoiceSheet({ invoiceId }: InvoiceSheetProps) {
  const { allInvoices } = useFacturacion()
  const searchParams = useSearchParams()
  const existing = invoiceId ? (allInvoices.find((invoice) => invoice.id === invoiceId) ?? null) : null

  if (invoiceId && !existing) {
    return (
      <NotFoundState
        title={facturacion.page.detail.notFound.title}
        description={facturacion.page.detail.notFound.description}
        backHref={HOME_HREF}
        backLabel={facturacion.page.back}
      />
    )
  }

  if (existing && isLocked(existing)) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="flex items-center gap-2 text-sm text-foreground">
          <Lock className="size-4" aria-hidden />
          {copy.issuedLocked}
        </p>
        <Button asChild variant="outline">
          <Link href={`${HOME_HREF}?factura=${encodeURIComponent(existing.id)}`}>{copy.openIssued}</Link>
        </Button>
      </div>
    )
  }

  return <SheetEditor key={existing?.id ?? 'nueva'} initialId={existing?.id ?? null} initialPartyId={searchParams.get('cliente')} />
}

function SheetEditor({ initialId, initialPartyId }: { initialId: string | null; initialPartyId: string | null }) {
  const router = useRouter()
  const baseId = useId()
  const { allInvoices, parties, products, issuer, today } = useFacturacion()
  const existing = initialId ? (allInvoices.find((invoice) => invoice.id === initialId) ?? null) : null

  const [values, setValues] = useState<InvoiceFormValues>(() => {
    // «Nueva factura» desde la ficha de un cliente llega con él ya puesto.
    const party = existing ? undefined : parties.find((candidate) => candidate.id === initialPartyId)
    const initial = existing ? formFromInvoice(existing) : party ? withParty(emptyInvoiceForm(), party) : emptyInvoiceForm()
    return { ...initial, lines: withTrailingBlank(initial.lines) }
  })
  const [savedId, setSavedId] = useState<string | null>(initialId)
  const [status, setStatus] = useState<SaveStatus>(initialId ? 'saved' : 'idle')
  // Al intentar emitir se exige todo; hasta entonces solo se marca lo escrito mal.
  const [strict, setStrict] = useState<{ fields: Partial<Record<keyof InvoiceFormValues, string>>; lines: LineErrors } | null>(null)
  const [messages, setMessages] = useState<string[]>([])
  const [picking, setPicking] = useState(false)
  const [preview, setPreview] = useState<Party | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  // Tras eliminar, el guardado automático no debe volver a crear el borrador.
  const deletedRef = useRef(false)
  const [customDue, setCustomDue] = useState(() => dueTermOf(values) === 'otra')

  // Guardado en cola: nunca dos a la vez, y emitir espera al último.
  const idRef = useRef<string | null>(initialId)
  const queueRef = useRef<Promise<string | null>>(Promise.resolve(initialId))
  const [initialSnapshot] = useState(() => (existing ? JSON.stringify(draftFromForm(values, issuer, existing.source)) : ''))
  const lastSavedRef = useRef(initialSnapshot)
  const source = existing?.source ?? 'manual'

  const persist = useCallback(
    (snapshot: InvoiceFormValues): Promise<string | null> => {
      queueRef.current = queueRef.current.then(async () => {
        if (deletedRef.current) return idRef.current
        const draft = draftFromForm(snapshot, issuer, source)
        const serialized = JSON.stringify(draft)
        if (serialized === lastSavedRef.current && idRef.current) return idRef.current
        setStatus('saving')
        try {
          const result = await localInvoicingRepository.saveDraft(draft, idRef.current ?? undefined)
          if (!result.ok) {
            setStatus('error')
            return idRef.current
          }
          lastSavedRef.current = serialized
          if (!idRef.current) {
            idRef.current = result.invoice.id
            setSavedId(result.invoice.id)
            // La URL pasa a la del borrador sin recargar el editor: recargar o volver lo retoma.
            window.history.replaceState(null, '', invoiceEditHref(result.invoice.id))
          }
          setStatus('saved')
          return idRef.current
        } catch {
          setStatus('error')
          return idRef.current
        }
      })
      return queueRef.current
    },
    [issuer, source]
  )

  // Guardado automático: un rato después de dejar de escribir, si lo escrito se puede guardar.
  useEffect(() => {
    if (deletedRef.current || (!idRef.current && isBlankForm(values))) return
    const found = validateDraftForm(values, today)
    if (Object.keys(found).length > 0) return
    const timer = window.setTimeout(() => void persist(values), AUTOSAVE_MS)
    return () => window.clearTimeout(timer)
  }, [values, today, persist])

  const draftErrors = useMemo(() => fieldErrorsFrom(validateDraftForm(values, today)), [values, today])
  const draftLineErrors = useMemo(() => lineErrorsFrom(validateDraftLines(values.lines)), [values.lines])
  const errors = { ...draftErrors, ...strict?.fields }
  const lineErrors: LineErrors = { ...draftLineErrors }
  for (const [lineId, found] of Object.entries(strict?.lines ?? {})) lineErrors[lineId] = { ...found, ...lineErrors[lineId] }

  const update = (next: (current: InvoiceFormValues) => InvoiceFormValues) => {
    setValues(next)
    setStrict(null)
    setMessages([])
  }

  const patch = (partial: Partial<InvoiceFormValues>) => update((current) => ({ ...current, ...partial }))

  const patchLine = (lineId: string, partial: Partial<InvoiceFormLine>) =>
    update((current) => ({
      ...current,
      lines: withTrailingBlank(current.lines.map((line) => (line.id === lineId ? { ...line, ...partial } : line))),
    }))

  const removeLine = (lineId: string) =>
    update((current) => ({ ...current, lines: withTrailingBlank(current.lines.filter((line) => line.id !== lineId)) }))

  const addProductLine = (productId: string) => {
    const product = products.find((candidate) => candidate.id === productId)
    if (!product) return
    const line: InvoiceFormLine = { ...emptyFormLine(), productId: product.id, description: product.name, unitPrice: centsToInput(product.priceCents) }
    update((current) => ({ ...current, lines: withTrailingBlank([...current.lines.filter((item) => !isBlankLine(item)), line]) }))
  }

  const pickParty = (party: Party) => {
    update((current) => withParty(current, party))
    setPicking(false)
    setPreview(null)
  }

  const onPreview = useCallback((party: Party | null) => setPreview(party), [])

  // Cifras
  const profile = useMemo(() => issuerTaxProfile(issuer), [issuer])
  const hasClient = values.counterpartyName.trim() !== ''
  const taxClient: TaxClient | null = picking && preview ? preview : hasClient ? { territory: values.counterpartyTerritory, kind: values.counterpartyKind } : null
  const baseCents = formLinesBaseCents(values.lines)
  const tax = taxClient ? resolveTax(profile, taxClient) : null
  const amounts = tax ? computeInvoiceAmounts(baseCents, tax.taxRate, tax.withholdingRate) : null

  const year = Number(values.issueDate.slice(0, 4)) || Number(today.slice(0, 4))
  const series = INVOICE_SERIES.ordinaria
  const nextNumber = formatInvoiceNumber(series, year, nextSequence(allInvoices, series, year))

  const gaps = draftGaps(draftFromForm(values, issuer, source))
  const missing = gaps.length > 0 ? copy.missing(joinGaps(gaps.map((gap) => copy.gaps[gap]))) : null
  const issuerReady = isIssuerComplete(issuer)
  const hintId = `${baseId}-emit-hint`

  async function saveAndLeave() {
    if (busy) return
    if (Object.keys(draftErrors).length > 0) return
    setBusy(true)
    if (!isBlankForm(values) || idRef.current) await persist(values)
    toast.success(copy.draftSaved)
    router.push(HOME_HREF)
  }

  async function deleteDraft() {
    if (busy) return
    setBusy(true)
    deletedRef.current = true
    const id = await queueRef.current
    if (id) await localInvoicingRepository.deleteDraft(id)
    toast.success(copy.deleted)
    router.push(HOME_HREF)
  }

  async function emit() {
    if (busy) return
    const found = validateInvoiceForm(values, today)
    if (Object.keys(found).length > 0) {
      setStrict({ fields: fieldErrorsFrom(found), lines: lineErrorsFrom(validateFormLines(values.lines.filter((line) => !isBlankLine(line)))) })
      if (found.counterpartyName) setPicking(true)
      return
    }
    setBusy(true)
    try {
      const id = await persist(values)
      if (!id) {
        setMessages([copy.status.error])
        return
      }
      const result = await localInvoicingRepository.emit(id)
      if (!result.ok) {
        setMessages(result.error === 'invalid' ? result.issues.map((issue) => facturacion.page.detail.emitIssues[issue.code]) : [copy.status.error])
        return
      }
      toast.success(facturacion.page.detail.emitted(result.invoice.invoiceNumber))
      router.push(`${HOME_HREF}?factura=${encodeURIComponent(id)}`)
    } finally {
      setBusy(false)
    }
  }

  const dueTerm = customDue ? 'otra' : dueTermOf(values)
  const dueOptions = Object.fromEntries([
    ...DUE_TERMS.map((days) => [String(days), copy.side.termOption(days, formatIsoDateEs(addDaysIso(values.issueDate, days)))]),
    ['otra', copy.side.customDue],
  ])

  const title = savedId && existing ? copy.editTitle : copy.newTitle

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <Link
            href={HOME_HREF}
            className="flex w-fit items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <ArrowLeft className="size-4" aria-hidden />
            {copy.back}
          </Link>
          <h1 className="font-sans text-2xl font-semibold text-foreground md:text-3xl">
            {title}{' '}
            <span className="text-base font-normal text-muted-foreground" aria-live="polite">
              · {copy.status[status]}
            </span>
          </h1>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <div className="flex flex-wrap justify-end gap-2">
            {savedId ? (
              <Button type="button" variant="ghost" className="text-destructive" disabled={busy} onClick={() => setConfirmDelete(true)}>
                {copy.deleteDraft}
              </Button>
            ) : null}
            <Button type="button" variant="outline" disabled={busy} onClick={() => void saveAndLeave()}>
              {copy.saveDraft}
            </Button>
            <Button type="button" disabled={busy || gaps.length > 0} aria-describedby={missing ? hintId : undefined} onClick={() => void emit()}>
              {gaps.length === 0 ? copy.emitNumber(nextNumber) : copy.emit}
            </Button>
          </div>
          {missing ? (
            <p id={hintId} className="text-xs text-muted-foreground">
              {missing}
            </p>
          ) : null}
        </div>
      </header>

      <PortalConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={copy.deleteTitle}
        description={copy.deleteBody}
        confirmLabel={copy.deleteDraft}
        confirmVariant="destructive"
        onConfirm={() => void deleteDraft()}
      />

      {messages.length > 0 ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
          <ul className="list-disc space-y-0.5 pl-5 text-foreground">
            {messages.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,48rem)_minmax(0,18rem)] xl:items-start xl:gap-8">
        <article
          aria-label={copy.documentLabel}
          className="flex min-w-0 flex-col gap-6 rounded-xl border border-border bg-card p-5 shadow-sm sm:p-8 dark:border-border/60"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-sans text-xl font-semibold text-foreground">{copy.invoice}</p>
              <p className="text-sm text-muted-foreground tabular-nums">{copy.numberPending(nextNumber)}</p>
            </div>
            <div className="text-right text-sm">
              {issuerReady ? (
                <>
                  <p className="font-semibold text-foreground">{issuer.name}</p>
                  <p className="text-muted-foreground">{issuer.taxId}</p>
                  <p className="text-muted-foreground">{formatIssuerAddress(issuer)}</p>
                </>
              ) : (
                <Link href={SETTINGS_HREF} className="font-medium text-foreground underline underline-offset-4">
                  {copy.issuerIncomplete}
                </Link>
              )}
            </div>
          </div>

          <ClientSlot
            values={values}
            picking={picking}
            error={errors.counterpartyName}
            onOpen={() => setPicking(true)}
            picker={
              <ClientPicker
                parties={parties}
                invoices={allInvoices}
                issuer={issuer}
                onPick={pickParty}
                onClose={() => {
                  setPicking(false)
                  setPreview(null)
                }}
                onPreview={onPreview}
              />
            }
          />

          <LinesTable
            lines={values.lines}
            errors={lineErrors}
            listError={errors.lines}
            onChange={patchLine}
            onRemove={removeLine}
          />

          {products.length > 0 ? (
            <TramiteDrawerSelect
              id={`${baseId}-product`}
              name="product"
              label={copy.lines.fromCatalog}
              labelClassName="sr-only"
              placeholder={copy.lines.fromCatalog}
              value=""
              className="w-full sm:w-72"
              options={Object.fromEntries(products.map((product) => [product.id, product.name]))}
              onChange={addProductLine}
            />
          ) : null}

          <section aria-label={editor.sections.amounts} className="ml-auto flex w-full flex-col gap-1.5 text-sm sm:w-80">
            {picking && preview ? <p className="text-xs text-muted-foreground">{copy.client.preview(preview.name)}</p> : null}
            <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5">
              <dt className="text-muted-foreground">{copy.totals.base}</dt>
              <dd className="text-right text-foreground tabular-nums">{formatCents(baseCents)}</dd>
              <dt className="text-muted-foreground">
                {tax ? (tax.treatment === 'sujeta' ? `${editor.regimes[tax.regime]} ${rate(tax.taxRate)}` : copy.client.exempt) : copy.totals.tax}
              </dt>
              <dd className="text-right text-foreground tabular-nums">{amounts ? formatCents(amounts.taxCents) : copy.totals.byClient}</dd>
              <dt className="text-muted-foreground">
                {tax && tax.withholdingRate > 0 ? `${copy.totals.withholding} ${rate(tax.withholdingRate)}` : copy.totals.withholding}
              </dt>
              <dd className="text-right text-foreground tabular-nums">
                {amounts ? (tax && tax.withholdingRate > 0 ? formatCents(-amounts.withholdingCents) : editor.taxRules.noWithholding) : copy.totals.byClient}
              </dd>
              <dt className="mt-1 border-t border-border pt-2 font-semibold text-foreground dark:border-border/60">{copy.totals.total}</dt>
              <dd className="mt-1 border-t border-border pt-2 text-right font-sans text-lg font-semibold text-foreground tabular-nums dark:border-border/60">
                {amounts ? formatCents(amounts.totalCents) : copy.totals.none}
              </dd>
            </dl>
            {tax?.note ? <p className="text-xs text-muted-foreground">{tax.note}</p> : null}
          </section>
        </article>

        <aside aria-label={copy.side.label} className="flex min-w-0 flex-col gap-4 xl:sticky xl:top-4">
          <TramiteDrawerField
            id={`${baseId}-date`}
            name="issueDate"
            type="date"
            label={copy.side.date}
            value={values.issueDate}
            error={errors.issueDate}
            required
            onChange={(issueDate) => update((current) => withIssueDate(current, issueDate))}
          />
          {values.issueDate && values.issueDate < today ? (
            <div className="flex flex-col gap-1.5">
              <TramiteDrawerField
                id={`${baseId}-date-reason`}
                name="dateReason"
                label={editor.fields.dateReason}
                value={values.dateReason}
                error={errors.dateReason}
                required
                onChange={(dateReason) => patch({ dateReason })}
              />
              <p className="text-xs text-muted-foreground">{editor.hints.dateReason}</p>
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <TramiteDrawerField
              id={`${baseId}-operation-date`}
              name="operationDate"
              type="date"
              label={copy.side.operationDate}
              value={values.operationDate}
              error={errors.operationDate}
              onChange={(operationDate) => patch({ operationDate })}
            />
            <p className="text-xs text-muted-foreground">{copy.side.operationDateHint}</p>
          </div>
          <TramiteDrawerSelect
            id={`${baseId}-due-term`}
            name="dueTerm"
            label={copy.side.due}
            placeholder=""
            value={String(dueTerm)}
            options={dueOptions}
            onChange={(value) => {
              if (value === 'otra') {
                setCustomDue(true)
                return
              }
              setCustomDue(false)
              patch({ dueDate: addDaysIso(values.issueDate, Number(value)) })
            }}
          />
          {dueTerm === 'otra' ? (
            <TramiteDrawerField
              id={`${baseId}-due`}
              name="dueDate"
              type="date"
              label={copy.side.customDueLabel}
              value={values.dueDate}
              error={errors.dueDate}
              onChange={(dueDate) => patch({ dueDate })}
            />
          ) : null}
          <TramiteDrawerSelect
            id={`${baseId}-method`}
            name="paymentMethod"
            label={copy.side.method}
            placeholder=""
            value={values.paymentMethod}
            options={Object.fromEntries(PAYMENT_METHODS.map((method) => [method, editor.paymentMethods[method]]))}
            onChange={(method) => patch({ paymentMethod: method as PaymentMethod })}
          />
          <TramiteDrawerSelect
            id={`${baseId}-category`}
            name="categoryId"
            label={copy.side.category}
            placeholder=""
            value={values.categoryId}
            options={Object.fromEntries(categories().map((category) => [category.id, category.label]))}
            onChange={(categoryId) => patch({ categoryId })}
          />
          <p className="text-xs leading-relaxed text-muted-foreground">{copy.side.autosave}</p>
        </aside>
      </div>
    </div>
  )
}

function ClientSlot({
  values,
  picking,
  error,
  onOpen,
  picker,
}: {
  values: InvoiceFormValues
  picking: boolean
  error?: string
  onOpen: () => void
  picker: React.ReactNode
}) {
  if (picking) return <div>{picker}</div>

  if (!values.counterpartyName.trim()) {
    return (
      <div className="flex flex-col gap-1">
        <button
          type="button"
          onClick={onOpen}
          className={cn(
            'flex w-full cursor-pointer items-center gap-3 rounded-lg border border-dashed px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            error ? 'border-destructive' : 'border-border dark:border-border/60'
          )}
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
            <UserRound className="size-5" aria-hidden />
          </span>
          <span className="flex flex-col">
            <span className="text-sm font-semibold text-foreground">{copy.client.assign}</span>
            <span className="text-xs text-muted-foreground">{copy.client.assignHint}</span>
          </span>
        </button>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg bg-muted/40 px-4 py-3 dark:bg-muted/20">
      <div className="min-w-0 text-sm">
        <p className="font-semibold text-foreground [overflow-wrap:anywhere]">{values.counterpartyName}</p>
        <p className={values.counterpartyTaxId ? 'text-muted-foreground' : 'text-destructive'}>
          {values.counterpartyTaxId || copy.client.missingTaxId}
        </p>
        <p className={values.counterpartyAddress ? 'text-muted-foreground' : 'text-destructive'}>
          {values.counterpartyAddress || copy.client.missingAddress}
        </p>
      </div>
      <Button type="button" variant="ghost" size="sm" onClick={onOpen}>
        {copy.client.change}
      </Button>
    </div>
  )
}

const CELL =
  'w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 py-1.5 text-sm text-foreground placeholder:text-muted-foreground hover:border-border focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/30 focus:outline-none aria-[invalid=true]:border-destructive'

function LinesTable({
  lines,
  errors,
  listError,
  onChange,
  onRemove,
}: {
  lines: InvoiceFormLine[]
  errors: LineErrors
  listError?: string
  onChange: (lineId: string, partial: Partial<InvoiceFormLine>) => void
  onRemove: (lineId: string) => void
}) {
  const text = copy.lines
  const grid = 'grid grid-cols-[minmax(0,1fr)_4.5rem_6.5rem_2.25rem] gap-x-2 sm:grid-cols-[minmax(0,1fr)_4.5rem_7rem_6.5rem_2.25rem]'

  return (
    <div className="flex flex-col gap-1">
      <div className={cn(grid, 'border-b border-border px-2 pb-2 text-xs font-medium text-muted-foreground max-sm:hidden dark:border-border/60')} aria-hidden>
        <span>{text.concept}</span>
        <span className="text-right">{text.quantity}</span>
        <span className="text-right">{text.price}</span>
        <span className="text-right">{text.amount}</span>
        <span />
      </div>
      <ul className="flex flex-col">
        {lines.map((line, index) => {
          const position = index + 1
          const lineError = errors[line.id] ?? {}
          const blank = isBlankLine(line)
          const isTrailing = blank && index === lines.length - 1
          const amount = lineTotalCents({ quantity: parseQuantity(line.quantity) ?? 0, unitPriceCents: parseAmountToCents(line.unitPrice) ?? 0 })
          const messages = [lineError.description, lineError.quantity, lineError.unitPrice].filter(Boolean)
          return (
            <li key={line.id} className="border-b border-border/60 py-1.5 last:border-b-0 dark:border-border/40">
              <div className={cn(grid, 'items-center gap-y-1')}>
                <input
                  aria-label={text.conceptLabel(position)}
                  className={cn(CELL, 'max-sm:col-span-3')}
                  placeholder={isTrailing ? text.placeholder : undefined}
                  value={line.description}
                  aria-invalid={lineError.description ? true : undefined}
                  onChange={(event) => onChange(line.id, { description: event.target.value })}
                />
                <input
                  aria-label={text.quantityLabel(position)}
                  inputMode="decimal"
                  className={cn(CELL, 'text-right tabular-nums max-sm:col-start-1 max-sm:row-start-2')}
                  value={line.quantity}
                  aria-invalid={lineError.quantity ? true : undefined}
                  onChange={(event) => onChange(line.id, { quantity: event.target.value })}
                />
                <input
                  aria-label={text.priceLabel(position)}
                  inputMode="decimal"
                  className={cn(CELL, 'text-right tabular-nums max-sm:row-start-2')}
                  placeholder="0,00"
                  value={line.unitPrice}
                  aria-invalid={lineError.unitPrice ? true : undefined}
                  onChange={(event) => onChange(line.id, { unitPrice: event.target.value })}
                />
                <span className="px-2 text-right text-sm text-foreground tabular-nums max-sm:row-start-2">{blank ? '' : formatCents(amount)}</span>
                {isTrailing ? (
                  <span />
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 max-sm:col-start-4 max-sm:row-start-1"
                    aria-label={editor.lines.remove(position)}
                    onClick={() => onRemove(line.id)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                )}
              </div>
              {messages.length > 0 ? <p className="px-2 pt-1 text-xs text-destructive">{messages.join(' ')}</p> : null}
            </li>
          )
        })}
      </ul>
      {listError ? (
        <p role="alert" className="px-2 text-sm text-destructive">
          {listError}
        </p>
      ) : null}
    </div>
  )
}
