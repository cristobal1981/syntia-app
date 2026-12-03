import { describe, expect, it } from 'vitest'

import {
  activeHomeTab,
  HOME_TABS,
  invoiceDetailHref,
  invoiceEditHref,
  isNestedPath,
  NEW_INVOICE_HREF,
  SECTIONS,
  sectionForPath,
  sectionHref,
} from '@/src/modules/facturacion/domain/sections'

describe('SECTIONS', () => {
  it('cada sección tiene un slug único; solo el inicio no lo tiene', () => {
    const slugs = SECTIONS.map((section) => section.slug)
    expect(new Set(slugs).size).toBe(slugs.length)
    expect(SECTIONS.filter((section) => !section.slug).map((section) => section.id)).toEqual(['inicio'])
  })

  it('el inicio (el libro de facturas) es la primera sección', () => {
    expect(SECTIONS[0].id).toBe('inicio')
  })

  it('sin periodo tampoco hay trimestres', () => {
    for (const section of SECTIONS) {
      if (!section.usesPeriod) expect(section.usesQuarter, section.id).toBe(false)
    }
  })

  it('los clientes y los productos no usan periodo; las facturas usan año y trimestre', () => {
    const byId = Object.fromEntries(SECTIONS.map((section) => [section.id, section]))
    expect(byId.products).toMatchObject({ usesPeriod: false, usesQuarter: false })
    expect(byId.settings).toBeUndefined()
    expect(byId.parties).toMatchObject({ usesPeriod: false, usesQuarter: false })
    expect(byId.inicio).toMatchObject({ usesPeriod: false, usesQuarter: false })
    expect(byId.panel).toBeUndefined()
    expect(byId.invoices).toMatchObject({ usesPeriod: true, usesQuarter: true })
  })
})

describe('sectionHref / sectionForPath', () => {
  it('toda sección vive bajo /facturacion/<slug>, y el inicio es /facturacion', () => {
    expect(sectionHref({ slug: 'facturas' })).toBe('/facturacion/facturas')
    expect(sectionHref({ slug: '' })).toBe('/facturacion')
  })

  it('ida y vuelta: la ruta de cada sección vuelve a esa sección', () => {
    for (const section of SECTIONS) {
      expect(sectionForPath(sectionHref(section)).id).toBe(section.id)
    }
  })

  it('las pantallas anidadas pertenecen a su sección', () => {
    expect(sectionForPath('/facturacion/facturas/abc').id).toBe('invoices')
    expect(sectionForPath('/facturacion/facturas/abc/editar').id).toBe('invoices')
    expect(sectionForPath('/facturacion/facturas/nueva').id).toBe('invoices')
    expect(sectionForPath('/facturacion/clientes/nuevo').id).toBe('parties')
  })

  it('un slug que solo comparte el comienzo no cuenta como anidado', () => {
    expect(sectionForPath('/facturacion/facturas-antiguas').id).toBe('inicio')
  })

  it('isNestedPath distingue la sección de sus pantallas de detalle', () => {
    expect(isNestedPath('/facturacion/facturas')).toBe(false)
    expect(isNestedPath('/facturacion/facturas/')).toBe(false)
    expect(isNestedPath('/facturacion/facturas/abc')).toBe(true)
    expect(isNestedPath('/facturacion/facturas/abc/editar')).toBe(true)
    expect(isNestedPath('/facturacion')).toBe(false)
    expect(isNestedPath('/facturacion/')).toBe(false)
    expect(isNestedPath('/facturacion/clientes')).toBe(false)
    expect(isNestedPath('/facturacion/clientes/abc')).toBe(true)
    expect(isNestedPath('/otra-cosa/x')).toBe(false)
  })

  it('tolera la barra final y cae al inicio con una ruta desconocida', () => {
    expect(sectionForPath('/facturacion/facturas/').id).toBe('invoices')
    expect(sectionForPath('/facturacion/no-existe').id).toBe('inicio')
    expect(sectionForPath('/facturacion').id).toBe('inicio')
    expect(sectionForPath('/facturacion/').id).toBe('inicio')
    expect(sectionForPath('/otra-cosa').id).toBe('inicio')
  })
})

describe('HOME_TABS', () => {
  it('la navegación de la cabecera: Facturas (el inicio), Clientes y Productos', () => {
    expect(HOME_TABS.map((tab) => [tab.id, tab.href])).toEqual([
      ['inicio', '/facturacion'],
      ['parties', '/facturacion/clientes'],
      ['products', '/facturacion/productos'],
    ])
  })

  it('marca la pestaña de la sección en curso, también en sus pantallas anidadas', () => {
    expect(activeHomeTab('/facturacion')).toBe('inicio')
    expect(activeHomeTab('/facturacion/facturas/abc')).toBe('inicio')
    expect(activeHomeTab('/facturacion/clientes/nuevo')).toBe('parties')
    expect(activeHomeTab('/facturacion/productos')).toBe('products')
  })
})

describe('enlaces de facturas', () => {
  it('ficha, editor y nueva cuelgan de /facturacion/facturas', () => {
    expect(invoiceDetailHref('abc')).toBe('/facturacion/facturas/abc')
    expect(invoiceEditHref('abc')).toBe('/facturacion/facturas/abc/editar')
    expect(NEW_INVOICE_HREF).toBe('/facturacion/facturas/nueva')
    expect(sectionForPath(invoiceEditHref('abc')).id).toBe('invoices')
  })
})
