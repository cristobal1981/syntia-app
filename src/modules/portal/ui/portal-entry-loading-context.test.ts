import { describe, expect, it } from 'vitest'

import { shouldShowEntryOverlayInitially } from '@/src/modules/portal/ui/portal-entry-loading-context'

function searchParamsWith(entries: Record<string, string>) {
  return new URLSearchParams(entries)
}

describe('shouldShowEntryOverlayInitially', () => {
  it('true en /dashboard con entering=1: el overlay sale ya en el primer render', () => {
    expect(shouldShowEntryOverlayInitially('/dashboard', searchParamsWith({ entering: '1' }))).toBe(
      true
    )
  })

  it('false en /dashboard sin entering: no inventa el overlay para una visita normal', () => {
    expect(shouldShowEntryOverlayInitially('/dashboard', searchParamsWith({}))).toBe(false)
  })

  it('false con entering=1 fuera de /dashboard: solo aplica a esa ruta', () => {
    expect(shouldShowEntryOverlayInitially('/tramites', searchParamsWith({ entering: '1' }))).toBe(
      false
    )
  })

  it('false si entering no es exactamente "1"', () => {
    expect(shouldShowEntryOverlayInitially('/dashboard', searchParamsWith({ entering: 'true' }))).toBe(
      false
    )
  })
})
