import { Suspense } from 'react'
import { redirect } from 'next/navigation'

/** Ruta antigua: la ficha de un cliente es ahora un panel lateral sobre la lista. */
export default function LegacyPartyPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={null}>
      <Body params={params} />
    </Suspense>
  )
}

async function Body({ params }: { params: Promise<{ id: string }> }): Promise<never> {
  const { id } = await params
  redirect(`/facturacion/clientes?cliente=${encodeURIComponent(id)}`)
}
