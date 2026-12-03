// @vitest-environment jsdom
// Next 16 con Cache Components no desmonta la página al navegar: la oculta con <Activity> y, al
// volver, sus efectos se ejecutan de nuevo con el mismo estado de `useActionState`. El efecto que
// lanza el toast y `onSuccess` debe ignorar un resultado ya tratado (`handledStateRef`), o volver
// atrás a la página repetiría el aviso (y cerraría otra vez el drawer). Archivo `.test.ts` sin JSX.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Activity, createElement, type ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { createGestorAction, toastSuccess, toastError } = vi.hoisted(() => ({
  createGestorAction: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('@/src/modules/directory/application/directory-mutations', () => ({
  createGestorAction,
  updateGestorAction: vi.fn(),
}))
vi.mock('sonner', () => ({ toast: { success: toastSuccess, error: toastError } }))
vi.mock('@/src/modules/directory/ui/gestor-access-section', () => ({ GestorAccessSection: () => null }))
vi.mock('@/src/modules/directory/ui/gestor-danger-zone', () => ({ GestorDangerZone: () => null }))
vi.mock('@/src/modules/directory/ui/odoo-gestor-import-picker', () => ({
  OdooGestorImportPicker: () => null,
}))
vi.mock('@/src/modules/directory/ui/odoo-name-split-toolbar', () => ({
  OdooNameSplitToolbar: () => null,
}))

import { equipo } from '@/content/equipo'
import { GestorForm } from '@/src/modules/directory/ui/gestor-form'

const onSuccess = vi.fn()
const onCancel = vi.fn()

function view(mode: 'visible' | 'hidden') {
  // `children` va como tercer argumento; los tipos de Activity lo exigen en las props.
  const props = { mode } as ComponentProps<typeof Activity>
  return createElement(
    Activity,
    props,
    createElement(GestorForm, { mode: 'create', onSuccess, onCancel })
  )
}

async function submit() {
  const button = screen.getByRole('button', { name: equipo.form.createGestorButton })
  await act(async () => {
    fireEvent.submit(button.closest('form')!)
  })
}

beforeEach(() => {
  createGestorAction.mockReset()
  toastSuccess.mockReset()
  toastError.mockReset()
  onSuccess.mockReset()
})

afterEach(cleanup)

describe('GestorForm dentro de <Activity> (Cache Components)', () => {
  it('un error del servidor no se repite al ocultar y volver a mostrar la página', async () => {
    createGestorAction.mockResolvedValue({ ok: false, error: 'unknown', message: 'Odoo caído' })
    const { rerender } = render(view('visible'))

    await submit()
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1))
    expect(toastError).toHaveBeenCalledWith('Odoo caído')

    rerender(view('hidden'))
    rerender(view('visible'))
    await act(async () => {})

    expect(toastError).toHaveBeenCalledTimes(1)
  })

  it('un alta correcta no vuelve a avisar ni a llamar a onSuccess al volver a la página', async () => {
    createGestorAction.mockResolvedValue({ ok: true, inviteSent: true })
    const { rerender } = render(view('visible'))

    await submit()
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
    expect(toastSuccess).toHaveBeenCalledTimes(1)

    rerender(view('hidden'))
    rerender(view('visible'))
    await act(async () => {})

    expect(onSuccess).toHaveBeenCalledTimes(1)
    expect(toastSuccess).toHaveBeenCalledTimes(1)
  })

  it('los errores de campo del servidor siguen junto a lo escrito al volver (se conserva a propósito)', async () => {
    createGestorAction.mockResolvedValue({
      ok: false,
      error: 'validation',
      fieldErrors: { email: 'Ese correo ya existe.' },
    })
    const { rerender } = render(view('visible'))

    await submit()
    await screen.findByText('Ese correo ya existe.')

    rerender(view('hidden'))
    rerender(view('visible'))

    expect(screen.getByText('Ese correo ya existe.')).toBeTruthy()
    expect(toastError).not.toHaveBeenCalled()
  })
})
