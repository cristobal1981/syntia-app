// @vitest-environment jsdom
// Avisos del inicio: solo aparecen cuando hay algo que arreglar en la numeración.
import { act, cleanup, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/facturacion',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

import { resetInvoicing, runInvoicingOperation } from '@/src/modules/facturacion/infrastructure/local-invoice-store'
import { FacturacionProvider } from '@/src/modules/facturacion/ui/facturacion-provider'
import { LedgerAlerts } from '@/src/modules/facturacion/ui/ledger-alerts'

const renderAlerts = () => render(createElement(FacturacionProvider, null, createElement(LedgerAlerts)))

beforeEach(() => resetInvoicing())
afterEach(() => cleanup())

describe('avisos del inicio', () => {
  it('con los datos de ejemplo (numeración correcta y emisor completo) no hay aviso', () => {
    renderAlerts()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('un salto en la numeración se avisa con el número que falta', () => {
    renderAlerts()
    act(() => {
      runInvoicingOperation((state) => ({
        state: { ...state, invoices: state.invoices.filter((invoice) => invoice.invoiceNumber !== 'F-2026-0002') },
      }))
    })
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain('1 incidencia en la numeración')
    expect(alert.textContent).toContain('Falta el número 2 de la serie F de 2026')
    expect(alert.textContent).not.toContain('Faltan datos fiscales')
  })
})
