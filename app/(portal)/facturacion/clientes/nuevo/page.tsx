import { redirect } from 'next/navigation'

/** Ruta antigua: el alta de cliente es ahora un panel lateral sobre la lista. */
export default function LegacyNewPartyPage() {
  redirect('/facturacion/clientes?cliente=nuevo')
}
