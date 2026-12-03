import { portal } from '@/content/portal'

export type FinalizeRecoveryError = 'not_configured' | 'no_session' | 'account_disabled'

/**
 * Qué decir si, ya cambiada la contraseña, falla abrir la sesión del portal. Sin sesión la
 * contraseña nueva ya vale: se manda a entrar con ella en vez de dar el enlace por caducado.
 */
export function finalizeRecoveryErrorMessage(error: FinalizeRecoveryError): string {
  switch (error) {
    case 'account_disabled':
      return portal.reset.errors.account_disabled
    case 'no_session':
      return portal.reset.errors.password_updated_login
    case 'not_configured':
      return portal.reset.errors.not_configured
  }
}
