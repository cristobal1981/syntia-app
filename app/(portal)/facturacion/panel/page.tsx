import { redirect } from 'next/navigation'

/** Ruta antigua: el panel y la lista de facturas son ahora el inicio de Facturación. */
export default function LegacyFacturacionPage() {
  redirect('/facturacion')
}
