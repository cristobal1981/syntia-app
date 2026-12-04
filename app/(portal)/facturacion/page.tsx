import { LedgerHome } from '@/src/modules/facturacion/ui/ledger-home'

// Mock local: la validación de navegación instantánea descarta este segmento (ver «Histórico de Errores» en Notion).
export const instant = false

/** Inicio de Facturación: el libro de facturas. El layout ya cierra el acceso fuera de local. */
export default function FacturacionHomePage() {
  return <LedgerHome />
}
