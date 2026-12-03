import { describe, expect, it } from 'vitest'

import { buildInvoicingNavItems } from '@/src/modules/facturacion/domain/invoicing-nav'

describe('buildInvoicingNavItems', () => {
  const items = buildInvoicingNavItems()

  it('es un único enlace «Facturación» al inicio: las secciones van en la cabecera de la propia página', () => {
    expect(items).toEqual([{ label: 'Facturación', href: '/facturacion', implemented: true, icon: 'invoicing' }])
  })
})
