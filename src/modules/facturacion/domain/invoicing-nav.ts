import { facturacion } from '@/content/facturacion'
import { SECTIONS, sectionHref } from '@/src/modules/facturacion/domain/sections'
import type { NavItem } from '@/src/modules/portal/domain/types'

/**
 * La entrada «Facturación» del sidebar: un solo enlace al inicio, que queda marcado en todas
 * sus pantallas. Las secciones (facturas, clientes, productos) van en la cabecera de la página.
 */
export function buildInvoicingNavItems(): NavItem[] {
  return [{ label: facturacion.nav.group, href: sectionHref(SECTIONS[0]), implemented: true, icon: 'invoicing' }]
}
