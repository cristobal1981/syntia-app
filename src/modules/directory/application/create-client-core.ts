import { updateTag } from 'next/cache'

import type { DirectoryUpdateResult } from '@/src/modules/directory/application/directory-mutations'
import { mapDirectoryEmailError } from '@/src/modules/directory/application/map-directory-email-error'
import { validateClientForm } from '@/src/modules/directory/application/validate-directory'
import type { CreateClientInput } from '@/src/modules/directory/domain/types'
import { getDirectoryRepository } from '@/src/modules/directory/infrastructure/get-directory-repository'
import { ODOO_PARTNER_CATALOG_CACHE_TAG } from '@/src/modules/directory/infrastructure/odoo-partner-env'

// A propósito SIN 'use server': todo lo que exporta un fichero 'use server' es una Server Action,
// y esta función no comprueba la sesión (su autorización es la de quien la llama: la acción con
// sesión de asesor o el webhook de Odoo con su secreto). Aquí no puede convertirse en una entrada
// pública aunque algún día la importe un componente de cliente.

export const DUPLICATE_DRIVE_FOLDER_RESULT: DirectoryUpdateResult = {
  ok: false,
  error: 'validation',
  fieldErrors: { driveFolderId: 'Esa carpeta ya está asignada a otro cliente.' },
}

/**
 * Núcleo de la creación de un cliente, sin sesión de asesor — lo usa tanto la
 * action de la UI (`createClientAction`) como el webhook público de Odoo
 * (`app/api/odoo/clientes/route.ts`) para dar de alta el acceso al portal
 * (y disparar el email de invitación/restablecimiento de contraseña) desde
 * fuera de la aplicación.
 */
export async function createClientCore(
  input: CreateClientInput
): Promise<DirectoryUpdateResult> {
  try {
    const fieldErrors = validateClientForm(input)
    if (Object.keys(fieldErrors).length) {
      return { ok: false, error: 'validation', fieldErrors }
    }

    const result = await getDirectoryRepository().createClient(input)
    updateTag(ODOO_PARTNER_CATALOG_CACHE_TAG)
    return { ok: true, inviteSent: result.inviteSent }
  } catch (error) {
    if (error instanceof Error && error.message === 'DUPLICATE_DRIVE_FOLDER') {
      return DUPLICATE_DRIVE_FOLDER_RESULT
    }
    if (error instanceof Error && error.message === 'DUPLICATE_EMAIL') {
      return {
        ok: false,
        error: 'validation',
        fieldErrors: { email: 'Ya existe un usuario con ese correo.' },
      }
    }
    const emailError = mapDirectoryEmailError(error)
    if (!emailError.ok) {
      return {
        ok: false,
        error: emailError.error === 'not_found' ? 'unknown' : emailError.error,
        message: emailError.message,
      }
    }
    return {
      ok: false,
      error: 'unknown',
      message: error instanceof Error ? error.message : undefined,
    }
  }
}
