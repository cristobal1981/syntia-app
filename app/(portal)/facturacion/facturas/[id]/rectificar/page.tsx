import { Suspense } from 'react'
import { redirect } from 'next/navigation'

/** Ruta antigua: la ficha de una factura (y su corrección) es ahora un panel lateral sobre el inicio. */
export default function LegacyInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={null}>
      <Body params={params} />
    </Suspense>
  )
}

async function Body({ params }: { params: Promise<{ id: string }> }): Promise<never> {
  const { id } = await params
  redirect(`/facturacion?factura=${encodeURIComponent(id)}`)
}
