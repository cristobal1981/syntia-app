import { beforeEach, describe, expect, it, vi } from 'vitest'

const { odooSearchRead, odooCall, fallbackUserId } = vi.hoisted(() => ({
  odooSearchRead: vi.fn(),
  odooCall: vi.fn(),
  fallbackUserId: { value: null as number | null },
}))

vi.mock('@/src/modules/portal/infrastructure/odoo-json-client', () => ({
  odooSearchRead,
  odooCall,
  mapOdooMany2OneId: (value: unknown) =>
    Array.isArray(value) && typeof value[0] === 'number' ? value[0] : undefined,
}))
vi.mock('@/src/modules/portal/infrastructure/portal-chatter-env', () => ({
  getChatterActivityFallbackUserId: () => fallbackUserId.value,
}))
vi.mock('@/src/modules/portal/infrastructure/portal-record-access', () => ({
  getOdooModelForRecordKind: (kind: 'task' | 'ticket') =>
    kind === 'task' ? 'project.task' : 'helpdesk.ticket',
}))

import {
  DIRECT_MESSAGE_ACTIVITY_SUMMARY,
  ensureDirectMessageActivity,
} from '@/src/modules/portal/infrastructure/odoo-chatter-activity'

type Rows = Record<string, unknown[]>

/** Responde a cada modelo con sus filas; `mail.activity` lleva las actividades ya abiertas. */
function mockOdoo(rows: Rows) {
  odooSearchRead.mockImplementation(async (model: string) => rows[model] ?? [])
  odooCall.mockResolvedValue(1)
}

function createdVals() {
  return odooCall.mock.calls[0][2].vals_list[0]
}

describe('ensureDirectMessageActivity', () => {
  beforeEach(() => {
    odooSearchRead.mockReset()
    odooCall.mockReset()
    fallbackUserId.value = null
  })

  it('no crea nada si ya hay una actividad abierta con ese título en el registro', async () => {
    mockOdoo({ 'mail.activity': [{ id: 9 }] })

    await expect(ensureDirectMessageActivity({ kind: 'task', recordId: 5 })).resolves.toBe(false)

    expect(odooCall).not.toHaveBeenCalled()
    expect(odooSearchRead).toHaveBeenCalledTimes(1)
    expect(odooSearchRead.mock.calls[0][1].domain).toEqual([
      ['res_model', '=', 'project.task'],
      ['res_id', '=', 5],
      ['summary', '=', DIRECT_MESSAGE_ACTIVITY_SUMMARY],
    ])
  })

  it('crea la actividad para el primer responsable de una tarea', async () => {
    mockOdoo({
      'ir.model': [{ id: 77 }],
      'project.task': [{ user_ids: [31, 32] }],
    })

    await expect(ensureDirectMessageActivity({ kind: 'task', recordId: 5 })).resolves.toBe(true)

    expect(odooCall).toHaveBeenCalledWith('mail.activity', 'create', expect.anything())
    expect(createdVals()).toEqual({
      res_model_id: 77,
      res_id: 5,
      summary: 'Mensaje directo desde Syntia',
      user_id: 31,
    })
  })

  it('en un ticket usa el responsable de user_id y el modelo de tickets', async () => {
    mockOdoo({
      'ir.model': [{ id: 88 }],
      'helpdesk.ticket': [{ user_id: [44, 'Ana'] }],
    })

    await ensureDirectMessageActivity({ kind: 'ticket', recordId: 6 })

    expect(odooSearchRead).toHaveBeenCalledWith(
      'helpdesk.ticket',
      expect.objectContaining({ fields: ['user_id'] })
    )
    expect(createdVals()).toMatchObject({ res_id: 6, user_id: 44 })
  })

  it('sin responsable usa el usuario de reserva del entorno', async () => {
    fallbackUserId.value = 12
    mockOdoo({ 'ir.model': [{ id: 90 }], 'project.task': [{ user_ids: false }] })

    await ensureDirectMessageActivity({ kind: 'task', recordId: 7 })

    expect(createdVals().user_id).toBe(12)
  })

  it('sin responsable ni reserva no manda user_id (Odoo asigna al usuario de la API)', async () => {
    mockOdoo({ 'ir.model': [{ id: 91 }], 'project.task': [{ user_ids: [] }] })

    await ensureDirectMessageActivity({ kind: 'task', recordId: 8 })

    expect(createdVals()).not.toHaveProperty('user_id')
  })

  it('falla si Odoo no conoce el modelo y no crea nada', async () => {
    mockOdoo({ 'project.task': [{ user_ids: [1] }] })
    // El id del modelo se cachea por proceso: módulo nuevo para que no lo traiga de otro test.
    vi.resetModules()
    const fresh = await import('@/src/modules/portal/infrastructure/odoo-chatter-activity')

    await expect(fresh.ensureDirectMessageActivity({ kind: 'task', recordId: 5 })).rejects.toThrow(
      'ODOO_ACTIVITY_MODEL_NOT_FOUND'
    )
    expect(odooCall).not.toHaveBeenCalled()
  })
})
