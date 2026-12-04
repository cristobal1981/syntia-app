'use client'

import { useId, useMemo, useState, type FormEvent } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { facturacion } from '@/content/facturacion'
import { formatCents, parseAmountToCents } from '@/src/modules/facturacion/domain/money'
import {
  buildRectificationDraft,
  netAmountsAfterRectification,
  validateRectification,
  type RectificationInput,
} from '@/src/modules/facturacion/domain/rectification'
import {
  DEFAULT_RECTIFICATION_CODE,
  isRectificationCode,
  RECTIFICATION_CODES,
  type RectificationCode,
} from '@/src/modules/facturacion/domain/rectification-reasons'
import type { Invoice } from '@/src/modules/facturacion/domain/types'
import { localInvoicingRepository } from '@/src/modules/facturacion/infrastructure/local-invoice-store'
import { TramiteDrawerField, TramiteDrawerSelect } from '@/src/modules/tramites/ui/tramite-drawer-field'

const copy = facturacion.page.rectify
const text = facturacion.rectifyDialog

type Mode = 'total' | 'parcial'

type RectifyDialogProps = {
  original: Invoice
  allInvoices: Invoice[]
  today: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Tras emitir la corrección, con su id: el panel pasa a enseñarla. */
  onRectified: (invoiceId: string) => void
}

/**
 * Corregir una factura emitida sin salir del panel: total o parcial, con el motivo legal
 * (R1–R4, que también es el tipo del registro de facturación) y el motivo en palabras.
 * Debajo, cómo quedará la corrección y el importe vigente de la factura tras ella.
 */
export function RectifyDialog({ original, allInvoices, today, open, onOpenChange, onRectified }: RectifyDialogProps) {
  const baseId = useId()
  const [mode, setMode] = useState<Mode>('total')
  const [code, setCode] = useState<RectificationCode>(DEFAULT_RECTIFICATION_CODE)
  const [reason, setReason] = useState('')
  const [issueDate, setIssueDate] = useState(today)
  const [delta, setDelta] = useState('')
  const [messages, setMessages] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  const input = useMemo<RectificationInput>(() => {
    const common = { reason, issueDate, code }
    return mode === 'total' ? { mode, ...common } : { mode, ...common, deltaBaseCents: parseAmountToCents(delta) ?? 0 }
  }, [mode, reason, issueDate, code, delta])

  const draft = useMemo(() => buildRectificationDraft(original, allInvoices, input), [original, allInvoices, input])
  const net = netAmountsAfterRectification(original, allInvoices)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const issues = validateRectification(original, allInvoices, input)
    if (issues.length > 0) {
      setMessages(issues.map((issue) => copy.issues[issue]))
      return
    }

    setBusy(true)
    try {
      const result = await localInvoicingRepository.rectify(original.id, input)
      if (result.ok) {
        toast.success(copy.issued(result.invoice.invoiceNumber))
        onOpenChange(false)
        onRectified(result.invoice.id)
        return
      }
      if (result.error === 'invalid') setMessages(result.issues.map((issue) => copy.issues[issue]))
      else if (result.error === 'emission') setMessages(result.issues.map((issue) => facturacion.page.detail.emitIssues[issue.code]))
      else setMessages([text.failed])
    } catch {
      setMessages([text.failed])
    } finally {
      setBusy(false)
    }
  }

  const taxLabel = facturacion.detail.fields.tax(draft.regime === 'igic' ? 'IGIC' : 'IVA', `${String(draft.taxRate).replace('.', ',')} %`)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{copy.title(original.invoiceNumber)}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>

        <form id={`${baseId}-form`} className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
          {messages.length > 0 ? (
            <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
              <ul className="list-disc space-y-0.5 pl-5 text-foreground">
                {messages.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <TramiteDrawerSelect
              id={`${baseId}-mode`}
              name="mode"
              label={copy.mode}
              placeholder=""
              value={mode}
              options={{ total: copy.total, parcial: copy.partial }}
              onChange={(value) => setMode(value === 'parcial' ? 'parcial' : 'total')}
            />
            <TramiteDrawerField
              id={`${baseId}-date`}
              name="issueDate"
              type="date"
              label={copy.date}
              value={issueDate}
              onChange={setIssueDate}
            />
          </div>

          {mode === 'parcial' ? (
            <div className="flex flex-col gap-1.5">
              <TramiteDrawerField id={`${baseId}-delta`} name="delta" label={copy.delta} value={delta} onChange={setDelta} />
              <p className="text-xs text-muted-foreground">{copy.deltaHint}</p>
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <TramiteDrawerSelect
              id={`${baseId}-code`}
              name="code"
              label={text.code}
              placeholder=""
              value={code}
              options={Object.fromEntries(RECTIFICATION_CODES.map((value) => [value, text.codes[value]]))}
              onChange={(value) => {
                if (isRectificationCode(value)) setCode(value)
              }}
            />
            <p className="text-xs text-muted-foreground">{text.codeHint}</p>
          </div>

          <TramiteDrawerField
            id={`${baseId}-reason`}
            name="reason"
            label={copy.reason}
            placeholder={copy.reasonPlaceholder}
            value={reason}
            required
            onChange={setReason}
          />

          <section aria-label={copy.preview} className="rounded-lg border border-border text-sm dark:border-border/60">
            <h3 className="border-b border-border px-4 py-2 text-xs font-medium text-muted-foreground dark:border-border/60">
              {copy.preview}
            </h3>
            <dl className="flex flex-col divide-y divide-border dark:divide-border/50">
              <div className="flex justify-between px-4 py-2">
                <dt className="text-muted-foreground">{facturacion.detail.fields.base}</dt>
                <dd className="tabular-nums text-foreground">{formatCents(draft.baseCents)}</dd>
              </div>
              <div className="flex justify-between px-4 py-2">
                <dt className="text-muted-foreground">{taxLabel}</dt>
                <dd className="tabular-nums text-foreground">{formatCents(draft.taxCents)}</dd>
              </div>
              {draft.withholdingCents !== 0 ? (
                <div className="flex justify-between px-4 py-2">
                  <dt className="text-muted-foreground">
                    {facturacion.detail.fields.withholding(`${String(draft.withholdingRate).replace('.', ',')} %`)}
                  </dt>
                  <dd className="tabular-nums text-foreground">{formatCents(-draft.withholdingCents)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between bg-muted/40 px-4 py-2 font-semibold">
                <dt className="text-foreground">{facturacion.detail.fields.total}</dt>
                <dd className="tabular-nums text-foreground">{formatCents(draft.totalCents)}</dd>
              </div>
              <div className="flex justify-between px-4 py-2 font-semibold">
                <dt className="text-foreground">{copy.net}</dt>
                <dd className="tabular-nums text-foreground">{formatCents(net.totalCents + draft.totalCents)}</dd>
              </div>
            </dl>
          </section>
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {text.cancel}
          </Button>
          <Button type="submit" form={`${baseId}-form`} disabled={busy}>
            {copy.submit}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
