/**
 * Qué piezas exclusivas del cliente monta el portal. Solo el propio cliente (no
 * el staff viéndolo como él) tiene la guía de primeros pasos; «Invitar a
 * alguien» además depende de su interruptor (apagado en producción).
 */
export function clientShellFeatures(input: {
  role: string
  viewingAs: boolean
  invitationsEnabled: boolean
}): { onboardingChecklist: boolean; invite: boolean } {
  const ownClient = input.role === 'client' && !input.viewingAs
  return { onboardingChecklist: ownClient, invite: ownClient && input.invitationsEnabled }
}
