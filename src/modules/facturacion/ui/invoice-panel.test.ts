// @vitest-environment jsdom
// Imprimir desde el panel: la hoja se copia en <body> solo mientras se imprime y el PDF se
// llama como la factura.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/facturacion',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { Dialog } from '@/components/ui/dialog'
import { getInvoicingSnapshot, resetInvoicing } from '@/src/modules/facturacion/infrastructure/local-invoice-store'
import { FacturacionProvider } from '@/src/modules/facturacion/ui/facturacion-provider'
import { InvoicePanelContent } from '@/src/modules/facturacion/ui/invoice-panel'

function renderPanel(id: string, initialTab?: 'documento' | 'historial' | 'registro') {
  const invoice = getInvoicingSnapshot().invoices.find((candidate) => candidate.id === id)!
  render(
    createElement(
      FacturacionProvider,
      null,
      createElement(Dialog, { open: true }, createElement(InvoicePanelContent, { invoice, onOpenInvoice: () => {}, initialTab }))
    )
  )
}

beforeEach(() => {
  resetInvoicing()
  document.title = 'Syntia'
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('imprimir una factura emitida', () => {
  it('mientras imprime hay una sola copia de la hoja colgada de <body> y el título es el número', () => {
    renderPanel('ejemplo-06', 'historial')
    let seen: { roots: number; parent: Element | null; text: string; title: string } | null = null
    vi.spyOn(window, 'print').mockImplementation(() => {
      const roots = document.querySelectorAll('.invoice-print-root')
      seen = { roots: roots.length, parent: roots[0]?.parentElement ?? null, text: roots[0]?.textContent ?? '', title: document.title }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir o guardar como PDF' }))

    expect(window.print).toHaveBeenCalledTimes(1)
    expect(seen).not.toBeNull()
    expect(seen!.roots).toBe(1)
    expect(seen!.parent).toBe(document.body)
    expect(seen!.text).toContain('F-2026-0003')
    expect(seen!.text).toContain('Cabildo de Lanzarote')
    expect(seen!.title).toBe('F-2026-0003')
  })

  it('al terminar quita la copia y devuelve el título', () => {
    renderPanel('ejemplo-06')
    vi.spyOn(window, 'print').mockImplementation(() => {})
    fireEvent.click(screen.getByRole('button', { name: 'Imprimir o guardar como PDF' }))
    expect(document.querySelector('.invoice-print-root')).toBeNull()
    expect(document.title).toBe('Syntia')
  })
})

describe('la hoja de la factura', () => {
  it('arriba el número y la fecha; el cobro (forma y vencimiento) va abajo, junto al total', () => {
    renderPanel('ejemplo-17')
    const sheet = screen.getByRole('article', { name: 'F-2026-0008' })
    const header = sheet.querySelector('header')!
    expect(header.textContent).toContain('F-2026-0008')
    expect(header.textContent).toContain('24 de noviembre de 2026')
    expect(header.textContent).not.toContain('Vencimiento')
    expect(header.textContent).not.toContain('Transferencia')
    expect(header.textContent).not.toContain('Fecha de la operación')
    const terms = screen.getByRole('region', { name: 'Condiciones de cobro' })
    expect(terms.textContent).toContain('Transferencia')
    expect(terms.textContent).toContain('24 de diciembre de 2026')
  })

  it('la fecha de la operación sale arriba solo si es distinta', () => {
    const state = getInvoicingSnapshot()
    const invoice = { ...state.invoices.find((candidate) => candidate.id === 'ejemplo-17')!, operationDate: '2026-11-03' }
    render(
      createElement(
        FacturacionProvider,
        null,
        createElement(Dialog, { open: true }, createElement(InvoicePanelContent, { invoice, onOpenInvoice: () => {} }))
      )
    )
    const header = screen.getByRole('article', { name: 'F-2026-0008' }).querySelector('header')!
    expect(header.textContent).toContain('Fecha de la operación')
    expect(header.textContent).toContain('3 de noviembre de 2026')
  })

  it('una rectificativa no lleva condiciones de cobro', () => {
    renderPanel('ejemplo-r1')
    expect(screen.queryByRole('region', { name: 'Condiciones de cobro' })).toBeNull()
  })
})
