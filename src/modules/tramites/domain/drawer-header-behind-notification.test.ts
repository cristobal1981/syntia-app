import { describe, expect, it } from 'vitest'

import type { PortalNotification } from '@/src/modules/portal/domain/portal-notifications-types'
import {
  tramiteHeaderBehind,
  tramiteHeaderExpectation,
} from '@/src/modules/tramites/domain/drawer-header-behind-notification'
import type { TramiteListItem } from '@/src/modules/tramites/domain/merge-tramites-list'

function item(overrides: Partial<TramiteListItem> = {}): TramiteListItem {
  return {
    id: 7,
    name: 'Modelo 303',
    kind: 'tramite',
    state: '01_in_progress',
    isClosed: false,
    attachmentCount: 0,
    modifiedAt: '2026-12-01 10:00:00',
    createdAt: '2026-11-01 10:00:00',
    priority: 0,
    assignees: [{ userId: 1, name: 'Ari' }],
    assignedNotifyPartnerIds: [],
    ...overrides,
  }
}

function notification(overrides: Partial<PortalNotification>): PortalNotification {
  return {
    scope: 'tramite',
    recordId: 7,
    recordKind: 'task',
    name: 'Modelo 303',
    reason: 'status_change',
    latestDate: '2026-12-01 11:00:00',
    ...overrides,
  }
}

describe('tramiteHeaderExpectation', () => {
  it('toma el estado nuevo del aviso de cambio de estado y el responsable del de cambio de responsable', () => {
    const expectation = tramiteHeaderExpectation(
      [
        notification({ reason: 'status_change', newStateLabel: 'Hecho' }),
        notification({ reason: 'assignee_change', assigneeLabel: 'Lucía' }),
      ],
      item()
    )
    expect(expectation).toEqual({ stateLabel: 'Hecho', assigneeLabel: 'Lucía' })
  })

  it('ignora los avisos de otro registro, de otro tipo de registro y de otros motivos', () => {
    const expectation = tramiteHeaderExpectation(
      [
        notification({ recordId: 8, newStateLabel: 'Hecho' }),
        notification({ recordKind: 'ticket', newStateLabel: 'Hecho' }),
        notification({ reason: 'unread_chatter', newStateLabel: 'Hecho', assigneeLabel: 'Lucía' }),
      ],
      item()
    )
    expect(expectation).toEqual({ stateLabel: undefined, assigneeLabel: undefined })
  })

  it('una consulta casa con avisos de ticket', () => {
    const expectation = tramiteHeaderExpectation(
      [notification({ scope: 'consulta', recordKind: 'ticket', newStateLabel: 'Hecho' })],
      item({ kind: 'consulta' })
    )
    expect(expectation.stateLabel).toBe('Hecho')
  })

  it('sin avisos no espera nada', () => {
    expect(tramiteHeaderExpectation([], item())).toEqual({
      stateLabel: undefined,
      assigneeLabel: undefined,
    })
  })
})

describe('tramiteHeaderBehind', () => {
  it('el estado va por detrás si la lista aún tiene el anterior', () => {
    expect(tramiteHeaderBehind(item(), { stateLabel: 'Hecho' })).toEqual({
      state: true,
      assignees: false,
    })
  })

  it('el estado está al día cuando la lista ya trae el del aviso', () => {
    expect(tramiteHeaderBehind(item({ state: '1_done' }), { stateLabel: 'Hecho' }).state).toBe(false)
  })

  it('una consulta cerrada está al día con un aviso de «Hecho»; abierta, no', () => {
    const consulta = item({ kind: 'consulta', isClosed: true, state: undefined })
    expect(tramiteHeaderBehind(consulta, { stateLabel: 'Hecho' }).state).toBe(false)
    expect(tramiteHeaderBehind({ ...consulta, isClosed: false }, { stateLabel: 'Hecho' }).state).toBe(true)
  })

  it('el responsable va por detrás si la lista aún tiene a otra persona', () => {
    expect(tramiteHeaderBehind(item(), { assigneeLabel: 'Lucía' })).toEqual({
      state: false,
      assignees: true,
    })
  })

  it('el responsable está al día con la misma etiqueta que calcula el aviso', () => {
    const two = item({
      assignees: [
        { userId: 2, name: 'Lucía' },
        { userId: 3, name: 'Pablo' },
      ],
    })
    expect(tramiteHeaderBehind(two, { assigneeLabel: 'Lucía y Pablo' }).assignees).toBe(false)
  })

  it('sin expectativa (o vacía) no hay nada que esperar', () => {
    expect(tramiteHeaderBehind(item(), {})).toEqual({ state: false, assignees: false })
    expect(tramiteHeaderBehind(item(), { stateLabel: '', assigneeLabel: '' })).toEqual({
      state: false,
      assignees: false,
    })
  })
})
