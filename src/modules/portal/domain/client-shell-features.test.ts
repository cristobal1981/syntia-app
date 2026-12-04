import { describe, expect, it } from 'vitest'

import { clientShellFeatures } from '@/src/modules/portal/domain/client-shell-features'

describe('clientShellFeatures', () => {
  it('un cliente tiene la guía de primeros pasos y, si están encendidas, las invitaciones', () => {
    expect(clientShellFeatures({ role: 'client', viewingAs: false, invitationsEnabled: true })).toEqual({
      onboardingChecklist: true,
      invite: true,
    })
  })

  it('con las invitaciones apagadas (producción) la guía sigue y la invitación desaparece', () => {
    expect(clientShellFeatures({ role: 'client', viewingAs: false, invitationsEnabled: false })).toEqual({
      onboardingChecklist: true,
      invite: false,
    })
  })

  it('el staff viendo como cliente no tiene ninguna de las dos', () => {
    expect(clientShellFeatures({ role: 'client', viewingAs: true, invitationsEnabled: true })).toEqual({
      onboardingChecklist: false,
      invite: false,
    })
  })

  it('otros roles no tienen ninguna de las dos', () => {
    expect(clientShellFeatures({ role: 'worker', viewingAs: false, invitationsEnabled: true })).toEqual({
      onboardingChecklist: false,
      invite: false,
    })
  })
})
