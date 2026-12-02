import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  insertPortalEvent,
  getLastStatusLabel,
  insertStatusPortalEventResolvedViaRpc,
  invalidatePortalCachesForEvent,
} = vi.hoisted(() => ({
  insertPortalEvent: vi.fn(),
  getLastStatusLabel: vi.fn(),
  insertStatusPortalEventResolvedViaRpc: vi.fn(),
  invalidatePortalCachesForEvent: vi.fn(),
}))
vi.mock('@/src/modules/push/infrastructure/portal-events.supabase', () => ({
  insertPortalEvent,
  getLastStatusLabel,
  insertStatusPortalEventResolvedViaRpc,
}))
vi.mock('@/src/modules/portal/infrastructure/portal-cache-invalidation', () => ({
  invalidatePortalCachesForEvent,
}))

import {
  insertPortalEventAndInvalidate,
  resolveAndInsertStatusEvent,
} from '@/src/modules/push/application/insert-portal-event'
import type { PortalEventInput } from '@/src/modules/push/domain/portal-event'

const event: PortalEventInput = {
  eventId: 'task-state:9:2',
  partnerId: 5,
  kind: 'status',
  scope: 'tramite',
  recordId: 9,
  recordName: 'IRPF',
  stateLabel: 'Hecho',
  previousStateLabel: null,
  messageId: null,
  excerpt: null,
  byClient: false,
  occurredAt: '2026-10-23T10:00:00.000Z',
}

beforeEach(() => vi.resetAllMocks())

describe('insertPortalEventAndInvalidate', () => {
  it('un evento nuevo guarda y deja viejas las cachés del cliente', async () => {
    insertPortalEvent.mockResolvedValue('created')
    expect(await insertPortalEventAndInvalidate(event)).toBe('created')
    expect(invalidatePortalCachesForEvent).toHaveBeenCalledWith(event)
  })

  it('un reintento de Odoo (duplicado) no invalida otra vez', async () => {
    insertPortalEvent.mockResolvedValue('duplicate')
    expect(await insertPortalEventAndInvalidate(event)).toBe('duplicate')
    expect(invalidatePortalCachesForEvent).not.toHaveBeenCalled()
  })

  it('si no se puede guardar, el error sube y no se invalida nada', async () => {
    insertPortalEvent.mockRejectedValue(new Error('bd'))
    await expect(insertPortalEventAndInvalidate(event)).rejects.toThrow('bd')
    expect(invalidatePortalCachesForEvent).not.toHaveBeenCalled()
  })
})

describe('resolveAndInsertStatusEvent', () => {
  it('con la función SQL disponible: usa su resultado y no toca el camino anterior', async () => {
    insertStatusPortalEventResolvedViaRpc.mockResolvedValue({
      status: 'created',
      previousStateLabel: 'En curso',
    })

    const result = await resolveAndInsertStatusEvent(event)

    expect(result).toEqual({
      status: 'created',
      event: { ...event, previousStateLabel: 'En curso' },
    })
    expect(getLastStatusLabel).not.toHaveBeenCalled()
    expect(insertPortalEvent).not.toHaveBeenCalled()
    expect(invalidatePortalCachesForEvent).toHaveBeenCalledWith({
      ...event,
      previousStateLabel: 'En curso',
    })
  })

  it('con la función SQL disponible: un duplicado no invalida cachés', async () => {
    insertStatusPortalEventResolvedViaRpc.mockResolvedValue({
      status: 'duplicate',
      previousStateLabel: 'En curso',
    })

    expect(await resolveAndInsertStatusEvent(event)).toEqual({
      status: 'duplicate',
      event: { ...event, previousStateLabel: 'En curso' },
    })
    expect(invalidatePortalCachesForEvent).not.toHaveBeenCalled()
  })

  it('con la función SQL disponible: "ignored" no inserta ni invalida', async () => {
    insertStatusPortalEventResolvedViaRpc.mockResolvedValue({
      status: 'ignored',
      previousStateLabel: null,
    })

    expect(await resolveAndInsertStatusEvent(event)).toEqual({ status: 'ignored' })
    expect(insertPortalEvent).not.toHaveBeenCalled()
    expect(invalidatePortalCachesForEvent).not.toHaveBeenCalled()
  })

  it('sin la función SQL: usa el camino anterior (consulta el último estado y luego inserta)', async () => {
    insertStatusPortalEventResolvedViaRpc.mockResolvedValue(null)
    getLastStatusLabel.mockResolvedValue('En curso')
    insertPortalEvent.mockResolvedValue('created')

    const result = await resolveAndInsertStatusEvent(event)

    expect(getLastStatusLabel).toHaveBeenCalledWith('tramite', 9)
    expect(result).toEqual({
      status: 'created',
      event: { ...event, previousStateLabel: 'En curso' },
    })
    expect(invalidatePortalCachesForEvent).toHaveBeenCalledWith({
      ...event,
      previousStateLabel: 'En curso',
    })
  })

  it('sin la función SQL: mismo estado visible que el último conocido, ignorado', async () => {
    insertStatusPortalEventResolvedViaRpc.mockResolvedValue(null)
    getLastStatusLabel.mockResolvedValue('Hecho')

    expect(await resolveAndInsertStatusEvent(event)).toEqual({ status: 'ignored' })
    expect(insertPortalEvent).not.toHaveBeenCalled()
  })

  it('sin la función SQL: si falla la consulta del último estado, el error sube', async () => {
    insertStatusPortalEventResolvedViaRpc.mockResolvedValue(null)
    getLastStatusLabel.mockRejectedValue(new Error('bd'))

    await expect(resolveAndInsertStatusEvent(event)).rejects.toThrow('bd')
    expect(insertPortalEvent).not.toHaveBeenCalled()
  })
})
