// @vitest-environment jsdom
// El editor sobre el documento en uso real: guardado automático en el almacén local, elegir
// cliente con el teclado y emitir. Archivo `.test.ts` sin JSX, como el resto de tests de UI.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { push, replace, nav } = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), nav: { search: '' } }))

vi.mock('next/navigation', () => ({
  usePathname: () => '/facturacion/facturas/nueva',
  useRouter: () => ({ push, replace, back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { getInvoicingSnapshot, localInvoicingRepository, resetInvoicing } from '@/src/modules/facturacion/infrastructure/local-invoice-store'
import { FacturacionProvider } from '@/src/modules/facturacion/ui/facturacion-provider'
import { InvoiceSheet } from '@/src/modules/facturacion/ui/invoice-sheet'

function renderSheet(invoiceId?: string) {
  return render(createElement(FacturacionProvider, null, createElement(InvoiceSheet, { invoiceId })))
}

const drafts = () => getInvoicingSnapshot().invoices.filter((invoice) => invoice.status === 'borrador')
const emitButton = () => screen.getByRole('button', { name: /^Emitir/ })

beforeEach(() => {
  resetInvoicing()
  window.history.replaceState(null, '', '/facturacion/facturas/nueva')
  push.mockReset()
  nav.search = ''
})

afterEach(() => cleanup())

describe('editor de factura', () => {
  it('sin escribir nada no guarda ningún borrador', async () => {
    const before = drafts().length
    renderSheet()
    await act(() => new Promise((resolve) => setTimeout(resolve, 1200)))
    expect(drafts()).toHaveLength(before)
    expect(screen.getByText(/sin guardar/)).toBeTruthy()
  })

  it('se guarda solo mientras se escribe, sin cliente, y la URL pasa a la del borrador', async () => {
    const before = drafts().length
    renderSheet()
    fireEvent.change(screen.getByLabelText('Concepto de la línea 1'), { target: { value: 'Mantenimiento web' } })
    fireEvent.change(screen.getByLabelText('Precio de la línea 1'), { target: { value: '350' } })

    await waitFor(() => expect(drafts()).toHaveLength(before + 1), { timeout: 3000 })
    const saved = drafts().find((invoice) => invoice.concept === 'Mantenimiento web')!
    expect(saved.counterpartyName).toBe('')
    expect(saved.baseCents).toBe(35000)
    expect(saved.lines).toHaveLength(1)
    expect(window.location.pathname).toBe(`/facturacion/facturas/${saved.id}/editar`)
    await waitFor(() => expect(screen.getByText(/borrador guardado/)).toBeTruthy())

    // Seguir escribiendo actualiza el mismo borrador.
    fireEvent.change(screen.getByLabelText('Precio de la línea 1'), { target: { value: '400' } })
    await waitFor(() => expect(drafts().find((invoice) => invoice.id === saved.id)?.baseCents).toBe(40000), { timeout: 3000 })
    expect(drafts()).toHaveLength(before + 1)
  })

  it('un precio mal escrito se marca y no se guarda', async () => {
    const before = drafts().length
    renderSheet()
    fireEvent.change(screen.getByLabelText('Concepto de la línea 1'), { target: { value: 'Algo' } })
    fireEvent.change(screen.getByLabelText('Precio de la línea 1'), { target: { value: 'abc' } })
    expect(screen.getByLabelText('Precio de la línea 1').getAttribute('aria-invalid')).toBe('true')
    await act(() => new Promise((resolve) => setTimeout(resolve, 1200)))
    expect(drafts()).toHaveLength(before)
  })

  it('al escribir en la última fila aparece otra en blanco', () => {
    renderSheet()
    expect(screen.queryByLabelText('Concepto de la línea 2')).toBeNull()
    fireEvent.change(screen.getByLabelText('Concepto de la línea 1'), { target: { value: 'Algo' } })
    expect(screen.getByLabelText('Concepto de la línea 2')).toBeTruthy()
  })

  it('elegir cliente con el teclado: se busca, se ve cómo quedaría y Enter lo asigna', async () => {
    renderSheet()
    fireEvent.change(screen.getByLabelText('Concepto de la línea 1'), { target: { value: 'Diseño' } })
    fireEvent.change(screen.getByLabelText('Precio de la línea 1'), { target: { value: '100' } })
    expect((emitButton() as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Falta el cliente para emitir')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Asignar cliente/ }))
    const search = screen.getByRole('combobox', { name: 'Buscar cliente' })
    const first = getInvoicingSnapshot().parties[0]
    fireEvent.change(search, { target: { value: first.name.slice(0, 5) } })
    expect(screen.getByRole('option', { name: new RegExp(first.name.slice(0, 5)) }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText(/quedaría así/)).toBeTruthy()
    // Mientras se elige, los totales ya se calculan con el cliente resaltado.
    expect(screen.queryByText('según el cliente')).toBeNull()

    fireEvent.keyDown(search, { key: 'Enter' })
    expect(screen.queryByRole('combobox', { name: 'Buscar cliente' })).toBeNull()
    expect(screen.getByText('Cambiar cliente')).toBeTruthy()
    expect(screen.queryByText(/para emitir/)).toBeNull()
    expect(emitButton().textContent).toMatch(/Emitir F-\d{4}-\d{4}/)
  })

  it('Escape cierra el buscador sin asignar', () => {
    renderSheet()
    fireEvent.click(screen.getByRole('button', { name: /Asignar cliente/ }))
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Buscar cliente' }), { key: 'Escape' })
    expect(screen.queryByRole('combobox', { name: 'Buscar cliente' })).toBeNull()
    expect(screen.getByRole('button', { name: /Asignar cliente/ })).toBeTruthy()
  })

  it('emitir guarda, numera y abre la factura en su panel', async () => {
    renderSheet()
    fireEvent.change(screen.getByLabelText('Concepto de la línea 1'), { target: { value: 'Consultoría' } })
    fireEvent.change(screen.getByLabelText('Precio de la línea 1'), { target: { value: '200' } })
    fireEvent.click(screen.getByRole('button', { name: /Asignar cliente/ }))
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Buscar cliente' }), { key: 'Enter' })

    fireEvent.click(emitButton())
    await waitFor(() => expect(push).toHaveBeenCalled(), { timeout: 3000 })
    const issued = getInvoicingSnapshot().invoices.find((invoice) => invoice.concept === 'Consultoría')!
    expect(issued.status).toBe('definitiva')
    expect(issued.invoiceNumber).toMatch(/^F-\d{4}-\d{4}$/)
    expect(push).toHaveBeenCalledWith(`/facturacion?factura=${issued.id}`)
  })

  it('una línea con concepto y sin precio no deja emitir: se marca al intentarlo', async () => {
    renderSheet()
    fireEvent.change(screen.getByLabelText('Concepto de la línea 1'), { target: { value: 'Con precio' } })
    fireEvent.change(screen.getByLabelText('Precio de la línea 1'), { target: { value: '50' } })
    fireEvent.change(screen.getByLabelText('Concepto de la línea 2'), { target: { value: 'Sin precio' } })
    fireEvent.click(screen.getByRole('button', { name: /Asignar cliente/ }))
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Buscar cliente' }), { key: 'Enter' })

    fireEvent.click(emitButton())
    await waitFor(() => expect(screen.getByLabelText('Precio de la línea 2').getAttribute('aria-invalid')).toBe('true'))
    expect(push).not.toHaveBeenCalled()
    expect(getInvoicingSnapshot().invoices.some((invoice) => invoice.status === 'definitiva' && invoice.concept.startsWith('Con precio'))).toBe(false)
  })

  it('desde la ficha de un cliente (?cliente=id) la factura nace con él puesto', () => {
    const party = getInvoicingSnapshot().parties[0]
    nav.search = `cliente=${party.id}`
    renderSheet()
    expect(screen.getByText(party.name)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Asignar cliente/ })).toBeNull()
  })

  it('un ?cliente= desconocido se ignora', () => {
    nav.search = 'cliente=no-existe'
    renderSheet()
    expect(screen.getByRole('button', { name: /Asignar cliente/ })).toBeTruthy()
  })

  it('la fecha de la operación de un borrador ya guardado se guarda al escribirla', async () => {
    renderSheet('ejemplo-15')
    fireEvent.change(screen.getByLabelText('Fecha de la operación (opcional)'), { target: { value: '2026-10-01' } })
    await waitFor(() => expect(drafts().find((invoice) => invoice.id === 'ejemplo-15')?.operationDate).toBe('2026-10-01'), { timeout: 3000 })
  })

  it('un borrador sin guardar no ofrece eliminar', () => {
    renderSheet()
    expect(screen.queryByRole('button', { name: 'Eliminar borrador' })).toBeNull()
  })

  it('eliminar un borrador pide confirmación, lo borra y vuelve al inicio sin volver a crearlo', async () => {
    const id = drafts()[0].id
    renderSheet(id)
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar borrador' }))
    expect(drafts().some((invoice) => invoice.id === id)).toBe(true)
    const dialog = await screen.findByRole('dialog')
    expect(dialog.textContent).toContain('no deja hueco en la numeración')
    fireEvent.click(screen.getAllByRole('button', { name: 'Eliminar borrador' }).at(-1)!)
    await waitFor(() => expect(push).toHaveBeenCalledWith('/facturacion'))
    expect(drafts().some((invoice) => invoice.id === id)).toBe(false)
    const count = drafts().length
    await act(() => new Promise((resolve) => setTimeout(resolve, 1200)))
    expect(drafts()).toHaveLength(count)
  })

  it('eliminar justo después de escribir no deja que el guardado pendiente se intente', async () => {
    const before = drafts().length
    renderSheet()
    fireEvent.change(screen.getByLabelText('Concepto de la línea 1'), { target: { value: 'Borrador nuevo' } })
    await waitFor(() => expect(drafts()).toHaveLength(before + 1), { timeout: 3000 })
    // Un cambio más y, antes de que se guarde, eliminar.
    fireEvent.change(screen.getByLabelText('Concepto de la línea 1'), { target: { value: 'Cambio de última hora' } })
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar borrador' }))
    await screen.findByRole('dialog')
    fireEvent.click(screen.getAllByRole('button', { name: 'Eliminar borrador' }).at(-1)!)
    await waitFor(() => expect(push).toHaveBeenCalledWith('/facturacion'))
    const save = vi.spyOn(localInvoicingRepository, 'saveDraft')
    await act(() => new Promise((resolve) => setTimeout(resolve, 1500)))
    expect(save).not.toHaveBeenCalled()
    save.mockRestore()
    expect(drafts()).toHaveLength(before)
  })

  it('cancelar la confirmación no borra nada', async () => {
    const id = drafts()[0].id
    renderSheet(id)
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar borrador' }))
    fireEvent.click(await screen.findByRole('button', { name: /Cancelar/ }))
    expect(drafts().some((invoice) => invoice.id === id)).toBe(true)
    expect(push).not.toHaveBeenCalled()
  })

})
