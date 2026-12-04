import { revalidateTag } from 'next/cache'

import {
  computeFirmaWatchDeltas,
  computeRecordWatchDeltas,
  mergeAndSortPortalNotifications,
  portalNotificationFromTramiteListItem,
  watchableFromTramiteListItem,
  type PortalWatchableRecord,
} from '@/src/modules/portal/domain/compute-portal-notifications'
import type {
  PortalNotificationsCheckResult,
  PortalNotificationsStats,
  ChatterReadStateMap,
} from '@/src/modules/portal/domain/portal-notifications-types'
import {
  chatterReadStateKey,
  listKindFromRecordKind,
} from '@/src/modules/portal/domain/portal-notifications-types'
import { isTaskClosed } from '@/src/modules/tramites/domain/map-task-state'
import { resolveOdooErrorCode } from '@/src/modules/portal/infrastructure/odoo-json-client'
import {
  getCachedObligacionNotificationSnapshotSafe,
  getCachedPendingSignaturesSnapshotSafe,
  getCachedTramitesSnapshotSafe,
  getCachedUnreadChatterCandidates,
  getFreshObligacionNotificationSnapshotSafe,
  getFreshPendingSignaturesSnapshotSafe,
  getFreshTramitesSnapshotSafe,
  getFreshUnreadChatterCandidates,
  getRecentOrFreshObligacionNotificationSnapshotSafe,
  getRecentOrFreshPendingSignaturesSnapshotSafe,
  getRecentOrFreshTramitesSnapshotSafe,
  tramitesSnapshotCacheTag,
} from '@/src/modules/portal/infrastructure/cached-client-odoo-access'
import { getOdooModelForRecordKind } from '@/src/modules/portal/infrastructure/portal-record-access'
import {
  fetchChatterReadStateForUser,
  upsertChatterReadStateBatch,
} from '@/src/modules/portal/infrastructure/chatter-read-state.supabase'
import {
  fetchWatchStateForUser,
  upsertWatchStateBatch,
} from '@/src/modules/portal/infrastructure/portal-record-watch-state.supabase'
import { ensureTramitesListSeenInitialized } from '@/src/modules/tramites/application/tramites-list-seen-loader'
import { fetchTramitesListSeenState } from '@/src/modules/tramites/infrastructure/tramites-list-seen-state.supabase'
import {
  getTramiteListItemKey,
  getTramiteListRecordKind,
  mergeTramitesList,
} from '@/src/modules/tramites/domain/merge-tramites-list'
import {
  computeNewTramiteListItemKeys,
  getOpenTramiteListItemKeys,
} from '@/src/modules/tramites/domain/tramites-list-seen-state'

function readStateMapToObject(map: Map<string, number>): ChatterReadStateMap {
  return Object.fromEntries(map.entries())
}

function obligacionWatchables(
  leaves: Array<{
    id: number
    name: string
    displayLabel: string
    state?: string
    modifiedAt: string
    attachmentCount: number
  }>
): PortalWatchableRecord[] {
  return leaves.map((leaf) => ({
    scope: 'obligacion',
    recordId: leaf.id,
    // Título client-friendly ("Modelo 111 · Trimestre 2"), nunca el nombre
    // crudo de la tarea en Odoo (que arrastra el nombre del cliente).
    name: leaf.displayLabel,
    state: leaf.state,
    isClosed: isTaskClosed(leaf.state),
    attachmentCount: leaf.attachmentCount,
    modifiedAt: leaf.modifiedAt,
  }))
}

export async function loadClientPortalNotifications(input: {
  partnerId: number
  actorId: string
  /** `false` en poll/SSR de notificaciones: Odoo sin `unstable_cache`. */
  cache?: boolean
  /**
   * `true` solo en poll del cliente: escribe Supabase (bootstrap chatter, watch state, baseline trámites).
   * SSR y vistas previas deben usar `false` para no borrar novedades en otros entornos.
   */
  persist?: boolean
  /**
   * Con `cache: false`, reutiliza los snapshots de trámites, obligaciones y firmas que se cargaron
   * contra Odoo hace menos de estos ms en vez de volver a leerlos. Es el primer sondeo tras cargar
   * una página: el render acaba de pagar esa lectura y repetirla duplica ~25 peticiones. El chatter
   * se lee siempre en fresco.
   */
  reuseRecentSnapshotMs?: number
  /**
   * Solo ha llegado algún mensaje nuevo (la señal de eventos lo garantiza): los trámites,
   * obligaciones y firmas se toman de la caché de servidor y solo se relee el chatter de Odoo
   * (de 14-16 peticiones a 1-2). No se calculan ni se guardan cambios de estado, responsable ni
   * trámites nuevos: una caché más vieja que lo ya guardado los daría por revertidos.
   */
  chatterOnly?: boolean
}): Promise<PortalNotificationsCheckResult> {
  try {
    const chatterOnly = input.chatterOnly === true
    const useCache = input.cache !== false
    const persist = input.persist === true
    const snapshotsFromCache = useCache || chatterOnly

    // Primer sondeo tras cargar una página: la caché compartida dice cuándo se leyó de Odoo, así que
    // se reutiliza lo que el render acaba de pagar aunque lo leyera otra instancia (antes solo
    // contaba la memoria de este proceso y en Vercel se releía todo a la vez que la página: 429).
    const reuseMs = snapshotsFromCache ? undefined : input.reuseRecentSnapshotMs

    const loadTramitesSnapshot = (partnerId: number) =>
      reuseMs !== undefined
        ? getRecentOrFreshTramitesSnapshotSafe(partnerId, reuseMs)
        : snapshotsFromCache
          ? getCachedTramitesSnapshotSafe(partnerId)
          : getFreshTramitesSnapshotSafe(partnerId)

    const loadObligacionSnapshot = (partnerId: number) =>
      reuseMs !== undefined
        ? getRecentOrFreshObligacionNotificationSnapshotSafe(partnerId, reuseMs)
        : snapshotsFromCache
          ? getCachedObligacionNotificationSnapshotSafe(partnerId)
          : getFreshObligacionNotificationSnapshotSafe(partnerId)

    const loadFirmasSnapshot = (partnerId: number) =>
      reuseMs !== undefined
        ? getRecentOrFreshPendingSignaturesSnapshotSafe(partnerId, reuseMs)
        : snapshotsFromCache
          ? getCachedPendingSignaturesSnapshotSafe(partnerId)
          : getFreshPendingSignaturesSnapshotSafe(partnerId)

    const loadUnreadChatter = useCache
      ? getCachedUnreadChatterCandidates
      : getFreshUnreadChatterCandidates

    const [
      tramitesResult,
      obligResult,
      firmasResult,
      readState,
      watchState,
    ] = await Promise.all([
      loadTramitesSnapshot(input.partnerId),
      loadObligacionSnapshot(input.partnerId),
      loadFirmasSnapshot(input.partnerId),
      fetchChatterReadStateForUser(input.actorId),
      fetchWatchStateForUser(input.actorId),
    ])

    const reusedTramites = 'reusedRecent' in tramitesResult && tramitesResult.reusedRecent
    const tramitesSnap = tramitesResult.data
    const obligSnap = obligResult.data
    const firmasSnap = firmasResult.data

    const items = mergeTramitesList(tramitesSnap.tasks, tramitesSnap.tickets)
    const openItemKeys = getOpenTramiteListItemKeys(items)

    let tramitesBaselineInitialized = false
    const seenState = persist && !chatterOnly
      ? await (async () => {
          const previous = await fetchTramitesListSeenState(input.actorId)
          const next = await ensureTramitesListSeenInitialized(
            input.actorId,
            openItemKeys
          )
          tramitesBaselineInitialized = !previous?.initialized && next.initialized
          return next
        })()
      : ((await fetchTramitesListSeenState(input.actorId)) ?? {
          openItemKeys: [],
          initialized: false,
        })

    const portalBaselineComplete = seenState.initialized

    const openItems = items.filter((item) => !item.isClosed)
    const refs = openItems.map((item) => ({
      kind: getTramiteListRecordKind(item),
      recordId: item.id,
      name: item.name,
    }))

    const taskRecords = refs
      .filter((ref) => ref.kind === 'task')
      .map((ref) => ({ recordId: ref.recordId }))
    const ticketRecords = refs
      .filter((ref) => ref.kind === 'ticket')
      .map((ref) => ({ recordId: ref.recordId }))

    const groups = []
    if (taskRecords.length) {
      groups.push({
        resModel: getOdooModelForRecordKind('task'),
        recordKind: 'task' as const,
        records: taskRecords,
      })
    }
    if (ticketRecords.length) {
      groups.push({
        resModel: getOdooModelForRecordKind('ticket'),
        recordKind: 'ticket' as const,
        records: ticketRecords,
      })
    }

    let chatterUnread: Awaited<
      ReturnType<typeof getCachedUnreadChatterCandidates>
    >['unread'] = []
    let bootstrapUpdates: Awaited<
      ReturnType<typeof getCachedUnreadChatterCandidates>
    >['bootstrapUpdates'] = []

    if (groups.length) {
      try {
        const chatterResult = await loadUnreadChatter({
          partnerId: input.partnerId,
          groups,
          readState,
          clientPartnerId: input.partnerId,
        })

        chatterUnread = chatterResult.unread
        bootstrapUpdates = chatterResult.bootstrapUpdates
      } catch {
        // Chatter es opcional en el tick; no tumbar el resto de novedades.
      }
    }

    // Con solo chatter el contador de documentos de la lista (que sale del snapshot de trámites)
    // no se renovaría: un mensaje con adjuntos lo cambia. Solo entonces se relee ese snapshot, que
    // además deja la caché al día para el repintado que sigue.
    if (chatterOnly && chatterUnread.some((item) => item.hasAttachments)) {
      await getFreshTramitesSnapshotSafe(input.partnerId)
    }

    if (persist && bootstrapUpdates.length) {
      await upsertChatterReadStateBatch(input.actorId, bootstrapUpdates)
      for (const update of bootstrapUpdates) {
        readState.set(
          chatterReadStateKey(update.recordKind, update.recordId),
          update.lastSeenMessageId
        )
      }
    }

    const refByKey = new Map(
      refs.map((ref) => [chatterReadStateKey(ref.kind, ref.recordId), ref])
    )

    const unreadChatterWithMeta = chatterUnread
      .map((item) => {
        const ref = refByKey.get(chatterReadStateKey(item.recordKind, item.recordId))
        if (!ref) return null

        return {
          scope: listKindFromRecordKind(item.recordKind),
          recordId: item.recordId,
          name: ref.name,
          reason: 'unread_chatter' as const,
          latestDate: item.latestDate,
          recordKind: item.recordKind,
          listKind: listKindFromRecordKind(item.recordKind),
          latestMessageId: item.latestMessageId,
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)

    const newTramiteKeys = chatterOnly
      ? new Set<string>()
      : new Set(computeNewTramiteListItemKeys(items, seenState))

    const newTramiteNotifications = items
      .filter(
        (item) =>
          item.kind === 'tramite' &&
          !item.isClosed &&
          newTramiteKeys.has(getTramiteListItemKey(item))
      )
      .map((item) => portalNotificationFromTramiteListItem(item, 'new_tramite'))

    const tramiteWatchables = items.map(watchableFromTramiteListItem)
    const obligWatchables = obligacionWatchables(obligSnap.leaves)

    const noDeltas = { notifications: [], watchUpdates: [] }
    const recordDeltas = chatterOnly
      ? noDeltas
      : computeRecordWatchDeltas({
          records: [...tramiteWatchables, ...obligWatchables],
          watchState,
          portalBaselineComplete,
        })

    const firmaDeltas = chatterOnly
      ? noDeltas
      : computeFirmaWatchDeltas({
          requests: firmasSnap.requests,
          watchState,
          portalBaselineComplete,
        })

    const watchUpdates = [...recordDeltas.watchUpdates, ...firmaDeltas.watchUpdates]

    if (persist && watchUpdates.length) {
      await upsertWatchStateBatch(input.actorId, watchUpdates)
    }

    const allUnread = mergeAndSortPortalNotifications(
      unreadChatterWithMeta,
      newTramiteNotifications,
      recordDeltas.notifications,
      firmaDeltas.notifications
    )

    const odooErrors = [
      tramitesResult.odooError,
      obligResult.odooError,
      firmasResult.odooError,
    ].filter((error): error is NonNullable<typeof error> => Boolean(error))

    const allOdooFailed =
      tramitesResult.odooError &&
      obligResult.odooError &&
      firmasResult.odooError &&
      items.length === 0 &&
      obligSnap.leaves.length === 0 &&
      firmasSnap.requests.length === 0

    if (allOdooFailed) {
      const rateLimited = odooErrors.every((error) => error === 'odoo_rate_limited')
      return {
        ok: false,
        error: rateLimited ? 'odoo_rate_limited' : 'odoo_unavailable',
      }
    }

    const persistedSideEffects =
      persist &&
      (bootstrapUpdates.length > 0 ||
        watchUpdates.length > 0 ||
        tramitesBaselineInitialized)

    // El snapshot de trámites vive en unstable_cache (90s) para no repetir
    // peticiones a Odoo en cada render; sin esto, un cambio de estado
    // detectado aquí tardaría hasta 90s en reflejarse en /tramites pese a
    // que el poll ya fuerza un router.refresh() justo después.
    const tramitesChanged =
      newTramiteNotifications.length > 0 ||
      recordDeltas.notifications.some(
        (notification) =>
          notification.scope === 'tramite' || notification.scope === 'consulta'
      )
    // Si la lectura ya renovó la caché (sondeo desde una Server Action), no se vuelve a expirar: la
    // página que se refresque justo después la encuentra al día en vez de reconstruirla en frío.
    if (persist && tramitesChanged && !tramitesResult.cacheRefreshed && !reusedTramites) {
      revalidateTag(tramitesSnapshotCacheTag(input.partnerId), { expire: 0 })
    }

    const openObligaciones = obligSnap.leaves.filter((leaf) => !isTaskClosed(leaf.state))
    const nextObligacion =
      openObligaciones
        .filter(
          (leaf): leaf is typeof leaf & { deadline: string } => Boolean(leaf.deadline)
        )
        .sort((a, b) => a.deadline.localeCompare(b.deadline))
        .map((leaf) => ({ name: leaf.displayLabel, deadline: leaf.deadline }))[0] ?? null

    const stats: PortalNotificationsStats = {
      activeTramitesAndConsultas: openItems.length,
      obligacionesInProgress: openObligaciones.length,
      pendingSignatures: firmasSnap.requests.length,
      nextObligacion,
    }

    return {
      ok: true,
      unread: allUnread,
      readState: readStateMapToObject(readState),
      pendingFirmaIds: firmasSnap.requests.map((request) => request.id),
      hasChanges:
        persistedSideEffects ||
        newTramiteNotifications.length > 0 ||
        recordDeltas.notifications.length > 0 ||
        firmaDeltas.notifications.length > 0,
      stats,
    }
  } catch (error) {
    return { ok: false, error: resolveOdooErrorCode(error) }
  }
}
