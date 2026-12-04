import { describe, expect, it } from 'vitest'

import { isClientInvitationsEnabled } from '@/src/modules/invitations/domain/invitations-availability'

describe('isClientInvitationsEnabled', () => {
  it('encendida en local y en previews de Vercel', () => {
    expect(isClientInvitationsEnabled({})).toBe(true)
    expect(isClientInvitationsEnabled({ VERCEL: '1', VERCEL_ENV: 'preview' })).toBe(true)
  })

  it('apagada en producción', () => {
    expect(isClientInvitationsEnabled({ VERCEL: '1', VERCEL_ENV: 'production' })).toBe(false)
  })

  it('en producción solo se enciende con CLIENT_INVITATIONS_ENABLED=1', () => {
    expect(isClientInvitationsEnabled({ VERCEL_ENV: 'production', CLIENT_INVITATIONS_ENABLED: '1' })).toBe(true)
    expect(isClientInvitationsEnabled({ VERCEL_ENV: 'production', CLIENT_INVITATIONS_ENABLED: 'true' })).toBe(false)
  })
})
