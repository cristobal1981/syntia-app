import { getChatterActivityFallbackUserId } from '@/src/modules/portal/infrastructure/portal-chatter-env'
import {
  mapOdooMany2OneId,
  odooCall,
  odooSearchRead,
} from '@/src/modules/portal/infrastructure/odoo-json-client'
import { getOdooModelForRecordKind } from '@/src/modules/portal/infrastructure/portal-record-access'

/** Título por el que se reconoce la actividad: si ya hay una abierta con él, no se crea otra. */
export const DIRECT_MESSAGE_ACTIVITY_SUMMARY = 'Mensaje directo desde Syntia'

const irModelIdByModel = new Map<string, number>()

async function resolveIrModelId(resModel: string): Promise<number | null> {
  const cached = irModelIdByModel.get(resModel)
  if (cached) return cached

  const rows = await odooSearchRead<{ id: number }>('ir.model', {
    domain: [['model', '=', resModel]],
    fields: ['id'],
    limit: 1,
  })
  const id = rows[0]?.id
  if (!id) return null

  irModelIdByModel.set(resModel, id)
  return id
}

/** Primer responsable (res.users) de la tarea o del ticket; si no hay, el de reserva del entorno. */
async function resolveActivityUserId(
  kind: 'task' | 'ticket',
  resModel: string,
  recordId: number
): Promise<number | null> {
  const rows = await odooSearchRead<{
    user_ids?: number[] | false | null
    user_id?: [number, string] | false | null
  }>(resModel, {
    domain: [['id', '=', recordId]],
    fields: [kind === 'task' ? 'user_ids' : 'user_id'],
    limit: 1,
  })
  const row = rows[0]

  const assigneeId =
    kind === 'task'
      ? Array.isArray(row?.user_ids)
        ? row.user_ids.find((id) => Number.isInteger(id) && id > 0)
        : undefined
      : mapOdooMany2OneId(row?.user_id)

  return assigneeId ?? getChatterActivityFallbackUserId()
}

/**
 * Avisa en Odoo de un mensaje del cliente con una actividad en el registro. Si ya hay una
 * pendiente con el mismo título en ese registro no crea otra (al marcarla hecha Odoo la borra,
 * así que el siguiente mensaje abre una nueva). Devuelve si creó la actividad.
 */
export async function ensureDirectMessageActivity(input: {
  kind: 'task' | 'ticket'
  recordId: number
}): Promise<boolean> {
  const resModel = getOdooModelForRecordKind(input.kind)

  const existing = await odooSearchRead<{ id: number }>('mail.activity', {
    domain: [
      ['res_model', '=', resModel],
      ['res_id', '=', input.recordId],
      ['summary', '=', DIRECT_MESSAGE_ACTIVITY_SUMMARY],
    ],
    fields: ['id'],
    limit: 1,
  })
  if (existing.length) return false

  const [resModelId, userId] = await Promise.all([
    resolveIrModelId(resModel),
    resolveActivityUserId(input.kind, resModel, input.recordId),
  ])
  if (!resModelId) {
    throw new Error('ODOO_ACTIVITY_MODEL_NOT_FOUND')
  }

  await odooCall<number | number[]>('mail.activity', 'create', {
    vals_list: [
      {
        res_model_id: resModelId,
        res_id: input.recordId,
        summary: DIRECT_MESSAGE_ACTIVITY_SUMMARY,
        ...(userId ? { user_id: userId } : {}),
      },
    ],
  })
  return true
}
