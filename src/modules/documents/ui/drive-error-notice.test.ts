// @vitest-environment jsdom
// «Un solo botón sólido por vista» en los avisos de Drive: el panel (ocupa el hueco de la lista)
// lleva su primera acción en sólido; el banner va sobre una vista que ya tiene el suyo y todo él
// va con borde. Archivo `.test.ts` (sin JSX), como el resto de tests de UI.
import { cleanup, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/components/errors/sappo', () => ({ Sappo: () => null }))

import { DriveErrorNotice } from '@/src/modules/documents/ui/drive-error-notice'

type Props = Parameters<typeof DriveErrorNotice>[0]

const noop = () => {}

function renderNotice(props: Props) {
  render(createElement(DriveErrorNotice, props))
}

function classesOf(el: Element) {
  return el.className.split(/\s+/)
}

function solidActions() {
  return [...screen.queryAllByRole('button'), ...screen.queryAllByRole('link')]
    .filter((el) => classesOf(el).includes('bg-primary'))
    .map((el) => el.textContent)
}

function isOutline(name: RegExp) {
  const el = screen.queryByRole('button', { name }) ?? screen.getByRole('link', { name })
  return classesOf(el).includes('border') && !classesOf(el).includes('bg-primary')
}

afterEach(cleanup)

describe('DriveErrorNotice: un solo botón sólido', () => {
  it('panel con Reintentar y Recargar: Reintentar sólido, Recargar con borde', () => {
    renderNotice({ variant: 'panel', code: 'unexpected', context: 'load', onRetry: noop })
    expect(solidActions()).toEqual(['Reintentar'])
    expect(isOutline(/Recargar página/)).toBe(true)
  })

  it('panel sin onRetry: Recargar queda como única acción, en sólido', () => {
    renderNotice({ variant: 'panel', code: 'unexpected', context: 'load' })
    expect(screen.queryByRole('button', { name: /Reintentar/ })).toBeNull()
    expect(solidActions()).toEqual(['Recargar página'])
  })

  it('panel de sesión caducada: Iniciar sesión en sólido', () => {
    renderNotice({ variant: 'panel', code: 'session_expired', context: 'load' })
    expect(solidActions()).toEqual(['Iniciar sesión'])
  })

  it('banner: ningún sólido (Reintentar, Recargar ni Iniciar sesión)', () => {
    renderNotice({ variant: 'banner', code: 'unexpected', context: 'upload', onRetry: noop })
    expect(solidActions()).toEqual([])
    expect(isOutline(/Reintentar/)).toBe(true)
    expect(isOutline(/Recargar página/)).toBe(true)
    cleanup()

    renderNotice({ variant: 'banner', code: 'session_expired', context: 'upload' })
    expect(solidActions()).toEqual([])
    expect(isOutline(/Iniciar sesión/)).toBe(true)
  })

  it('banner por defecto (sin variant) tampoco lleva sólido', () => {
    renderNotice({ code: 'timeout', context: 'upload', onRetry: noop })
    expect(solidActions()).toEqual([])
    expect(isOutline(/Reintentar/)).toBe(true)
  })
})
