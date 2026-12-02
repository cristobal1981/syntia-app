import { isMissingRpcError } from '@/src/modules/directory/infrastructure/is-missing-rpc-error'
import { createSupabaseAdminClient } from '@/src/modules/directory/infrastructure/supabase-admin'
import type {
  PortalEventInput,
  PortalEventKind,
  PortalEventRow,
} from '@/src/modules/push/domain/portal-event'
import type { PortalRecordScope } from '@/src/modules/portal/domain/portal-notifications-types'

type PortalEventDbRow = {
  seq: number
  event_id: string
  partner_id: number
  kind: PortalEventKind
  scope: PortalRecordScope
  record_id: number
  record_name: string
  state_label: string | null
  previous_state_label: string | null
  message_id: number | null
  excerpt: string | null
  by_client: boolean
  occurred_at: string
  received_at: string
}

const COLUMNS =
  'seq, event_id, partner_id, kind, scope, record_id, record_name, state_label, previous_state_label, message_id, excerpt, by_client, occurred_at, received_at'

function toRow(row: PortalEventDbRow): PortalEventRow {
  return {
    seq: row.seq,
    eventId: row.event_id,
    partnerId: row.partner_id,
    kind: row.kind,
    scope: row.scope,
    recordId: row.record_id,
    recordName: row.record_name,
    stateLabel: row.state_label,
    previousStateLabel: row.previous_state_label,
    messageId: row.message_id,
    excerpt: row.excerpt,
    byClient: row.by_client,
    occurredAt: row.occurred_at,
    receivedAt: row.received_at,
  }
}

/** `duplicate`: Odoo reenvió un evento que ya estaba guardado. */
export async function insertPortalEvent(
  event: PortalEventInput
): Promise<'created' | 'duplicate'> {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('portal_events')
    .upsert(
      {
        event_id: event.eventId,
        partner_id: event.partnerId,
        kind: event.kind,
        scope: event.scope,
        record_id: event.recordId,
        record_name: event.recordName,
        state_label: event.stateLabel,
        previous_state_label: event.previousStateLabel,
        message_id: event.messageId,
        excerpt: event.excerpt,
        by_client: event.byClient,
        occurred_at: event.occurredAt,
      },
      { onConflict: 'event_id', ignoreDuplicates: true }
    )
    .select('seq')

  if (error) throw new Error(error.message)
  return (data?.length ?? 0) > 0 ? 'created' : 'duplicate'
}

/** Último estado visible guardado de ese registro, o `null` si no hay (los eventos se conservan 2 días). */
export async function getLastStatusLabel(
  scope: PortalRecordScope,
  recordId: number
): Promise<string | null> {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('portal_events')
    .select('state_label')
    .eq('kind', 'status')
    .eq('scope', scope)
    .eq('record_id', recordId)
    .order('seq', { ascending: false })
    .limit(1)

  if (error) throw new Error(error.message)
  return (data?.[0] as { state_label: string | null } | undefined)?.state_label ?? null
}

export type ResolvedStatusEventInsert = {
  status: 'created' | 'duplicate' | 'ignored'
  previousStateLabel: string | null
}

/** Tras un fallo no se reintenta la función hasta pasado este tiempo (se usa el camino anterior). */
const RESOLVE_RPC_RETRY_AFTER_FAILURE_MS = 60_000
let resolveRpcUnavailableUntil = 0

/** Solo para pruebas: olvida el último fallo de la función SQL. */
export function resetInsertPortalEventResolvedRpcFailure(): void {
  resolveRpcUnavailableUntil = 0
}

/**
 * Lee el último estado visible e inserta el evento en una sola llamada (función SQL
 * `insert_portal_event_resolved`), en vez de las dos consultas de `getLastStatusLabel` +
 * `insertPortalEvent`. Solo para eventos de cambio de estado. Devuelve `null` si hay que usar el
 * camino anterior: la función aún no existe o falla. Un fallo nunca pierde el evento: el camino
 * anterior hace lo mismo con una consulta más.
 */
export async function insertStatusPortalEventResolvedViaRpc(
  event: PortalEventInput,
  now: number = Date.now()
): Promise<ResolvedStatusEventInsert | null> {
  if (resolveRpcUnavailableUntil > now) return null

  try {
    const supabase = createSupabaseAdminClient()
    const { data, error } = await supabase.rpc('insert_portal_event_resolved', {
      p_event_id: event.eventId,
      p_partner_id: event.partnerId,
      p_kind: event.kind,
      p_scope: event.scope,
      p_record_id: event.recordId,
      p_record_name: event.recordName,
      p_state_label: event.stateLabel,
      p_previous_state_label: event.previousStateLabel,
      p_message_id: event.messageId,
      p_excerpt: event.excerpt,
      p_by_client: event.byClient,
      p_occurred_at: event.occurredAt,
    })
    if (error) {
      if (!isMissingRpcError(error)) {
        console.error('[portal] insert_portal_event_resolved falló', error.message)
      }
      resolveRpcUnavailableUntil = now + RESOLVE_RPC_RETRY_AFTER_FAILURE_MS
      return null
    }
    const row = (data as { status: string; previous_state_label: string | null }[] | null)?.[0]
    if (!row || (row.status !== 'created' && row.status !== 'duplicate' && row.status !== 'ignored')) {
      return null
    }
    return { status: row.status, previousStateLabel: row.previous_state_label }
  } catch (error) {
    console.error('[portal] insert_portal_event_resolved falló', error)
    resolveRpcUnavailableUntil = now + RESOLVE_RPC_RETRY_AFTER_FAILURE_MS
    return null
  }
}

/** Último `seq` guardado (0 si no hay eventos). */
export async function getMaxPortalEventSeq(): Promise<number> {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('portal_events')
    .select('seq')
    .order('seq', { ascending: false })
    .limit(1)

  if (error) throw new Error(error.message)
  return (data?.[0] as { seq: number } | undefined)?.seq ?? 0
}

/** Último `seq` de los eventos de ese cliente (0 si no hay): la señal barata de «hay novedades» de la campana. */
export async function getMaxPortalEventSeqForPartner(partnerId: number): Promise<number> {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('portal_events')
    .select('seq')
    .eq('partner_id', partnerId)
    .order('seq', { ascending: false })
    .limit(1)

  if (error) throw new Error(error.message)
  return (data?.[0] as { seq: number } | undefined)?.seq ?? 0
}

/** Tope de eventos que mira la señal para saber de qué tipo son: pasado esto, se asume que hay de todo. */
const KINDS_AFTER_LIMIT = 200

/**
 * Tipos de los eventos de ese cliente posteriores a `afterSeq`. `truncated`: hay más de los que se
 * miran (quien llama no debe dar por hecho que son solo de un tipo).
 */
export async function listPortalEventKindsAfter(
  partnerId: number,
  afterSeq: number
): Promise<{ kinds: PortalEventKind[]; truncated: boolean }> {
  const supabase = createSupabaseAdminClient()
  const { data, error } = await supabase
    .from('portal_events')
    .select('kind')
    .eq('partner_id', partnerId)
    .gt('seq', afterSeq)
    .order('seq', { ascending: true })
    .limit(KINDS_AFTER_LIMIT + 1)

  if (error) throw new Error(error.message)
  const rows = (data ?? []) as Array<{ kind: PortalEventKind }>
  return {
    kinds: rows.slice(0, KINDS_AFTER_LIMIT).map((row) => row.kind),
    truncated: rows.length > KINDS_AFTER_LIMIT,
  }
}

/**
 * Eventos posteriores a `afterSeq` que ya llevan un rato guardados (los
 * recientes esperan a la siguiente ejecución para agruparse), de más antiguo a
 * más nuevo y hasta `limit`.
 */
export async function listMaturePortalEvents(
  afterSeq: number,
  receivedBefore: Date,
  limit: number,
  receivedAfter?: Date,
  /** Solo los eventos de ese cliente. */
  partnerId?: number
): Promise<PortalEventRow[]> {
  const supabase = createSupabaseAdminClient()
  let query = supabase
    .from('portal_events')
    .select(COLUMNS)
    .gt('seq', afterSeq)
    .lte('received_at', receivedBefore.toISOString())
  // Lo más viejo ya no se envía: un dispositivo atascado con el cursor muy atrás no debe fijar la ventana.
  if (receivedAfter) query = query.gte('received_at', receivedAfter.toISOString())
  if (partnerId !== undefined) query = query.eq('partner_id', partnerId)
  const { data, error } = await query
    .order('seq', { ascending: true })
    .limit(limit)

  if (error) throw new Error(error.message)
  return ((data ?? []) as PortalEventDbRow[]).map(toRow)
}
