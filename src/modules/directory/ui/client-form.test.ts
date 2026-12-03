// @vitest-environment jsdom
// Igual que gestor-form.test.ts: con Cache Components la página se oculta con <Activity> y sus
// efectos se vuelven a ejecutar al volver. El resultado de `useActionState` ya tratado no debe
// repetir el toast ni `onSuccess` (`handledStateRef`). Archivo `.test.ts` sin JSX.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Activity, createElement, type ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { updateClientAction, toastSuccess, toastError } = vi.hoisted(() => ({
  updateClientAction: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('@/src/modules/directory/application/directory-mutations', () => ({
  createClientAction: vi.fn(),
  updateClientAction,
}))
vi.mock('sonner', () => ({ toast: { success: toastSuccess, error: toastError } }))
vi.mock('@/src/modules/directory/ui/client-danger-zone', () => ({ ClientDangerZone: () => null }))
vi.mock('@/src/modules/directory/ui/odoo-partner-import-picker', () => ({
  OdooPartnerImportPicker: () => null,
}))
vi.mock('@/src/modules/directory/ui/odoo-name-split-toolbar', () => ({
  OdooNameSplitToolbar: () => null,
}))

import { equipo } from '@/content/equipo'
import type { ClientRecord } from '@/src/modules/directory/domain/types'
import { ClientForm } from '@/src/modules/directory/ui/client-form'

const client: ClientRecord = {
  id: 'c1',
  name: 'Ana López',
  firstName: 'Ana',
  firstSurname: 'López',
  email: 'ana@example.com',
  clientKind: 'person',
  odooPartnerId: '42',
  driveFolderId: 'abcdefghij12',
  status: 'active',
}

const onSuccess = vi.fn()
const noop = () => {}

function view(mode: 'visible' | 'hidden') {
  // `children` va como tercer argumento; los tipos de Activity lo exigen en las props.
  const props = { mode } as ComponentProps<typeof Activity>
  return createElement(
    Activity,
    props,
    createElement(ClientForm, {
      mode: 'edit',
      client,
      clientKind: 'person',
      onClientKindChange: noop,
      advisorOptions: [],
      canAssignAdvisor: false,
      onSuccess,
      onCancel: noop,
    })
  )
}

async function submit() {
  const button = screen.getByRole('button', { name: equipo.form.save })
  await act(async () => {
    fireEvent.submit(button.closest('form')!)
  })
}

beforeEach(() => {
  updateClientAction.mockReset()
  toastSuccess.mockReset()
  toastError.mockReset()
  onSuccess.mockReset()
})

afterEach(cleanup)

describe('ClientForm dentro de <Activity> (Cache Components)', () => {
  it('un error del servidor no se repite al ocultar y volver a mostrar la página', async () => {
    updateClientAction.mockResolvedValue({ ok: false, error: 'unknown', message: 'Odoo caído' })
    const { rerender } = render(view('visible'))

    await submit()
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1))
    expect(toastError).toHaveBeenCalledWith('Odoo caído')

    rerender(view('hidden'))
    rerender(view('visible'))
    await act(async () => {})

    expect(toastError).toHaveBeenCalledTimes(1)
  })

  it('un guardado correcto no vuelve a avisar ni a llamar a onSuccess al volver a la página', async () => {
    updateClientAction.mockResolvedValue({ ok: true })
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
})
