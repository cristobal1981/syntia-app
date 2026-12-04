/**
 * «Invitar a alguien» está apagado en producción por decisión de producto: se
 * conserva entero (diálogo, acciones, cupo y tabla) para reactivarlo. Vercel
 * define `VERCEL_ENV=production` solo en el despliegue de producción, así que en
 * local y en las previews sigue encendido. Para abrirlo en producción hay que
 * poner `CLIENT_INVITATIONS_ENABLED=1` en ese entorno. Único punto de control.
 */
export function isClientInvitationsEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  return env.VERCEL_ENV !== 'production' || env.CLIENT_INVITATIONS_ENABLED === '1'
}
