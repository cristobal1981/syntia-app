// @vitest-environment jsdom
// Paneles de cliente y producto en uso real contra el almacén local: alta, errores y borrado.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/facturacion/clientes',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { Dialog } from '@/components/ui/dialog'
import { completeCif } from '@/src/modules/facturacion/domain/tax-id'
import { getInvoicingSnapshot, resetInvoicing } from '@/src/modules/facturacion/infrastructure/local-invoice-store'
import { FacturacionProvider } from '@/src/modules/facturacion/ui/facturacion-provider'
import { PartyPanelContent } from '@/src/modules/facturacion/ui/party-panel'
import { ProductPanelContent } from '@/src/modules/facturacion/ui/product-panel'

const inDialog = (element: ReturnType<typeof createElement>) =>
  render(createElement(FacturacionProvider, null, createElement(Dialog, { open: true }, element)))

beforeEach(() => resetInvoicing())
afterEach(() => cleanup())

describe('panel de cliente', () => {
  it('el alta guarda el cliente y pasa el panel a su ficha', async () => {
    const onSwap = vi.fn()
    inDialog(createElement(PartyPanelContent, { party: null, onClose: () => {}, onSwap }))
    fireEvent.change(screen.getByLabelText(/Nombre o razón social/), { target: { value: 'Nuevo Cliente S.L.' } })
    fireEvent.change(screen.getByLabelText(/NIF \/ CIF/), { target: { value: completeCif('B3577777') } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(onSwap).toHaveBeenCalled())
    const saved = getInvoicingSnapshot().parties.find((party) => party.name === 'Nuevo Cliente S.L.')!
    expect(saved).toBeTruthy()
    expect(onSwap).toHaveBeenCalledWith(saved.id)
  })

  it('con datos mal escritos no se guarda y se marcan los errores', async () => {
    const onSwap = vi.fn()
    const before = getInvoicingSnapshot().parties.length
    inDialog(createElement(PartyPanelContent, { party: null, onClose: () => {}, onSwap }))
    fireEvent.change(screen.getByLabelText(/NIF \/ CIF/), { target: { value: '123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(screen.getByText('El nombre es obligatorio.')).toBeTruthy())
    expect(screen.getByText('Introduce un NIF, CIF o NIF-IVA válido.')).toBeTruthy()
    expect(onSwap).not.toHaveBeenCalled()
    expect(getInvoicingSnapshot().parties).toHaveLength(before)
  })

  it('editar un cliente guarda el cambio sin cambiar de panel', async () => {
    const onSwap = vi.fn()
    const party = getInvoicingSnapshot().parties[0]
    inDialog(createElement(PartyPanelContent, { party, onClose: () => {}, onSwap }))
    fireEvent.change(screen.getByLabelText(/Población/), { target: { value: 'Teguise' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(getInvoicingSnapshot().parties.find((candidate) => candidate.id === party.id)?.city).toBe('Teguise'))
    expect(onSwap).not.toHaveBeenCalled()
  })
})

describe('panel de producto', () => {
  it('el alta guarda el producto y pasa el panel a él', async () => {
    const onSwap = vi.fn()
    inDialog(createElement(ProductPanelContent, { product: null, onClose: () => {}, onSwap }))
    fireEvent.change(screen.getByLabelText(/Nombre/), { target: { value: 'Auditoría web' } })
    fireEvent.change(screen.getByLabelText(/Precio/), { target: { value: '250' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(onSwap).toHaveBeenCalled())
    const saved = getInvoicingSnapshot().products.find((product) => product.name === 'Auditoría web')!
    expect(saved.priceCents).toBe(25000)
    expect(onSwap).toHaveBeenCalledWith(saved.id)
  })

  it('editar un producto guarda el cambio sin cambiar de panel', async () => {
    const onSwap = vi.fn()
    const product = getInvoicingSnapshot().products[0]
    inDialog(createElement(ProductPanelContent, { product, onClose: () => {}, onSwap }))
    fireEvent.change(screen.getByLabelText(/Precio/), { target: { value: '99' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(getInvoicingSnapshot().products.find((candidate) => candidate.id === product.id)?.priceCents).toBe(9900))
    expect(onSwap).not.toHaveBeenCalled()
  })

  it('un precio a cero no se guarda', async () => {
    const onSwap = vi.fn()
    inDialog(createElement(ProductPanelContent, { product: null, onClose: () => {}, onSwap }))
    fireEvent.change(screen.getByLabelText(/Nombre/), { target: { value: 'Gratis' } })
    fireEvent.change(screen.getByLabelText(/Precio/), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(screen.getByText('Introduce un importe mayor que cero.')).toBeTruthy())
    expect(onSwap).not.toHaveBeenCalled()
  })

  it('eliminar pide confirmación, lo quita del catálogo y cierra el panel', async () => {
    const onClose = vi.fn()
    const product = getInvoicingSnapshot().products[0]
    inDialog(createElement(ProductPanelContent, { product, onClose, onSwap: () => {} }))
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }))
    const buttons = await screen.findAllByRole('button', { name: 'Eliminar' })
    fireEvent.click(buttons.at(-1)!)
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(getInvoicingSnapshot().products.some((candidate) => candidate.id === product.id)).toBe(false)
  })
})
