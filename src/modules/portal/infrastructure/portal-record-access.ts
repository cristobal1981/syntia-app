import type { WorkerSectionHref } from '@/src/modules/colaboradores/domain/types'
import {
  getCachedObligacionTaskIndex,
  getCachedTramitesSnapshot,
  peekRecentObligacionTaskIndex,
  peekRecentTramitesSnapshot,
} from '@/src/modules/portal/infrastructure/cached-client-odoo-access'
import { odooSearchRead } from '@/src/modules/portal/infrastructure/odoo-json-client'
import { getOdooTicketsModel, getTicketClosedField } from '@/src/modules/tramites/infrastructure/tramites-env'

type OdooTaskAccessRow = {
  id: number
  project_id?: [number, string] | false | null
}

type OdooProjectAccessRow = {
  id: number
  partner_id?: [number, string] | false | null
}

type OdooTicketAccessRow = {
  id: number
  partner_id?: [number, string] | false | null
}

/** Tarea -> proyecto -> partner: en Odoo la tarea no lleva el partner directamente. */
async function verifyTaskBelongsToPartner(
  taskId: number,
  partnerId: number
): Promise<boolean> {
  const tasks = await odooSearchRead<OdooTaskAccessRow>('project.task', {
    domain: [['id', '=', taskId]],
    fields: ['project_id'],
    limit: 1,
  })

  const task = tasks[0]
  const projectId = Array.isArray(task?.project_id) ? task.project_id[0] : undefined
  if (!projectId) return false

  const projects = await odooSearchRead<OdooProjectAccessRow>('project.project', {
    domain: [['id', '=', projectId]],
    fields: ['partner_id'],
    limit: 1,
  })

  const project = projects[0]
  const projectPartnerId = Array.isArray(project?.partner_id)
    ? project.partner_id[0]
    : undefined
  return projectPartnerId === partnerId
}

async function verifyTicketBelongsToPartner(
  ticketId: number,
  partnerId: number
): Promise<boolean> {
  const model = getOdooTicketsModel()
  const tickets = await odooSearchRead<OdooTicketAccessRow>(model, {
    domain: [['id', '=', ticketId]],
    fields: ['partner_id'],
    limit: 1,
  })

  const ticket = tickets[0]
  const ticketPartnerId = Array.isArray(ticket?.partner_id)
    ? ticket.partner_id[0]
    : undefined
  return ticketPartnerId === partnerId
}

async function verifyRecordBelongsToPartner(
  kind: 'task' | 'ticket',
  recordId: number,
  partnerId: number
): Promise<boolean> {
  if (kind === 'task') {
    return verifyTaskBelongsToPartner(recordId, partnerId)
  }
  return verifyTicketBelongsToPartner(recordId, partnerId)
}

/**
 * Cuánto puede tener lo leído en este proceso para dar por bueno que un registro es del cliente: lo
 * mismo que vive la caché de trámites (`TRAMITES_SNAPSHOT_REVALIDATE_SECONDS`), que antes se usaba aquí.
 */
const RECENT_LOAD_MAX_AGE_MS = 90_000

function isInRecentClientLoad(
  kind: 'task' | 'ticket',
  recordId: number,
  partnerId: number
): boolean {
  const tramites = peekRecentTramitesSnapshot(partnerId, RECENT_LOAD_MAX_AGE_MS)
  if (kind === 'ticket') {
    return tramites?.tickets.some((ticket) => ticket.id === recordId) ?? false
  }
  if (tramites?.tasks.some((task) => task.id === recordId)) return true
  const obligIndex = peekRecentObligacionTaskIndex(partnerId, RECENT_LOAD_MAX_AGE_MS)
  return obligIndex?.leaves.some((leaf) => leaf.id === recordId) ?? false
}

/**
 * ¿El registro es del cliente? Si aparece en lo que este proceso leyó de Odoo hace poco, sí, sin
 * preguntar. Si no, decide la comprobación directa (una o dos lecturas), que es la fuente de verdad.
 * Nunca reconstruye los snapshots: abrir un chat con la caché fría costaba ~13 peticiones porque esta
 * comprobación releía el listado de trámites y el índice de obligaciones enteros (medido en local el
 * 2026-12-03).
 */
export async function verifyClientRecordAccess(
  kind: 'task' | 'ticket',
  recordId: number,
  partnerId: number
): Promise<boolean> {
  if (isInRecentClientLoad(kind, recordId, partnerId)) return true
  return verifyRecordBelongsToPartner(kind, recordId, partnerId)
}

/**
 * Un `project.task` es la sección `/tramites` o la sección `/obligaciones`
 * indistintamente — Odoo no lo distingue por modelo, solo por en qué
 * snapshot cacheado del cliente aparece. Necesario para que un colaborador
 * con, p. ej., solo `/obligaciones` concedida no pueda descargar adjuntos de
 * un trámite ajeno a su grant conociendo el `recordId`. Reutiliza los
 * mismos snapshots cacheados que `verifyClientRecordAccess`, así que no
 * añade llamadas a Odoo.
 */
export async function resolveTaskWorkerSection(
  taskId: number,
  partnerId: number
): Promise<WorkerSectionHref | null> {
  const [tramites, obligIndex] = await Promise.all([
    getCachedTramitesSnapshot(partnerId),
    getCachedObligacionTaskIndex(partnerId),
  ])

  if (tramites.tasks.some((task) => task.id === taskId)) {
    return '/tramites'
  }
  if (obligIndex.leaves.some((leaf) => leaf.id === taskId)) {
    return '/obligaciones'
  }
  return null
}

export function getOdooModelForRecordKind(kind: 'task' | 'ticket'): string {
  return kind === 'task' ? 'project.task' : getOdooTicketsModel()
}

export async function canClientReplyOnRecord(
  kind: 'task' | 'ticket',
  recordId: number
): Promise<boolean> {
  if (kind === 'task') {
    return true
  }

  const model = getOdooTicketsModel()
  const closedField = getTicketClosedField()
  const tickets = await odooSearchRead<Record<string, unknown>>(model, {
    domain: [['id', '=', recordId]],
    fields: [closedField],
    limit: 1,
  })

  const ticket = tickets[0]
  if (!ticket) return false

  const closedValue = ticket[closedField]
  if (closedValue === false || closedValue === null || closedValue === undefined) {
    return true
  }

  if (typeof closedValue === 'string') {
    return closedValue.trim().length === 0
  }

  return false
}
