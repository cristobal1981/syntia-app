'use client'

import { InvoiceSheet } from '@/src/modules/facturacion/ui/invoice-sheet'
import { PartiesTab } from '@/src/modules/facturacion/ui/parties-tab'
import { ProductsTab } from '@/src/modules/facturacion/ui/products-tab'

/** Una vista por ruta: cada una toma lo que necesita del estado compartido del layout. */

export function NewInvoiceSection() {
  return <InvoiceSheet />
}

export function EditInvoiceSection({ invoiceId }: { invoiceId: string }) {
  return <InvoiceSheet key={invoiceId} invoiceId={invoiceId} />
}

export function PartiesSection() {
  return <PartiesTab />
}

export function ProductsSection() {
  return <ProductsTab />
}
