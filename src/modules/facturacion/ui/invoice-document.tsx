import { facturacion } from '@/content/facturacion'
import { formatIsoDateEs } from '@/lib/format/date'
import { getCategory } from '@/src/modules/facturacion/domain/categories'
import { formatIssuerAddress, type Issuer } from '@/src/modules/facturacion/domain/issuer'
import { formatQuantity, linesFromLegacy, lineTotalCents } from '@/src/modules/facturacion/domain/invoice-lines'
import { formatCents } from '@/src/modules/facturacion/domain/money'
import type { Invoice } from '@/src/modules/facturacion/domain/types'

const copy = facturacion.document

function rateLabel(rate: number): string {
  return `${String(rate).replace('.', ',')} %`
}

type InvoiceDocumentProps = {
  invoice: Invoice
  /** Emisor vigente: solo se usa en un borrador; una expedida lleva el suyo congelado. */
  currentIssuer: Issuer
  /** Factura que rectifica esta (si es rectificativa). */
  original: Invoice | null
}

/**
 * La factura tal como la recibe el cliente: una hoja clara y fija (no sigue el tema de la
 * app) pensada para imprimirse o guardarse como PDF desde el navegador.
 */
export function InvoiceDocument({ invoice, currentIssuer, original }: InvoiceDocumentProps) {
  const issuer = invoice.issuer ?? currentIssuer
  const isDraft = invoice.status === 'borrador'
  const category = getCategory(invoice.categoryId)
  const taxName = invoice.regime === 'igic' ? 'IGIC' : 'IVA'

  return (
    <article
      className="invoice-print-area mx-auto w-full max-w-[52rem] rounded-sm bg-white p-4 text-[13px] leading-relaxed text-neutral-900 shadow-md ring-1 ring-black/10 sm:p-8 md:p-12"
      aria-label={invoice.invoiceNumber || copy.pendingNumber}
    >
      {/* Arriba solo lo que identifica la factura: qué es, su número y sus fechas. */}
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b border-neutral-300 pb-5">
        <div>
          <p className="text-xs font-semibold tracking-[0.2em] text-neutral-500">
            {invoice.kind === 'rectificativa' ? copy.rectificativa : copy.invoice}
          </p>
          <p className="mt-1 font-mono text-xl font-semibold">{invoice.invoiceNumber || copy.pendingNumber}</p>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          <div>
            <dt className="text-xs text-neutral-500">{copy.date}</dt>
            <dd className="font-medium">{formatIsoDateEs(invoice.issueDate)}</dd>
          </div>
          {invoice.operationDate ? (
            <div>
              <dt className="text-xs text-neutral-500">{copy.operationDate}</dt>
              <dd className="font-medium">{formatIsoDateEs(invoice.operationDate)}</dd>
            </div>
          ) : null}
        </dl>
      </header>

      {isDraft ? (
        <p className="mt-4 inline-block rounded border border-amber-500 px-2 py-0.5 text-xs font-semibold tracking-widest text-amber-700">
          {copy.draft}
        </p>
      ) : null}

      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <section aria-label={copy.from}>
          <h2 className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">{copy.from}</h2>
          <p className="mt-1 font-semibold">{issuer.name}</p>
          <p>
            {copy.taxId}: {issuer.taxId}
          </p>
          <p>{formatIssuerAddress(issuer)}</p>
          {issuer.email ? <p>{issuer.email}</p> : null}
        </section>
        <section aria-label={copy.to} className="sm:text-right">
          <h2 className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">{copy.to}</h2>
          <p className="mt-1 font-semibold">{invoice.counterpartyName || '—'}</p>
          <p>
            {copy.taxId}: {invoice.counterpartyTaxId || '—'}
          </p>
          <p>{invoice.counterpartyAddress || '—'}</p>
        </section>
      </div>

      {original ? (
        <section className="mt-6 rounded border border-neutral-300 bg-neutral-50 p-3" aria-label={copy.rectifiesLine(original.invoiceNumber, '')}>
          <p className="font-medium">{copy.rectifiesLine(original.invoiceNumber, formatIsoDateEs(original.issueDate))}</p>
          <p className="mt-1">
            <span className="text-neutral-500">{copy.reasonLine}: </span>
            {invoice.rectificationReason}
          </p>
        </section>
      ) : null}

      <table className="mt-8 w-full border-collapse">
        <thead>
          <tr className="border-b border-neutral-300 text-left text-xs text-neutral-500 uppercase">
            <th className="py-2 font-semibold">{copy.description}</th>
            <th className="py-2 text-right font-semibold">{copy.quantity}</th>
            <th className="py-2 text-right font-semibold">{copy.unitPrice}</th>
            <th className="py-2 text-right font-semibold">{copy.amount}</th>
          </tr>
        </thead>
        <tbody>
          {(invoice.lines.length > 0 ? invoice.lines : linesFromLegacy(invoice)).map((line, index) => (
            <tr key={line.id} className="border-b border-neutral-200 align-top">
              <td className="py-3">
                {line.description || '—'}
                {index === 0 ? <span className="block text-xs text-neutral-500">{category.label}</span> : null}
              </td>
              <td className="py-3 text-right tabular-nums">{formatQuantity(line.quantity)}</td>
              <td className="py-3 text-right tabular-nums">{formatCents(line.unitPriceCents)}</td>
              <td className="py-3 text-right tabular-nums">{formatCents(lineTotalCents(line))}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-4 flex flex-col-reverse gap-6 sm:flex-row sm:items-start sm:justify-between">
        {/* Cómo y cuándo cobrar, junto al total: es donde lo busca quien va a pagar. */}
        {invoice.kind === 'ordinaria' ? (
          <section aria-label={copy.paymentTerms} className="sm:pt-1">
            <h2 className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">{copy.paymentTerms}</h2>
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
              <dt className="text-neutral-500">{copy.paymentMethod}</dt>
              <dd className="font-medium">{facturacion.editor.paymentMethods[invoice.paymentMethod]}</dd>
              <dt className="text-neutral-500">{copy.due}</dt>
              <dd className="font-medium">{formatIsoDateEs(invoice.dueDate)}</dd>
            </dl>
          </section>
        ) : (
          <span aria-hidden />
        )}
        <dl className="w-full space-y-1 sm:max-w-xs">
          <div className="flex justify-between">
            <dt>{copy.base}</dt>
            <dd className="tabular-nums">{formatCents(invoice.baseCents)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>{`${taxName} (${rateLabel(invoice.taxRate)})`}</dt>
            <dd className="tabular-nums">{formatCents(invoice.taxCents)}</dd>
          </div>
          {invoice.withholdingCents !== 0 ? (
            <div className="flex justify-between">
              <dt>{`${copy.withholding} (${rateLabel(invoice.withholdingRate)})`}</dt>
              <dd className="tabular-nums">{formatCents(-invoice.withholdingCents)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between border-t border-neutral-400 pt-2 text-base font-semibold">
            <dt>{copy.total}</dt>
            <dd className="tabular-nums">{formatCents(invoice.totalCents)}</dd>
          </div>
        </dl>
      </div>

      {invoice.taxNote ? <p className="mt-4 text-xs text-neutral-600">{invoice.taxNote}</p> : null}

      <footer className="mt-12 border-t border-neutral-200 pt-3 text-center text-[11px] text-neutral-500">{copy.footer}</footer>
    </article>
  )
}
