import type { NavIconId } from '@/src/modules/portal/domain/types'

type SectionId = 'inicio' | 'invoices' | 'parties' | 'products'

export type SectionDefinition = {
  id: SectionId
  /** Segmento de la URL bajo `/facturacion`; vacío en el inicio. */
  slug: string
  icon: NavIconId
}

const section = (id: SectionId, slug: string, icon: NavIconId): SectionDefinition => ({ id, slug, icon })

export const SECTIONS: readonly SectionDefinition[] = [
  // El inicio es el libro de facturas; cada factura emitida se abre en un panel sobre él.
  section('inicio', '', 'invoicing'),
  // El editor de factura (nueva y borradores) cuelga de aquí.
  section('invoices', 'facturas', 'invoicing'),
  // Clientes y catálogo: listas con su ficha en un panel lateral.
  section('parties', 'clientes', 'contacts'),
  section('products', 'productos', 'documents'),
]

const FACTURACION_PATH = '/facturacion'
const HOME = SECTIONS[0]

export function sectionHref(section: Pick<SectionDefinition, 'slug'>): string {
  return section.slug ? `${FACTURACION_PATH}/${section.slug}` : FACTURACION_PATH
}

const normalize = (pathname: string) => pathname.replace(/\/+$/, '')

/**
 * Sección de una ruta (barra final incluida), también para las pantallas anidadas:
 * `/facturacion/facturas/abc/editar` pertenece a «Facturas». Si no coincide ninguna, el inicio.
 */
export function sectionForPath(pathname: string): SectionDefinition {
  const normalized = normalize(pathname)
  return (
    SECTIONS.find(
      (candidate) =>
        candidate.slug &&
        (sectionHref(candidate) === normalized || normalized.startsWith(`${sectionHref(candidate)}/`))
    ) ?? HOME
  )
}

/** Pantalla de detalle o edición dentro de una sección (ocupa todo el ancho, sin filtros de periodo). */
export function isNestedPath(pathname: string): boolean {
  const normalized = normalize(pathname)
  return normalized !== sectionHref(sectionForPath(normalized)) && normalized.startsWith(`${FACTURACION_PATH}/`)
}

type HomeTab = { id: Extract<SectionId, 'inicio' | 'parties' | 'products'>; href: string }

/** Navegación de la cabecera de Facturación: las facturas (el inicio), los clientes y el catálogo. */
export const HOME_TABS: readonly HomeTab[] = (['inicio', 'parties', 'products'] as const).map((id) => ({
  id,
  href: sectionHref(SECTIONS.find((candidate) => candidate.id === id)!),
}))

/** Pestaña que corresponde a una ruta: las fichas y el editor de facturas pertenecen a «Facturas». */
export function activeHomeTab(pathname: string): HomeTab['id'] {
  const { id } = sectionForPath(pathname)
  return id === 'invoices' ? 'inicio' : id
}

const INVOICES_PATH = `${FACTURACION_PATH}/facturas`

/** Ficha de una factura emitida. */
const invoicePath = (invoiceId: string) => `${INVOICES_PATH}/${encodeURIComponent(invoiceId)}`
/** Editor de un borrador. */
export const invoiceEditHref = (invoiceId: string) => `${invoicePath(invoiceId)}/editar`
export const NEW_INVOICE_HREF = `${INVOICES_PATH}/nueva`
