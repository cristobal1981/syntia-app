import { describe, expect, it } from 'vitest'

import { portal } from '@/content/portal'
import { finalizeRecoveryErrorMessage } from '@/src/modules/auth/domain/finalize-recovery-error'

// Tras cambiar la contraseña, el formulario solo avisaba de `account_disabled`: con cualquier otro
// fallo de la acción final se quedaba sin navegar y sin decir nada (registro de limpieza de código).
describe('finalizeRecoveryErrorMessage', () => {
  it('cuenta desactivada: su aviso de siempre', () => {
    expect(finalizeRecoveryErrorMessage('account_disabled')).toBe(portal.reset.errors.account_disabled)
  })

  it('sin sesión: la contraseña YA se cambió, así que se le manda a entrar con ella (no «enlace caducado»)', () => {
    expect(finalizeRecoveryErrorMessage('no_session')).toBe(portal.reset.errors.password_updated_login)
  })

  it('sin Supabase configurado: el aviso de configuración', () => {
    expect(finalizeRecoveryErrorMessage('not_configured')).toBe(portal.reset.errors.not_configured)
  })

  it('cada error tiene un texto distinto y no vacío', () => {
    const messages = (['account_disabled', 'no_session', 'not_configured'] as const).map(
      finalizeRecoveryErrorMessage
    )
    expect(new Set(messages).size).toBe(3)
    for (const message of messages) expect(message.trim()).not.toBe('')
  })
})
