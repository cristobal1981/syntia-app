'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { facturacion } from '@/content/facturacion'
import { formatCents } from '@/src/modules/facturacion/domain/money'
import { productUsage } from '@/src/modules/facturacion/domain/products'
import { normalizeForSearch } from '@/src/modules/facturacion/domain/search'
import { BookTable } from '@/src/modules/facturacion/ui/book-table'
import { useFacturacion } from '@/src/modules/facturacion/ui/facturacion-provider'
import { InvoiceLink } from '@/src/modules/facturacion/ui/invoice-link'
import { ListSearch, NoMatches } from '@/src/modules/facturacion/ui/list-search'
import { NEW_PRODUCT_ID, ProductPanel } from '@/src/modules/facturacion/ui/product-panel'
import { usePanelParam } from '@/src/modules/facturacion/ui/use-panel-param'

const copy = facturacion.products
const panelCopy = facturacion.productPanel

/** El catálogo con buscador; cada producto se abre en su panel lateral (`?producto=id`). */
export function ProductsTab() {
  const { products, allInvoices } = useFacturacion()
  const panel = usePanelParam('producto')
  const [query, setQuery] = useState('')

  const rows = useMemo(() => {
    const needle = normalizeForSearch(query)
    return [...products]
      .filter((product) => !needle || normalizeForSearch(product.name).includes(needle))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
      .map((product) => ({ product, usage: productUsage(product, allInvoices) }))
  }, [products, allInvoices, query])

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-3xl text-sm text-muted-foreground">{copy.description}</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ListSearch label={panelCopy.search} placeholder={panelCopy.searchPlaceholder} value={query} onChange={setQuery} />
        <Button asChild size="sm">
          <Link href={panel.panelHref(NEW_PRODUCT_ID)} scroll={false}>
            <Plus aria-hidden />
            {copy.newButton}
          </Link>
        </Button>
      </div>

      {query.trim() && rows.length === 0 ? (
        <NoMatches message={panelCopy.noResults} clearLabel={panelCopy.clear} onClear={() => setQuery('')} />
      ) : (
        <BookTable
          caption={facturacion.tabs.products}
          emptyMessage={copy.empty}
          columns={[
            { key: 'name', label: copy.columns.name },
            { key: 'price', label: copy.columns.price, align: 'right' },
            { key: 'usage', label: panelCopy.columns.usage, align: 'right' },
            { key: 'last', label: panelCopy.columns.last, align: 'right' },
          ]}
          rows={rows.map(({ product, usage }) => {
            const href = panel.panelHref(product.id)
            return {
              key: product.id,
              href,
              cells: [
                <InvoiceLink key="n" href={href}>
                  {product.name}
                </InvoiceLink>,
                formatCents(product.priceCents),
                usage.invoices.length,
                usage.lastPriceCents === null ? <span key="l" className="text-muted-foreground">—</span> : formatCents(usage.lastPriceCents),
              ],
              mobile: (
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0 font-medium text-foreground [overflow-wrap:anywhere]">{product.name}</span>
                  <span className="shrink-0 font-medium tabular-nums text-foreground">{formatCents(product.priceCents)}</span>
                </span>
              ),
            }
          })}
        />
      )}

      <ProductPanel productId={panel.openId} onClose={panel.close} onSwap={panel.swap} />
    </div>
  )
}
