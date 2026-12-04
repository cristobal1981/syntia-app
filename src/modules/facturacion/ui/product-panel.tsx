'use client'

import { useId, useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { SideDrawer } from '@/components/ui/side-drawer'
import { facturacion } from '@/content/facturacion'
import { formatIsoDateEs } from '@/lib/format/date'
import { centsToInput } from '@/src/modules/facturacion/domain/invoice-form'
import { formatCents, parseAmountToCents } from '@/src/modules/facturacion/domain/money'
import { productUsage, type Product } from '@/src/modules/facturacion/domain/products'
import { localInvoicingRepository } from '@/src/modules/facturacion/infrastructure/local-invoice-store'
import { useFacturacion } from '@/src/modules/facturacion/ui/facturacion-provider'
import { PortalConfirmDialog } from '@/src/modules/portal/ui/portal-confirm-dialog'
import { TramiteDrawerField } from '@/src/modules/tramites/ui/tramite-drawer-field'

const copy = facturacion.products
const panel = facturacion.productPanel
/** Valor de `?producto=` para dar de alta uno nuevo. */
export const NEW_PRODUCT_ID = 'nuevo'

type ProductPanelProps = {
  productId: string | null
  onClose: () => void
  onSwap: (productId: string) => void
}

/** Un producto o servicio del catálogo en un panel lateral: nombre, precio y dónde se ha facturado. */
export function ProductPanel({ productId, onClose, onSwap }: ProductPanelProps) {
  const { products } = useFacturacion()
  const existing = productId && productId !== NEW_PRODUCT_ID ? (products.find((product) => product.id === productId) ?? null) : null
  const open = productId === NEW_PRODUCT_ID || existing !== null

  return (
    <SideDrawer open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      {open ? <ProductPanelContent key={existing?.id ?? NEW_PRODUCT_ID} product={existing} onClose={onClose} onSwap={onSwap} /> : null}
    </SideDrawer>
  )
}

type ProductPanelContentProps = { product: Product | null; onClose: () => void; onSwap: (productId: string) => void }

export function ProductPanelContent({ product, onClose, onSwap }: ProductPanelContentProps) {
  const baseId = useId()
  const { allInvoices } = useFacturacion()
  const [name, setName] = useState(product?.name ?? '')
  const [price, setPrice] = useState(product ? centsToInput(product.priceCents) : '')
  const [errors, setErrors] = useState<Partial<Record<'name' | 'price', string>>>({})
  const [confirmDelete, setConfirmDelete] = useState(false)
  const usage = useMemo(() => (product ? productUsage(product, allInvoices) : null), [product, allInvoices])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const candidate: Product = {
      id: product?.id ?? `producto-${Date.now().toString(36)}`,
      name,
      priceCents: parseAmountToCents(price) ?? 0,
    }
    const result = await localInvoicingRepository.saveProduct(candidate)
    if (!result.ok) {
      setErrors({
        name: result.errors.name ? copy.errors[result.errors.name] : undefined,
        price: result.errors.priceCents ? copy.errors[result.errors.priceCents] : undefined,
      })
      return
    }
    setErrors({})
    toast.success(copy.saved)
    if (!product) onSwap(candidate.id)
  }

  async function handleDelete() {
    if (!product) return
    await localInvoicingRepository.removeProduct(product.id)
    toast.success(copy.deleted)
    onClose()
  }

  return (
    <>
      <header className="border-b border-border px-6 pt-5 pb-4 pr-12 dark:border-border/60">
        <DialogTitle className="font-sans text-xl font-semibold text-foreground [overflow-wrap:anywhere]">
          {product ? product.name : copy.newTitle}
        </DialogTitle>
        <DialogDescription className="mt-0.5 text-sm text-muted-foreground tabular-nums">
          {product ? formatCents(product.priceCents) : copy.description}
        </DialogDescription>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 py-5">
        <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate aria-label={product ? copy.editTitle : copy.newTitle}>
          <TramiteDrawerField id={`${baseId}-name`} name="name" label={copy.fields.name} value={name} error={errors.name} required onChange={setName} />
          <div className="flex flex-col gap-1.5">
            <TramiteDrawerField id={`${baseId}-price`} name="price" label={copy.fields.price} value={price} error={errors.price} required onChange={setPrice} />
            <p className="text-xs text-muted-foreground">{panel.priceHint}</p>
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-border pt-4 dark:border-border/60">
            {product ? (
              <Button type="button" variant="ghost" className="text-destructive" onClick={() => setConfirmDelete(true)}>
                {copy.delete}
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit">{copy.save}</Button>
          </div>
        </form>

        {usage ? (
          <section aria-label={panel.usageTitle} className="flex flex-col gap-3">
            <div>
              <h3 className="text-sm font-semibold text-foreground">{panel.usageTitle}</h3>
              <p className="text-xs text-muted-foreground">{panel.usageHint}</p>
            </div>
            {usage.invoices.length === 0 ? (
              <p className="text-sm text-muted-foreground">{panel.noUsage}</p>
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-x-6 text-sm">
                  <div>
                    <dt className="text-xs text-muted-foreground">{panel.lastPrice}</dt>
                    <dd className="mt-0.5 font-medium text-foreground tabular-nums">{usage.lastPriceCents === null ? '—' : formatCents(usage.lastPriceCents)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">{panel.lastDate}</dt>
                    <dd className="mt-0.5 font-medium text-foreground">{usage.lastDate ? formatIsoDateEs(usage.lastDate) : '—'}</dd>
                  </div>
                </dl>
                <ul className="flex flex-col divide-y divide-border text-sm dark:divide-border/50">
                  {usage.invoices.map((invoice) => (
                    <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="min-w-0">
                        <Link href={`/facturacion?factura=${encodeURIComponent(invoice.id)}`} className="font-medium text-foreground underline underline-offset-4">
                          {invoice.invoiceNumber}
                        </Link>
                        <span className="ml-2 text-muted-foreground">{invoice.counterpartyName}</span>
                      </span>
                      <span className="text-muted-foreground">{formatIsoDateEs(invoice.issueDate)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        ) : null}
      </div>

      <PortalConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={copy.deleteTitle}
        description={copy.deleteBody}
        confirmLabel={copy.delete}
        confirmVariant="destructive"
        onConfirm={() => void handleDelete()}
      />
    </>
  )
}
