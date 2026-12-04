import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  buildObligacionTaskIndex,
  fetchClientProjectIds,
  odooSearchRead,
  fetchObligacionesFromOdoo,
  updateTag,
  unstableCache,
  fetchTramitesFromOdoo,
  fetchPendingSignaturesFromOdoo,
} = vi.hoisted(() => ({
  updateTag: vi.fn(),
  unstableCache: vi.fn((fn: () => unknown) => fn),
  fetchTramitesFromOdoo: vi.fn(),
  fetchPendingSignaturesFromOdoo: vi.fn(),
  buildObligacionTaskIndex: vi.fn(),
  fetchObligacionesFromOdoo: vi.fn(),
  fetchClientProjectIds: vi.fn(),
  odooSearchRead: vi.fn(),
}))

vi.mock('next/cache', () => ({ unstable_cache: unstableCache, updateTag }))
vi.mock('@/src/modules/tramites/infrastructure/odoo-tramites-repository', () => ({ fetchTramitesFromOdoo }))
vi.mock('@/src/modules/firmas/infrastructure/odoo-sign-repository', () => ({
  fetchPendingSignaturesFromOdoo,
  fetchSignatureHistoryFromOdoo: vi.fn(),
}))
vi.mock('@/src/modules/obligaciones/infrastructure/odoo-obligacion-task-index', () => ({
  buildObligacionTaskIndex,
}))
vi.mock('@/src/modules/obligaciones/infrastructure/odoo-obligaciones-repository', () => ({
  fetchObligacionesFromOdoo,
}))
vi.mock('@/src/modules/portal/infrastructure/odoo-client-projects', () => ({ fetchClientProjectIds }))
vi.mock('@/src/modules/portal/infrastructure/odoo-json-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/src/modules/portal/infrastructure/odoo-json-client')>()),
  odooSearchRead,
}))

import {
  getCachedObligacionNotificationSnapshot,
  getCachedObligacionTaskIndex,
  getCachedObligacionTree,
  obligacionTreeCacheTag,
  getFreshObligacionNotificationSnapshotSafe,
  getFreshPendingSignaturesSnapshotSafe,
  getFreshTramitesSnapshotSafe,
  getCachedTramitesSnapshot,
  getCachedPendingSignaturesSnapshot,
  getRecentOrFreshTramitesSnapshotSafe,
  getRecentOrFreshObligacionNotificationSnapshotSafe,
  getRecentOrFreshPendingSignaturesSnapshotSafe,
  forgetRecentTramitesLoad,
  expireClientPortalCaches,
  getCachedClientProjectIds,
  peekRecentTramitesSnapshot,
  peekRecentObligacionTaskIndex,
} from '@/src/modules/portal/infrastructure/cached-client-odoo-access'

const leaf = { id: 11, name: 'Modelo 420', modifiedAt: '2026-10-22', state: '01_in_progress' }

beforeEach(() => {
  vi.resetAllMocks()
  unstableCache.mockImplementation((fn: () => unknown) => fn)
  fetchClientProjectIds.mockResolvedValue([1])
  buildObligacionTaskIndex.mockResolvedValue({ leaves: [leaf], years: [] })
})

describe('snapshot de obligaciones para avisos', () => {
  it('fresco: no pide los adjuntos a Odoo (los documentos ya no avisan) y deja el recuento en 0', async () => {
    const result = await getFreshObligacionNotificationSnapshotSafe(7)

    expect(odooSearchRead).not.toHaveBeenCalled()
    expect(result.data.leaves).toEqual([{ ...leaf, attachmentCount: 0 }])
    expect(result.odooError).toBeUndefined()
  })

  it('cacheado: igual, sin consulta de adjuntos', async () => {
    const result = await getCachedObligacionNotificationSnapshot(7)

    expect(odooSearchRead).not.toHaveBeenCalled()
    expect(result.leaves).toEqual([{ ...leaf, attachmentCount: 0 }])
  })

  it('sin hojas devuelve la lista vacía', async () => {
    buildObligacionTaskIndex.mockResolvedValue({ leaves: [], years: [] })
    // Partner distinto de los de arriba: con la ventana de reutilización de 5 s, reusar el 7
    // devolvería la hoja de la prueba anterior en vez de la lista vacía mockeada aquí.
    expect((await getFreshObligacionNotificationSnapshotSafe(72)).data.leaves).toEqual([])
  })

  it('fuera de una Server Action (el sondeo), comparte la lectura del índice con trámites en vez de reconstruirlo por duplicado', async () => {
    updateTag.mockImplementation(() => {
      throw new Error('updateTag can only be called from within a Server Action')
    })
    let resolveGate!: (value: { leaves: unknown[] }) => void
    const gate = new Promise<{ leaves: unknown[] }>((resolve) => {
      resolveGate = resolve
    })
    buildObligacionTaskIndex.mockReset()
    buildObligacionTaskIndex.mockReturnValue(gate)

    const porTramites = getCachedObligacionTaskIndex(9)
    const porSondeo = getFreshObligacionNotificationSnapshotSafe(9)
    resolveGate({ leaves: [leaf] })
    await Promise.all([porTramites, porSondeo])

    expect(buildObligacionTaskIndex).toHaveBeenCalledTimes(1)
  })

  it('dos llamadas SEGUIDAS (una tras otra, no a la vez) reutilizan la del cliente de los últimos 5 s en vez de reconstruir', async () => {
    buildObligacionTaskIndex.mockResolvedValue({ leaves: [leaf] })

    await getCachedObligacionTaskIndex(73)
    await getCachedObligacionTaskIndex(73)

    expect(buildObligacionTaskIndex).toHaveBeenCalledTimes(1)
  })
})

describe('árbol de obligaciones de la pantalla', () => {
  it('lo pide a Odoo para ese cliente y lo devuelve', async () => {
    const tree = { years: [{ year: 2026, label: 'Obligaciones 2026', periods: [] }] }
    fetchObligacionesFromOdoo.mockResolvedValue(tree)

    expect(await getCachedObligacionTree(7)).toEqual(tree)
    expect(fetchObligacionesFromOdoo).toHaveBeenCalledWith(7)
  })

  it('su etiqueta de caché es por cliente, para poder invalidar solo el suyo', () => {
    expect(obligacionTreeCacheTag(7)).toBe('obligacion-tree:7')
    expect(obligacionTreeCacheTag(8)).not.toBe(obligacionTreeCacheTag(7))
  })
})

describe('lectura fresca del sondeo: renueva la caché en vez de saltarla', () => {
  const snapshot = { tasks: [], tickets: [{ id: 1 }], tagFilterActive: true }

  beforeEach(() => {
    // Cada test lee como si no hubiera una carga reciente de este cliente.
    forgetRecentTramitesLoad(7)
  })

  it('trámites: expira la etiqueta del cliente, relee por la caché y lo avisa', async () => {
    fetchTramitesFromOdoo.mockResolvedValue(snapshot)

    const result = await getFreshTramitesSnapshotSafe(7)

    expect(updateTag).toHaveBeenCalledTimes(1)
    expect(updateTag).toHaveBeenCalledWith('tramites-snapshot:7')
    expect(fetchTramitesFromOdoo).toHaveBeenCalledTimes(1)
    // La relectura pasa por la caché compartida (su clave y su etiqueta), no por una carga suelta.
    expect(unstableCache).toHaveBeenCalledWith(expect.any(Function), ['tramites-snapshot', '7', 'stamped-v1'], {
      revalidate: 90,
      tags: ['tramites-snapshot:7'],
    })
    expect(result).toEqual({ data: snapshot, cacheRefreshed: true })
  })

  it('la etiqueta se expira ANTES de leer (si no, se serviría lo viejo)', async () => {
    const order: string[] = []
    updateTag.mockImplementation(() => order.push('expire'))
    fetchTramitesFromOdoo.mockImplementation(async () => {
      order.push('load')
      return snapshot
    })

    await getFreshTramitesSnapshotSafe(7)

    expect(order).toEqual(['expire', 'load'])
  })

  it('fuera de una Server Action (updateTag lanza) carga directo, como antes, sin marcar la caché como renovada', async () => {
    updateTag.mockImplementation(() => {
      throw new Error('updateTag can only be called from within a Server Action')
    })
    fetchTramitesFromOdoo.mockResolvedValue(snapshot)

    const result = await getFreshTramitesSnapshotSafe(7)

    expect(result).toEqual({ data: snapshot })
    expect(result.cacheRefreshed).toBeUndefined()
    // Sin poder expirar, no se toca la caché compartida: carga directa.
    expect(unstableCache).not.toHaveBeenCalledWith(expect.any(Function), ['tramites-snapshot', '7'], expect.anything())
  })

  it('si Odoo falla devuelve el vacío con el error y NO dice que renovó la caché', async () => {
    fetchTramitesFromOdoo.mockRejectedValue(new Error('ODOO_REQUEST_FAILED'))

    const result = await getFreshTramitesSnapshotSafe(7)

    expect(result.data).toEqual({ tasks: [], tickets: [], tagFilterActive: false })
    expect(result.odooError).toBe('odoo_unavailable')
    expect(result.cacheRefreshed).toBeUndefined()
  })

  it('obligaciones: expira proyectos, índice y snapshot del cliente, y relee', async () => {
    const result = await getFreshObligacionNotificationSnapshotSafe(7)

    expect(updateTag.mock.calls.map(([tag]) => tag).sort()).toEqual([
      'client-project-ids:7',
      'obligacion-notification-snapshot:7',
      'obligacion-task-index:7',
    ])
    expect(result.cacheRefreshed).toBe(true)
    expect(result.data.leaves).toEqual([{ ...leaf, attachmentCount: 0 }])
  })

  it('firmas pendientes: expira la etiqueta del cliente y relee', async () => {
    fetchPendingSignaturesFromOdoo.mockResolvedValue([{ id: 3 }])

    const result = await getFreshPendingSignaturesSnapshotSafe(7)

    expect(updateTag).toHaveBeenCalledWith('pending-signatures-snapshot:7')
    expect(result).toEqual({ data: { requests: [{ id: 3 }] }, cacheRefreshed: true })
  })

  it('cada cliente expira solo lo suyo', async () => {
    fetchTramitesFromOdoo.mockResolvedValue(snapshot)

    await getFreshTramitesSnapshotSafe(8)

    expect(updateTag).toHaveBeenCalledWith('tramites-snapshot:8')
    expect(updateTag).not.toHaveBeenCalledWith('tramites-snapshot:7')
  })
})

// En Vercel el render de la página y la primera comprobación de avisos suelen caer en instancias
// distintas: lo que una leyó de Odoo no constaba en la memoria de la otra y la comprobación volvía a
// leerlo todo (12 peticiones) a la vez que la página, con 429 (preview, 2026-12-03). La hora de la
// lectura viaja ahora con la entrada de la caché compartida.
describe('getRecentOrFresh…: reutiliza la caché compartida si se leyó de Odoo hace poco', () => {
  const snapshot = { tasks: [{ id: 1 }], tickets: [], tagFilterActive: false }
  const fresh = { tasks: [{ id: 2 }], tickets: [], tagFilterActive: false }

  beforeEach(() => {
    // La comprobación de avisos corre en una ruta de API: ahí `updateTag` lanza y lo fresco se lee directo.
    updateTag.mockImplementation(() => {
      throw new Error('updateTag solo en Server Actions')
    })
  })

  /** Simula la caché compartida con una entrada escrita por OTRA instancia hace `ageMs`. */
  function sharedEntry(value: unknown, ageMs: number) {
    unstableCache.mockImplementation(() => () => Promise.resolve({ loadedAt: Date.now() - ageMs, value }))
  }

  it('trámites leídos hace 8 s por otra instancia: se reutilizan sin ir a Odoo', async () => {
    sharedEntry(snapshot, 8_000)

    const result = await getRecentOrFreshTramitesSnapshotSafe(9501, 20_000)

    expect(result).toEqual({ data: snapshot, reusedRecent: true })
    expect(fetchTramitesFromOdoo).not.toHaveBeenCalled()
  })

  it('justo en el margen se reutiliza; pasado el margen se lee en fresco', async () => {
    vi.useFakeTimers()
    try {
      sharedEntry(snapshot, 20_000)
      expect((await getRecentOrFreshTramitesSnapshotSafe(9502, 20_000)).reusedRecent).toBe(true)

      fetchTramitesFromOdoo.mockResolvedValue(fresh)
      sharedEntry(snapshot, 20_001)
      const result = await getRecentOrFreshTramitesSnapshotSafe(9503, 20_000)
      expect(result.reusedRecent).toBe(false)
      expect(result.data).toEqual(fresh)
      expect(fetchTramitesFromOdoo).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('sin entrada en la caché la llena leyendo de Odoo y esa lectura cuenta como reciente (no lee dos veces)', async () => {
    fetchTramitesFromOdoo.mockResolvedValue(snapshot)

    const result = await getRecentOrFreshTramitesSnapshotSafe(9504, 20_000)

    expect(result).toEqual({ data: snapshot, reusedRecent: true })
    expect(fetchTramitesFromOdoo).toHaveBeenCalledTimes(1)
  })

  it('si leer la caché falla, lee en fresco', async () => {
    unstableCache.mockImplementation(() => () => Promise.reject(new Error('CACHE')))
    fetchTramitesFromOdoo.mockResolvedValue(fresh)

    const result = await getRecentOrFreshTramitesSnapshotSafe(9505, 20_000)

    expect(result.reusedRecent).toBe(false)
    expect(result.data).toEqual(fresh)
  })

  it('obligaciones: usa la hora del índice de tareas y devuelve las hojas sin recuento de adjuntos', async () => {
    sharedEntry({ leaves: [leaf], years: [] }, 5_000)

    const result = await getRecentOrFreshObligacionNotificationSnapshotSafe(9506, 20_000)

    expect(result).toEqual({ data: { leaves: [{ ...leaf, attachmentCount: 0 }] }, reusedRecent: true })
    expect(buildObligacionTaskIndex).not.toHaveBeenCalled()
  })

  it('obligaciones viejas: en fresco', async () => {
    sharedEntry({ leaves: [], years: [] }, 60_000)

    const result = await getRecentOrFreshObligacionNotificationSnapshotSafe(9507, 20_000)

    expect(result.reusedRecent).toBe(false)
    expect(result.data.leaves).toEqual([{ ...leaf, attachmentCount: 0 }])
  })

  it('firmas recientes se reutilizan; viejas, en fresco', async () => {
    sharedEntry({ requests: [{ id: 3 }] }, 1_000)
    expect(await getRecentOrFreshPendingSignaturesSnapshotSafe(9508, 20_000)).toEqual({
      data: { requests: [{ id: 3 }] },
      reusedRecent: true,
    })
    expect(fetchPendingSignaturesFromOdoo).not.toHaveBeenCalled()

    fetchPendingSignaturesFromOdoo.mockResolvedValue([{ id: 4 }])
    sharedEntry({ requests: [{ id: 3 }] }, 30_000)
    const old = await getRecentOrFreshPendingSignaturesSnapshotSafe(9509, 20_000)
    expect(old.reusedRecent).toBe(false)
    expect(old.data).toEqual({ requests: [{ id: 4 }] })
  })

  it('las lecturas normales de la caché siguen devolviendo solo el dato', async () => {
    sharedEntry(snapshot, 50_000)
    expect(await getCachedTramitesSnapshot(9510)).toEqual(snapshot)
    sharedEntry({ leaves: [leaf], years: [] }, 50_000)
    expect(await getCachedObligacionTaskIndex(9510)).toEqual({ leaves: [leaf], years: [] })
    sharedEntry({ requests: [] }, 50_000)
    expect(await getCachedPendingSignaturesSnapshot(9510)).toEqual({ requests: [] })
  })

  it('las claves de la caché cambian de versión: una entrada vieja (sin hora) no se lee con el formato nuevo', async () => {
    fetchTramitesFromOdoo.mockResolvedValue(snapshot)
    await getCachedTramitesSnapshot(9511)
    await getCachedObligacionTaskIndex(9511)
    fetchPendingSignaturesFromOdoo.mockResolvedValue([])
    await getCachedPendingSignaturesSnapshot(9511)

    const keys = unstableCache.mock.calls.map((call) => (call as unknown[])[1] as string[])
    for (const name of ['tramites-snapshot', 'obligacion-task-index', 'pending-signatures-snapshot']) {
      expect(keys).toContainEqual([name, '9511', 'stamped-v1'])
    }
  })
})

describe('carga única: las cargas simultáneas del mismo snapshot comparten una sola lectura', () => {
  const snapshot = { tasks: [], tickets: [], tagFilterActive: true }

  function deferred<T>() {
    let resolve!: (value: T) => void
    let reject!: (error: Error) => void
    const promise = new Promise<T>((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }

  it('dos peticiones a la vez del mismo cliente leen de Odoo una sola vez y reciben lo mismo', async () => {
    const gate = deferred<typeof snapshot>()
    fetchTramitesFromOdoo.mockReset()
    fetchTramitesFromOdoo.mockReturnValue(gate.promise)

    const first = getCachedTramitesSnapshot(8101)
    const second = getCachedTramitesSnapshot(8101)
    const third = getFreshTramitesSnapshotSafe(8101)
    gate.resolve(snapshot)

    expect(await first).toBe(snapshot)
    expect(await second).toBe(snapshot)
    expect((await third).data).toBe(snapshot)
    expect(fetchTramitesFromOdoo).toHaveBeenCalledTimes(1)
  })

  it('una petición posterior pasado el plazo de reutilización vuelve a leer (no se queda con lo viejo)', async () => {
    fetchTramitesFromOdoo.mockReset()
    fetchTramitesFromOdoo.mockResolvedValue(snapshot)
    const now = vi.spyOn(Date, 'now')
    now.mockReturnValue(1_000_000)

    await getCachedTramitesSnapshot(8102)
    now.mockReturnValue(1_000_000 + 4_999)
    await getCachedTramitesSnapshot(8102)
    expect(fetchTramitesFromOdoo).toHaveBeenCalledTimes(1)

    now.mockReturnValue(1_000_000 + 5_000)
    await getCachedTramitesSnapshot(8102)
    expect(fetchTramitesFromOdoo).toHaveBeenCalledTimes(2)
    now.mockRestore()
  })

  it('una carga que acaba de terminar se reutiliza unos segundos (la 2ª tanda del repintado tras el sondeo)', async () => {
    fetchTramitesFromOdoo.mockReset()
    fetchTramitesFromOdoo.mockResolvedValue(snapshot)

    const first = await getFreshTramitesSnapshotSafe(8108)
    const rendered = await getCachedTramitesSnapshot(8108)

    expect(rendered).toBe(first.data)
    expect(fetchTramitesFromOdoo).toHaveBeenCalledTimes(1)
  })

  it('olvidar la última carga obliga a leer de nuevo (algo acaba de cambiar: crear una consulta)', async () => {
    fetchTramitesFromOdoo.mockReset()
    fetchTramitesFromOdoo.mockResolvedValue(snapshot)

    await getCachedTramitesSnapshot(8109)
    forgetRecentTramitesLoad(8109)
    await getCachedTramitesSnapshot(8109)

    expect(fetchTramitesFromOdoo).toHaveBeenCalledTimes(2)
  })

  it('olvidar la carga de un cliente no afecta a la de otro', async () => {
    fetchTramitesFromOdoo.mockReset()
    fetchTramitesFromOdoo.mockResolvedValue(snapshot)

    await getCachedTramitesSnapshot(8110)
    await getCachedTramitesSnapshot(8111)
    forgetRecentTramitesLoad(8110)
    await getCachedTramitesSnapshot(8111)

    expect(fetchTramitesFromOdoo).toHaveBeenCalledTimes(2)
  })

  it('una carga fallida no se reutiliza', async () => {
    fetchTramitesFromOdoo.mockReset()
    fetchTramitesFromOdoo.mockRejectedValueOnce(new Error('ODOO_REQUEST_FAILED'))
    fetchTramitesFromOdoo.mockResolvedValueOnce(snapshot)

    await expect(getCachedTramitesSnapshot(8112)).rejects.toThrow()

    expect(await getCachedTramitesSnapshot(8112)).toBe(snapshot)
    expect(fetchTramitesFromOdoo).toHaveBeenCalledTimes(2)
  })

  it('las firmas no se reutilizan una vez terminadas: solo se comparte la carga en marcha', async () => {
    fetchPendingSignaturesFromOdoo.mockReset()
    fetchPendingSignaturesFromOdoo.mockResolvedValue([])

    await getCachedPendingSignaturesSnapshot(8113)
    await getCachedPendingSignaturesSnapshot(8113)

    expect(fetchPendingSignaturesFromOdoo).toHaveBeenCalledTimes(2)
  })

  it('clientes distintos no comparten la carga', async () => {
    const gate = deferred<typeof snapshot>()
    fetchTramitesFromOdoo.mockReset()
    fetchTramitesFromOdoo.mockReturnValue(gate.promise)

    const a = getCachedTramitesSnapshot(8103)
    const b = getCachedTramitesSnapshot(8104)
    gate.resolve(snapshot)
    await Promise.all([a, b])

    expect(fetchTramitesFromOdoo).toHaveBeenCalledTimes(2)
    expect(fetchTramitesFromOdoo).toHaveBeenCalledWith(8103)
    expect(fetchTramitesFromOdoo).toHaveBeenCalledWith(8104)
  })

  it('si la carga falla, todos los que esperaban reciben el error y el siguiente intento lee de nuevo', async () => {
    const gate = deferred<typeof snapshot>()
    fetchTramitesFromOdoo.mockReset()
    fetchTramitesFromOdoo.mockReturnValueOnce(gate.promise)

    const first = getCachedTramitesSnapshot(8105)
    const second = getCachedTramitesSnapshot(8105)
    const settled = Promise.allSettled([first, second])
    gate.reject(new Error('ODOO_REQUEST_FAILED'))
    const results = await settled

    expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected'])
    expect(fetchTramitesFromOdoo).toHaveBeenCalledTimes(1)

    fetchTramitesFromOdoo.mockResolvedValueOnce(snapshot)
    expect(await getCachedTramitesSnapshot(8105)).toBe(snapshot)
    expect(fetchTramitesFromOdoo).toHaveBeenCalledTimes(2)
  })

  it('las firmas pendientes también comparten la lectura en marcha', async () => {
    const gate = deferred<unknown[]>()
    fetchPendingSignaturesFromOdoo.mockReset()
    fetchPendingSignaturesFromOdoo.mockReturnValue(gate.promise)

    const a = getCachedPendingSignaturesSnapshot(8106)
    const b = getFreshPendingSignaturesSnapshotSafe(8106)
    gate.resolve([])
    await Promise.all([a, b])

    expect(fetchPendingSignaturesFromOdoo).toHaveBeenCalledTimes(1)
  })

  it('el índice de obligaciones comparte la lectura entre el snapshot de avisos y el árbol de tareas', async () => {
    const gate = deferred<{ excludedTaskIds: number[]; leaves: unknown[] }>()
    buildObligacionTaskIndex.mockReset()
    buildObligacionTaskIndex.mockReturnValue(gate.promise)
    fetchClientProjectIds.mockResolvedValue([1])

    const a = getCachedObligacionNotificationSnapshot(8107)
    const b = getCachedObligacionNotificationSnapshot(8107)
    gate.resolve({ excludedTaskIds: [], leaves: [] })
    await Promise.all([a, b])

    expect(buildObligacionTaskIndex).toHaveBeenCalledTimes(1)
  })
})

describe('proyectos del cliente: los piden el índice de obligaciones y el snapshot de trámites', () => {
  // Medido en local con ODOO_REQUEST_LOG (2026-12-03): cada carga en frío de Trámites leía
  // project.project dos veces seguidas (el índice y luego el snapshot); unstable_cache no las junta.
  it('dos llamadas SEGUIDAS del mismo cliente leen de Odoo una sola vez', async () => {
    fetchClientProjectIds.mockResolvedValue([3, 4])

    expect(await getCachedClientProjectIds(9301)).toEqual([3, 4])
    expect(await getCachedClientProjectIds(9301)).toEqual([3, 4])

    expect(fetchClientProjectIds).toHaveBeenCalledTimes(1)
  })

  it('pasados los 5 s de reutilización vuelve a leer', async () => {
    vi.useFakeTimers()
    try {
      fetchClientProjectIds.mockResolvedValue([3])
      await getCachedClientProjectIds(9302)
      vi.advanceTimersByTime(5_001)
      await getCachedClientProjectIds(9302)
      expect(fetchClientProjectIds).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('clientes distintos no comparten la lectura', async () => {
    fetchClientProjectIds.mockResolvedValue([3])
    await getCachedClientProjectIds(9303)
    await getCachedClientProjectIds(9304)
    expect(fetchClientProjectIds).toHaveBeenCalledTimes(2)
  })

  it('«Actualizar» la olvida: la siguiente lectura va a Odoo', async () => {
    fetchClientProjectIds.mockResolvedValue([3])
    await getCachedClientProjectIds(9305)
    expireClientPortalCaches(9305)
    await getCachedClientProjectIds(9305)
    expect(fetchClientProjectIds).toHaveBeenCalledTimes(2)
  })
})

describe('expireClientPortalCaches («Actualizar» del usuario)', () => {
  it('expira todas las cachés de lo que se ve de ese cliente, y solo de ese cliente', () => {
    expect(expireClientPortalCaches(7)).toBe(true)

    const tags = updateTag.mock.calls.map(([tag]) => tag).sort()
    expect(tags).toEqual(
      [
        'tramites-snapshot:7',
        'client-project-ids:7',
        'obligacion-task-index:7',
        'obligacion-tree:7',
        'obligacion-notification-snapshot:7',
        'pending-signatures-snapshot:7',
        'signature-history-snapshot:7',
        'chatter-unread-batch:7',
      ].sort()
    )
    expect(tags.every((tag) => tag.endsWith(':7'))).toBe(true)
  })

  it('no toca la caché del cliente de Odoo del usuario (identidad)', () => {
    expireClientPortalCaches(7)

    expect(updateTag.mock.calls.some(([tag]) => String(tag).startsWith('client-odoo-partner'))).toBe(
      false
    )
  })

  it('olvida la última carga de trámites: si no, se reutilizaría 5 s y «Actualizar» no leería de Odoo', async () => {
    const snapshot = { tasks: [], tickets: [], tagFilterActive: false }
    fetchTramitesFromOdoo.mockReset()
    fetchTramitesFromOdoo.mockResolvedValue(snapshot)

    await getCachedTramitesSnapshot(8120)
    expireClientPortalCaches(8120)
    await getCachedTramitesSnapshot(8120)

    expect(fetchTramitesFromOdoo).toHaveBeenCalledTimes(2)
  })

  it('fuera de una Server Action (updateTag lanza) devuelve false sin romper', () => {
    updateTag.mockImplementation(() => {
      throw new Error('fuera de una acción')
    })

    expect(expireClientPortalCaches(7)).toBe(false)
  })
})

describe('peekRecent…: lo último leído en este proceso, sin provocar cargas', () => {
  const snapshot = { tasks: [{ id: 1 }], tickets: [], tagFilterActive: false }

  it('sin ninguna carga no hay nada y no se lee de Odoo', () => {
    expect(peekRecentTramitesSnapshot(9401, 90_000)).toBeUndefined()
    expect(peekRecentObligacionTaskIndex(9401, 90_000)).toBeUndefined()
    expect(fetchTramitesFromOdoo).not.toHaveBeenCalled()
    expect(buildObligacionTaskIndex).not.toHaveBeenCalled()
  })

  it('tras cargar devuelve lo cargado dentro del margen y nada pasado el margen', async () => {
    vi.useFakeTimers()
    try {
      fetchTramitesFromOdoo.mockResolvedValue(snapshot)
      await getCachedTramitesSnapshot(9402)
      await getCachedObligacionTaskIndex(9402)

      vi.advanceTimersByTime(90_000)
      expect(peekRecentTramitesSnapshot(9402, 90_000)).toEqual(snapshot)
      expect(peekRecentObligacionTaskIndex(9402, 90_000)).toEqual({ leaves: [leaf], years: [] })

      vi.advanceTimersByTime(1)
      expect(peekRecentTramitesSnapshot(9402, 90_000)).toBeUndefined()
      expect(peekRecentObligacionTaskIndex(9402, 90_000)).toBeUndefined()
    } finally {
      vi.useRealTimers()
    }
  })

  it('es por cliente', async () => {
    fetchTramitesFromOdoo.mockResolvedValue(snapshot)
    await getCachedTramitesSnapshot(9403)
    expect(peekRecentTramitesSnapshot(9404, 90_000)).toBeUndefined()
  })

  it('lo invalidado por un cambio real («Actualizar», evento) ya no aparece', async () => {
    fetchTramitesFromOdoo.mockResolvedValue(snapshot)
    await getCachedTramitesSnapshot(9405)
    await getCachedObligacionTaskIndex(9405)
    expireClientPortalCaches(9405)
    expect(peekRecentTramitesSnapshot(9405, 90_000)).toBeUndefined()
    expect(peekRecentObligacionTaskIndex(9405, 90_000)).toBeUndefined()
  })
})
