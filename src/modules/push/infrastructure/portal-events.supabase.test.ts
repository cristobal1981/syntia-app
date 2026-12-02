import { beforeEach, describe, expect, it, vi } from 'vitest'

const { createSupabaseAdminClient } = vi.hoisted(() => ({ createSupabaseAdminClient: vi.fn() }))
vi.mock('@/src/modules/directory/infrastructure/supabase-admin', () => ({
  createSupabaseAdminClient,
}))

import {
  getLastStatusLabel,
  getMaxPortalEventSeq,
  getMaxPortalEventSeqForPartner,
  insertPortalEvent,
  insertStatusPortalEventResolvedViaRpc,
  listMaturePortalEvents,
  listPortalEventKindsAfter,
  resetInsertPortalEventResolvedRpcFailure,
} from '@/src/modules/push/infrastructure/portal-events.supabase'
import type { PortalEventInput } from '@/src/modules/push/domain/portal-event'

const event: PortalEventInput = {
  eventId: 'msg:1',
  partnerId: 5,
  kind: 'message',
  scope: 'tramite',
  recordId: 9,
  recordName: 'IRPF',
  stateLabel: null,
  previousStateLabel: null,
  messageId: 1,
  excerpt: 'Hola',
  byClient: false,
  occurredAt: '2026-10-22T10:00:00.000Z',
}

function chain(result: { data?: unknown; error?: { message: string } | null }) {
  const resolved = { data: result.data ?? null, error: result.error ?? null }
  const c: Record<string, ReturnType<typeof vi.fn>> = {}
  for (const name of ['select', 'upsert', 'order', 'gt', 'gte', 'lte', 'eq']) c[name] = vi.fn(() => c)
  c.limit = vi.fn(() => Promise.resolve(resolved))
  ;(c as { then?: unknown }).then = (resolve: (value: unknown) => unknown) =>
    Promise.resolve(resolved).then(resolve)
  return c
}

function use(c: ReturnType<typeof chain>) {
  const from = vi.fn(() => c)
  createSupabaseAdminClient.mockReturnValue({ from })
  return from
}

beforeEach(() => {
  vi.resetAllMocks()
  resetInsertPortalEventResolvedRpcFailure()
})

describe('insertPortalEvent', () => {
  it('inserta ignorando duplicados por event_id y traduce a columnas', async () => {
    const c = chain({ data: [{ seq: 3 }] })
    const from = use(c)

    expect(await insertPortalEvent(event)).toBe('created')
    expect(from).toHaveBeenCalledWith('portal_events')
    expect(c.upsert).toHaveBeenCalledWith(
      {
        event_id: 'msg:1',
        partner_id: 5,
        kind: 'message',
        scope: 'tramite',
        record_id: 9,
        record_name: 'IRPF',
        state_label: null,
        previous_state_label: null,
        message_id: 1,
        excerpt: 'Hola',
        by_client: false,
        occurred_at: '2026-10-22T10:00:00.000Z',
      },
      { onConflict: 'event_id', ignoreDuplicates: true }
    )
  })

  it('si el evento ya estaba guardado no devuelve fila y es un duplicado', async () => {
    use(chain({ data: [] }))
    expect(await insertPortalEvent(event)).toBe('duplicate')
  })

  it('propaga el error de BD', async () => {
    use(chain({ error: { message: 'boom' } }))
    await expect(insertPortalEvent(event)).rejects.toThrow('boom')
  })
})

describe('getMaxPortalEventSeq', () => {
  it('pide el mayor seq', async () => {
    const c = chain({ data: [{ seq: 41 }] })
    use(c)

    expect(await getMaxPortalEventSeq()).toBe(41)
    expect(c.order).toHaveBeenCalledWith('seq', { ascending: false })
    expect(c.limit).toHaveBeenCalledWith(1)
  })

  it('0 si no hay eventos', async () => {
    use(chain({ data: [] }))
    expect(await getMaxPortalEventSeq()).toBe(0)
  })

  it('propaga el error de BD', async () => {
    use(chain({ error: { message: 'boom' } }))
    await expect(getMaxPortalEventSeq()).rejects.toThrow('boom')
  })
})

describe('listMaturePortalEvents', () => {
  const dbRow = {
    seq: 8,
    event_id: 'e',
    partner_id: 5,
    kind: 'status',
    scope: 'consulta',
    record_id: 9,
    record_name: 'IVA',
    state_label: 'Hecho',
    previous_state_label: 'En curso',
    message_id: null,
    excerpt: null,
    by_client: true,
    occurred_at: '2026-10-22T10:00:00Z',
    received_at: '2026-10-22T10:00:01Z',
  }

  it('filtra por seq y antigüedad, ordena y limita', async () => {
    const c = chain({ data: [dbRow] })
    use(c)
    const cutoff = new Date('2026-10-22T10:05:00Z')

    await listMaturePortalEvents(7, cutoff, 500)

    expect(c.gt).toHaveBeenCalledWith('seq', 7)
    expect(c.lte).toHaveBeenCalledWith('received_at', cutoff.toISOString())
    expect(c.order).toHaveBeenCalledWith('seq', { ascending: true })
    expect(c.limit).toHaveBeenCalledWith(500)
  })

  it('con partnerId pide solo los eventos de ese cliente; sin él no filtra por cliente', async () => {
    const scoped = chain({ data: [] })
    use(scoped)
    await listMaturePortalEvents(0, new Date(), 10, new Date('2026-10-22T09:00:00Z'), 1233)
    expect(scoped.eq).toHaveBeenCalledWith('partner_id', 1233)
    expect(scoped.gte).toHaveBeenCalledWith('received_at', '2026-10-22T09:00:00.000Z')

    const all = chain({ data: [] })
    use(all)
    await listMaturePortalEvents(0, new Date(), 10)
    expect(all.eq).not.toHaveBeenCalled()
  })

  it('mapea las columnas al evento', async () => {
    use(chain({ data: [dbRow] }))

    expect(await listMaturePortalEvents(0, new Date(), 10)).toEqual([
      {
        seq: 8,
        eventId: 'e',
        partnerId: 5,
        kind: 'status',
        scope: 'consulta',
        recordId: 9,
        recordName: 'IVA',
        stateLabel: 'Hecho',
        previousStateLabel: 'En curso',
        messageId: null,
        excerpt: null,
        byClient: true,
        occurredAt: '2026-10-22T10:00:00Z',
        receivedAt: '2026-10-22T10:00:01Z',
      },
    ])
  })

  it('propaga el error de BD', async () => {
    use(chain({ error: { message: 'boom' } }))
    await expect(listMaturePortalEvents(0, new Date(), 10)).rejects.toThrow('boom')
  })
})

describe('getLastStatusLabel', () => {
  it('pide el último evento de estado de ese registro y ámbito', async () => {
    const c = chain({ data: [{ state_label: 'En curso' }] })
    use(c)

    expect(await getLastStatusLabel('obligacion', 77)).toBe('En curso')
    expect(c.eq).toHaveBeenCalledWith('kind', 'status')
    expect(c.eq).toHaveBeenCalledWith('scope', 'obligacion')
    expect(c.eq).toHaveBeenCalledWith('record_id', 77)
    expect(c.order).toHaveBeenCalledWith('seq', { ascending: false })
    expect(c.limit).toHaveBeenCalledWith(1)
  })

  it('null si no hay evento previo o no tenía etiqueta', async () => {
    use(chain({ data: [] }))
    expect(await getLastStatusLabel('tramite', 1)).toBeNull()

    use(chain({ data: [{ state_label: null }] }))
    expect(await getLastStatusLabel('tramite', 1)).toBeNull()
  })

  it('propaga el error de BD', async () => {
    use(chain({ error: { message: 'boom' } }))
    await expect(getLastStatusLabel('tramite', 1)).rejects.toThrow('boom')
  })
})

describe('getMaxPortalEventSeqForPartner', () => {
  it('pide el último seq solo de ese cliente', async () => {
    const c = chain({ data: [{ seq: 41 }] })
    const from = use(c)

    expect(await getMaxPortalEventSeqForPartner(1233)).toBe(41)
    expect(from).toHaveBeenCalledWith('portal_events')
    expect(c.eq).toHaveBeenCalledWith('partner_id', 1233)
    expect(c.order).toHaveBeenCalledWith('seq', { ascending: false })
    expect(c.limit).toHaveBeenCalledWith(1)
  })

  it('0 si el cliente no tiene eventos, y propaga el error de la base', async () => {
    use(chain({ data: [] }))
    expect(await getMaxPortalEventSeqForPartner(1)).toBe(0)

    use(chain({ error: { message: 'boom' } }))
    await expect(getMaxPortalEventSeqForPartner(1)).rejects.toThrow('boom')
  })
})

describe('listPortalEventKindsAfter', () => {
  it('pide solo los tipos de ese cliente posteriores a afterSeq, con tope de 200 (+1 para detectar el exceso)', async () => {
    const c = chain({ data: [{ kind: 'message' }, { kind: 'status' }] })
    const from = use(c)

    expect(await listPortalEventKindsAfter(1233, 40)).toEqual({
      kinds: ['message', 'status'],
      truncated: false,
    })
    expect(from).toHaveBeenCalledWith('portal_events')
    expect(c.select).toHaveBeenCalledWith('kind')
    expect(c.eq).toHaveBeenCalledWith('partner_id', 1233)
    expect(c.gt).toHaveBeenCalledWith('seq', 40)
    expect(c.limit).toHaveBeenCalledWith(201)
  })

  it('con más de 200 filas marca truncated y devuelve solo 200', async () => {
    use(chain({ data: Array.from({ length: 201 }, () => ({ kind: 'message' })) }))

    const result = await listPortalEventKindsAfter(1, 0)

    expect(result.truncated).toBe(true)
    expect(result.kinds).toHaveLength(200)
  })

  it('exactamente 200 no es truncado; sin filas, lista vacía; propaga el error', async () => {
    use(chain({ data: Array.from({ length: 200 }, () => ({ kind: 'message' })) }))
    expect((await listPortalEventKindsAfter(1, 0)).truncated).toBe(false)

    use(chain({ data: null }))
    expect(await listPortalEventKindsAfter(1, 0)).toEqual({ kinds: [], truncated: false })

    use(chain({ error: { message: 'boom' } }))
    await expect(listPortalEventKindsAfter(1, 0)).rejects.toThrow('boom')
  })
})

describe('insertStatusPortalEventResolvedViaRpc', () => {
  const statusEvent: PortalEventInput = { ...event, kind: 'status', stateLabel: 'Hecho' }

  function useRpc(result: { data?: unknown; error?: { code?: string; message: string } | null }) {
    const rpc = vi.fn(() => Promise.resolve({ data: result.data ?? null, error: result.error ?? null }))
    createSupabaseAdminClient.mockReturnValue({ rpc })
    return rpc
  }

  it('llama a la función con los campos del evento y traduce la fila', async () => {
    const rpc = useRpc({ data: [{ status: 'created', previous_state_label: 'En curso' }] })

    const result = await insertStatusPortalEventResolvedViaRpc(statusEvent)

    expect(rpc).toHaveBeenCalledWith('insert_portal_event_resolved', {
      p_event_id: 'msg:1',
      p_partner_id: 5,
      p_kind: 'status',
      p_scope: 'tramite',
      p_record_id: 9,
      p_record_name: 'IRPF',
      p_state_label: 'Hecho',
      p_previous_state_label: null,
      p_message_id: 1,
      p_excerpt: 'Hola',
      p_by_client: false,
      p_occurred_at: '2026-10-22T10:00:00.000Z',
    })
    expect(result).toEqual({ status: 'created', previousStateLabel: 'En curso' })
  })

  it('devuelve "duplicate" o "ignored" tal cual', async () => {
    useRpc({ data: [{ status: 'duplicate', previous_state_label: 'En curso' }] })
    expect(await insertStatusPortalEventResolvedViaRpc(statusEvent)).toEqual({
      status: 'duplicate',
      previousStateLabel: 'En curso',
    })

    useRpc({ data: [{ status: 'ignored', previous_state_label: null }] })
    expect(await insertStatusPortalEventResolvedViaRpc(statusEvent)).toEqual({
      status: 'ignored',
      previousStateLabel: null,
    })
  })

  it('si la función no existe, usa el camino anterior sin ruido y no reintenta durante 60 s', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const rpc = useRpc({ error: { code: 'PGRST202', message: 'no existe' } })

    expect(await insertStatusPortalEventResolvedViaRpc(statusEvent, 1_000)).toBeNull()
    expect(console.error).not.toHaveBeenCalled()

    expect(await insertStatusPortalEventResolvedViaRpc(statusEvent, 1_000 + 59_000)).toBeNull()
    expect(rpc).toHaveBeenCalledTimes(1)

    expect(await insertStatusPortalEventResolvedViaRpc(statusEvent, 1_000 + 61_000)).toBeNull()
    expect(rpc).toHaveBeenCalledTimes(2)
  })

  it('cualquier otro error de la función se registra y devuelve null (camino anterior)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    useRpc({ error: { code: '42501', message: 'permission denied' } })

    expect(await insertStatusPortalEventResolvedViaRpc(statusEvent, 2_000)).toBeNull()
    expect(console.error).toHaveBeenCalledTimes(1)
  })

  it('si la llamada revienta, devuelve null en vez de perder el evento', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const rpc = vi.fn(() => Promise.reject(new Error('red caída')))
    createSupabaseAdminClient.mockReturnValue({ rpc })

    expect(await insertStatusPortalEventResolvedViaRpc(statusEvent, 3_000)).toBeNull()
    expect(console.error).toHaveBeenCalledTimes(1)
  })

  it('una fila sin "status" reconocido también cae al camino anterior', async () => {
    useRpc({ data: [{ status: 'algo-raro', previous_state_label: null }] })
    expect(await insertStatusPortalEventResolvedViaRpc(statusEvent, 4_000)).toBeNull()
  })
})
