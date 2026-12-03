import { unstable_cache, updateTag } from 'next/cache'

import { getClientIntegrationByUserId } from '@/src/modules/directory/infrastructure/client-integrations.supabase'
import type { ObligacionNotificationSnapshot } from '@/src/modules/obligaciones/infrastructure/odoo-obligacion-notification-snapshot'
import { buildObligacionTaskIndex } from '@/src/modules/obligaciones/infrastructure/odoo-obligacion-task-index'
import type { ObligacionTaskIndex } from '@/src/modules/obligaciones/infrastructure/odoo-obligacion-task-index'
import {
  fetchPendingSignaturesFromOdoo,
  fetchSignatureHistoryFromOdoo,
} from '@/src/modules/firmas/infrastructure/odoo-sign-repository'
import type {
  PendingSignaturesSnapshot,
  SignatureHistorySnapshot,
} from '@/src/modules/firmas/domain/types'
import {
  resolveOdooErrorCode,
  type OdooServiceErrorCode,
} from '@/src/modules/portal/infrastructure/odoo-json-client'
import { fetchObligacionesFromOdoo } from '@/src/modules/obligaciones/infrastructure/odoo-obligaciones-repository'
import type { ObligacionesSnapshot } from '@/src/modules/obligaciones/domain/types'
import { fetchClientProjectIds } from '@/src/modules/portal/infrastructure/odoo-client-projects'
import type { TramitesSnapshot } from '@/src/modules/tramites/domain/types'
import { fetchTramitesFromOdoo } from '@/src/modules/tramites/infrastructure/odoo-tramites-repository'
import {
  findUnreadChatterCandidatesForRecords,
  type ChatterReadStateBootstrap,
  type ChatterUnreadCandidate,
} from '@/src/modules/portal/infrastructure/odoo-messages-repository'
import type { PortalRecordKind } from '@/src/modules/portal/domain/portal-record-types'
import { chatterReadStateKey } from '@/src/modules/portal/domain/portal-notifications-types'

const CLIENT_ODOO_PARTNER_REVALIDATE_SECONDS = 300
const TRAMITES_SNAPSHOT_REVALIDATE_SECONDS = 90
const CLIENT_PROJECT_IDS_REVALIDATE_SECONDS = 90
const OBLIGACION_TASK_INDEX_REVALIDATE_SECONDS = 90
const OBLIGACION_NOTIFICATION_SNAPSHOT_REVALIDATE_SECONDS = 90
const PENDING_SIGNATURES_SNAPSHOT_REVALIDATE_SECONDS = 90
const SIGNATURE_HISTORY_SNAPSHOT_REVALIDATE_SECONDS = 90
const CHATTER_UNREAD_BATCH_REVALIDATE_SECONDS = 60
const OBLIGACION_TREE_REVALIDATE_SECONDS = 90

/**
 * Una sola carga a la vez por clave: si ya hay una en marcha, quien llega después espera a esa y
 * recibe su resultado en vez de repetir las mismas lecturas a Odoo. `unstable_cache` no junta las
 * cargas simultáneas de una entrada expirada, y el sondeo la expira justo cuando varios renders de
 * la página la vuelven a pedir: el mismo snapshot se leía 3 o 4 veces a la vez. Solo en este
 * proceso; la carga en marcha se olvida al terminar (también si falla, para que se pueda reintentar).
 * Quien se une a una carga ya empezada recibe datos de cuando empezó, como mucho unos segundos viejos.
 */
const loadsInFlight = new Map<string, Promise<unknown>>()
const recentLoads = new Map<string, { at: number; value: unknown }>()
const RECENT_LOADS_MAX = 200

function singleFlight<T>(
  key: string,
  load: () => Promise<T>,
  options: { reuseForMs?: number } = {}
): Promise<T> {
  const recent = recentLoads.get(key)
  if (recent && options.reuseForMs && Date.now() - recent.at < options.reuseForMs) {
    return Promise.resolve(recent.value as T)
  }

  const running = loadsInFlight.get(key) as Promise<T> | undefined
  if (running) return running

  const promise: Promise<T> = load()
    .then((value) => {
      if (options.reuseForMs) {
        if (recentLoads.size >= RECENT_LOADS_MAX) recentLoads.clear()
        recentLoads.set(key, { at: Date.now(), value })
      }
      return value
    })
    .finally(() => {
      if (loadsInFlight.get(key) === promise) loadsInFlight.delete(key)
    })
  loadsInFlight.set(key, promise)
  return promise
}

/**
 * Cuánto se reutiliza, tras terminar, la última carga del snapshot de trámites. El sondeo lo expira
 * con `updateTag` dentro de una Server Action y Next repinta la página en esa misma respuesta
 * tratándolo como expirado: la segunda tanda repetía ~9 lecturas 1,5 s después de la primera.
 */
const TRAMITES_RECENT_LOAD_REUSE_MS = 5_000

/**
 * Olvida la última carga del snapshot de trámites de ese cliente. Hay que llamarla donde se
 * invalide esa caché por un cambio real (crear una consulta, un adjunto, un evento de Odoo): si no,
 * lo recién creado no aparecería hasta pasados los 5 s de reutilización.
 */
export function forgetRecentTramitesLoad(partnerId: number): void {
  recentLoads.delete(`tramites-snapshot:${partnerId}`)
}

/**
 * Igual que `TRAMITES_RECENT_LOAD_REUSE_MS`, pero para el índice de obligaciones: se pide seguido
 * (sin tiempo a que una lectura en marcha coalesque con la siguiente) desde dos sitios distintos —
 * trámites, para excluir esas tareas de su lista, y `verifyRecordAccess`, que primero comprueba el
 * acceso y luego, para un colaborador con permisos parciales, a qué sección pertenece la tarea.
 * Sin esta ventana, la segunda llamada reconstruía el árbol (3 peticiones a project.task) de cero.
 */
const OBLIGACION_TASK_INDEX_RECENT_LOAD_REUSE_MS = 5_000

/**
 * Lo último que este proceso leyó de Odoo para ese cliente, si tiene como mucho `maxAgeMs`, sin
 * provocar ninguna carga. Para comprobaciones que solo necesitan saber si un registro está ahí: lo
 * que se invalida por un cambio real (`forgetRecent…`) ya no aparece.
 */
function peekRecentLoad<T>(key: string, maxAgeMs: number): T | undefined {
  const recent = recentLoads.get(key)
  if (!recent || Date.now() - recent.at > maxAgeMs) return undefined
  return recent.value as T
}

export function peekRecentTramitesSnapshot(
  partnerId: number,
  maxAgeMs: number
): TramitesSnapshot | undefined {
  return peekRecentLoad(`tramites-snapshot:${partnerId}`, maxAgeMs)
}

export function peekRecentObligacionTaskIndex(
  partnerId: number,
  maxAgeMs: number
): ObligacionTaskIndex | undefined {
  return peekRecentLoad(`obligacion-task-index:${partnerId}`, maxAgeMs)
}

/** Ver `forgetRecentTramitesLoad`: mismo motivo, para el índice de obligaciones. */
export function forgetRecentObligacionTaskIndexLoad(partnerId: number): void {
  recentLoads.delete(`obligacion-task-index:${partnerId}`)
}

/**
 * Igual, para los proyectos del cliente: los piden seguidos el índice de obligaciones y el snapshot
 * de trámites, y `unstable_cache` no junta las dos lecturas: cada carga en frío de Trámites leía
 * project.project dos veces (medido en local con ODOO_REQUEST_LOG el 2026-12-03).
 */
const CLIENT_PROJECT_IDS_RECENT_LOAD_REUSE_MS = 5_000

function forgetRecentClientProjectIdsLoad(partnerId: number): void {
  recentLoads.delete(`client-project-ids:${partnerId}`)
}

/**
 * Entrada de la caché compartida con la hora en que se leyó de Odoo, para que CUALQUIER instancia
 * sepa su edad (la memoria de cada proceso no se comparte en Vercel). Cambiar el formato obliga a
 * cambiar la versión de la clave: una entrada antigua, sin hora, no se puede leer con este.
 */
type StampedSnapshot<T> = { loadedAt: number; value: T }
const STAMPED_CACHE_KEY_VERSION = 'stamped-v1'

/**
 * La hora se toma al empezar la carga: si esta reutiliza una lectura de los últimos 5 s
 * (`singleFlight`), la entrada parece hasta 5 s más joven de lo que es; con márgenes de 20 s es
 * aceptable.
 */
async function stamp<T>(load: () => Promise<T>): Promise<StampedSnapshot<T>> {
  const loadedAt = Date.now()
  return { loadedAt, value: await load() }
}

const EMPTY_TRAMITES_SNAPSHOT: TramitesSnapshot = {
  tasks: [],
  tickets: [],
  tagFilterActive: false,
}

const EMPTY_OBLIGACION_NOTIFICATION_SNAPSHOT: ObligacionNotificationSnapshot = {
  leaves: [],
}

const EMPTY_PENDING_SIGNATURES_SNAPSHOT: PendingSignaturesSnapshot = {
  requests: [],
}

function clientOdooPartnerCacheTag(actorId: string): string {
  return `client-odoo-partner:${actorId}`
}

export function tramitesSnapshotCacheTag(partnerId: number): string {
  return `tramites-snapshot:${partnerId}`
}

function clientProjectIdsCacheTag(partnerId: number): string {
  return `client-project-ids:${partnerId}`
}

export function obligacionTaskIndexCacheTag(partnerId: number): string {
  return `obligacion-task-index:${partnerId}`
}

export function obligacionTreeCacheTag(partnerId: number): string {
  return `obligacion-tree:${partnerId}`
}

export function obligacionNotificationSnapshotCacheTag(partnerId: number): string {
  return `obligacion-notification-snapshot:${partnerId}`
}

export function pendingSignaturesSnapshotCacheTag(partnerId: number): string {
  return `pending-signatures-snapshot:${partnerId}`
}

function signatureHistorySnapshotCacheTag(partnerId: number): string {
  return `signature-history-snapshot:${partnerId}`
}

export function chatterUnreadBatchCacheTag(partnerId: number): string {
  return `chatter-unread-batch:${partnerId}`
}

function buildChatterUnreadCacheKey(
  partnerId: number,
  groups: Array<{
    recordKind: PortalRecordKind
    records: Array<{ recordId: number }>
  }>,
  readState: Map<string, number>
): string {
  const groupParts = groups
    .map((group) => {
      const recordParts = group.records
        .map((record) => {
          const lastSeen =
            readState.get(
              chatterReadStateKey(group.recordKind, record.recordId)
            ) ?? 0
          return `${record.recordId}:${lastSeen}`
        })
        .sort()
        .join('.')
      return `${group.recordKind}:${recordParts}`
    })
    .sort()
    .join('|')

  return `${partnerId}:${groupParts}`
}

async function loadClientOdooPartnerId(actorId: string): Promise<number | null> {
  const integration = await getClientIntegrationByUserId(actorId)
  const partnerId = integration?.odoo_partner_id
  if (typeof partnerId === 'number' && partnerId > 0) {
    return partnerId
  }
  return null
}

export async function getCachedClientOdooPartnerId(
  actorId: string
): Promise<number | null> {
  const cached = unstable_cache(
    () => loadClientOdooPartnerId(actorId),
    ['client-odoo-partner', actorId],
    {
      revalidate: CLIENT_ODOO_PARTNER_REVALIDATE_SECONDS,
      tags: [clientOdooPartnerCacheTag(actorId)],
    }
  )

  return cached()
}

export async function getCachedClientProjectIds(
  partnerId: number
): Promise<number[]> {
  const cached = unstable_cache(
    () =>
      singleFlight(`client-project-ids:${partnerId}`, () => fetchClientProjectIds(partnerId), {
        reuseForMs: CLIENT_PROJECT_IDS_RECENT_LOAD_REUSE_MS,
      }),
    ['client-project-ids', String(partnerId)],
    {
      revalidate: CLIENT_PROJECT_IDS_REVALIDATE_SECONDS,
      tags: [clientProjectIdsCacheTag(partnerId)],
    }
  )

  return cached()
}

async function loadObligacionTaskIndex(partnerId: number): Promise<ObligacionTaskIndex> {
  return singleFlight(
    `obligacion-task-index:${partnerId}`,
    async () => {
      const projectIds = await getCachedClientProjectIds(partnerId)
      return buildObligacionTaskIndex(projectIds)
    },
    { reuseForMs: OBLIGACION_TASK_INDEX_RECENT_LOAD_REUSE_MS }
  )
}

function getStampedObligacionTaskIndex(
  partnerId: number
): Promise<StampedSnapshot<ObligacionTaskIndex>> {
  const cached = unstable_cache(
    () => stamp(() => loadObligacionTaskIndex(partnerId)),
    ['obligacion-task-index', String(partnerId), STAMPED_CACHE_KEY_VERSION],
    {
      revalidate: OBLIGACION_TASK_INDEX_REVALIDATE_SECONDS,
      tags: [obligacionTaskIndexCacheTag(partnerId)],
    }
  )

  return cached()
}

export async function getCachedObligacionTaskIndex(
  partnerId: number
): Promise<ObligacionTaskIndex> {
  return (await getStampedObligacionTaskIndex(partnerId)).value
}

async function loadTramitesSnapshot(partnerId: number): Promise<TramitesSnapshot> {
  return singleFlight(
    `tramites-snapshot:${partnerId}`,
    () => fetchTramitesFromOdoo(partnerId),
    { reuseForMs: TRAMITES_RECENT_LOAD_REUSE_MS }
  )
}

function getStampedTramitesSnapshot(partnerId: number): Promise<StampedSnapshot<TramitesSnapshot>> {
  const cached = unstable_cache(
    () => stamp(() => loadTramitesSnapshot(partnerId)),
    ['tramites-snapshot', String(partnerId), STAMPED_CACHE_KEY_VERSION],
    {
      revalidate: TRAMITES_SNAPSHOT_REVALIDATE_SECONDS,
      tags: [tramitesSnapshotCacheTag(partnerId)],
    }
  )

  return cached()
}

export async function getCachedTramitesSnapshot(
  partnerId: number
): Promise<TramitesSnapshot> {
  return (await getStampedTramitesSnapshot(partnerId)).value
}

/**
 * Los documentos ya no generan avisos, así que el recuento de adjuntos de cada
 * obligación no se pide a Odoo (era una consulta de ~400 ms por visita). El campo
 * se conserva en 0 por el seguimiento guardado, que ya no lo lee para avisar.
 */
function withoutAttachmentCount<T extends object>(
  leaves: T[]
): Array<T & { attachmentCount: number }> {
  return leaves.map((leaf) => ({ ...leaf, attachmentCount: 0 }))
}

async function loadObligacionNotificationSnapshot(
  partnerId: number
): Promise<ObligacionNotificationSnapshot> {
  const index = await getCachedObligacionTaskIndex(partnerId)
  return { leaves: withoutAttachmentCount(index.leaves) }
}

export async function getCachedObligacionNotificationSnapshot(
  partnerId: number
): Promise<ObligacionNotificationSnapshot> {
  const cached = unstable_cache(
    () => loadObligacionNotificationSnapshot(partnerId),
    ['obligacion-notification-snapshot', String(partnerId)],
    {
      revalidate: OBLIGACION_NOTIFICATION_SNAPSHOT_REVALIDATE_SECONDS,
      tags: [obligacionNotificationSnapshotCacheTag(partnerId)],
    }
  )

  return cached()
}

/**
 * Árbol de obligaciones de la pantalla (años, periodos y hojas con su recuento
 * de adjuntos): son 5 consultas en serie a Odoo, así que se comparte entre
 * visitas con la misma caducidad que el resto de snapshots.
 */
export async function getCachedObligacionTree(partnerId: number): Promise<ObligacionesSnapshot> {
  const cached = unstable_cache(
    () => fetchObligacionesFromOdoo(partnerId),
    ['obligacion-tree', String(partnerId)],
    {
      revalidate: OBLIGACION_TREE_REVALIDATE_SECONDS,
      tags: [obligacionTreeCacheTag(partnerId)],
    }
  )

  return cached()
}

async function loadPendingSignaturesSnapshot(
  partnerId: number
): Promise<PendingSignaturesSnapshot> {
  return singleFlight(`pending-signatures:${partnerId}`, async () => {
    const requests = await fetchPendingSignaturesFromOdoo(partnerId)
    return { requests }
  })
}

function getStampedPendingSignaturesSnapshot(
  partnerId: number
): Promise<StampedSnapshot<PendingSignaturesSnapshot>> {
  const cached = unstable_cache(
    () => stamp(() => loadPendingSignaturesSnapshot(partnerId)),
    ['pending-signatures-snapshot', String(partnerId), STAMPED_CACHE_KEY_VERSION],
    {
      revalidate: PENDING_SIGNATURES_SNAPSHOT_REVALIDATE_SECONDS,
      tags: [pendingSignaturesSnapshotCacheTag(partnerId)],
    }
  )

  return cached()
}

export async function getCachedPendingSignaturesSnapshot(
  partnerId: number
): Promise<PendingSignaturesSnapshot> {
  return (await getStampedPendingSignaturesSnapshot(partnerId)).value
}

async function loadSignatureHistorySnapshot(
  partnerId: number
): Promise<SignatureHistorySnapshot> {
  const requests = await fetchSignatureHistoryFromOdoo(partnerId)
  return { requests }
}

export async function getCachedSignatureHistorySnapshot(
  partnerId: number
): Promise<SignatureHistorySnapshot> {
  const cached = unstable_cache(
    () => loadSignatureHistorySnapshot(partnerId),
    ['signature-history-snapshot', String(partnerId)],
    {
      revalidate: SIGNATURE_HISTORY_SNAPSHOT_REVALIDATE_SECONDS,
      tags: [signatureHistorySnapshotCacheTag(partnerId)],
    }
  )

  return cached()
}

export type CachedOdooSnapshotResult<T> = {
  data: T
  odooError?: OdooServiceErrorCode
  /** La lectura renovó la caché compartida (no solo se saltó): lo siguiente que la lea ya la encuentra al día. */
  cacheRefreshed?: boolean
}

/**
 * Expira ya esas cachés para releerlas al instante (`updateTag`, solo disponible en Server Actions;
 * fuera de una devuelve `false` y quien llama carga directo, como antes). Es la forma de que la
 * lectura «fresca» del sondeo deje la caché al día en vez de tirar su resultado: sin esto, el
 * sondeo pagaba la carga entera de Odoo y, justo después, la página la volvía a pagar en frío.
 */
function expireCacheTagsNow(tags: string[]): boolean {
  try {
    for (const tag of tags) updateTag(tag)
    return true
  } catch {
    return false
  }
}

/**
 * «Actualizar» del usuario: deja caducadas, para este cliente, todas las cachés de lo que se ve en
 * trámites, obligaciones y firmas (y el chatter sin leer del aviso), de modo que el repintado
 * siguiente relea de Odoo. Solo en una Server Action (`updateTag`); fuera devuelve `false`.
 * El cliente de Odoo enlazado al usuario (identidad) no se toca.
 */
export function expireClientPortalCaches(partnerId: number): boolean {
  forgetRecentTramitesLoad(partnerId)
  forgetRecentObligacionTaskIndexLoad(partnerId)
  forgetRecentClientProjectIdsLoad(partnerId)
  return expireCacheTagsNow([
    tramitesSnapshotCacheTag(partnerId),
    clientProjectIdsCacheTag(partnerId),
    obligacionTaskIndexCacheTag(partnerId),
    obligacionTreeCacheTag(partnerId),
    obligacionNotificationSnapshotCacheTag(partnerId),
    pendingSignaturesSnapshotCacheTag(partnerId),
    signatureHistorySnapshotCacheTag(partnerId),
    chatterUnreadBatchCacheTag(partnerId),
  ])
}

async function refreshSnapshotCache<T>(input: {
  tags: string[]
  cachedLoader: () => Promise<T>
  directLoader: () => Promise<T>
  fallback: T
}): Promise<CachedOdooSnapshotResult<T>> {
  const refreshing = expireCacheTagsNow(input.tags)
  const result = await loadCachedSnapshotSafe(
    refreshing ? input.cachedLoader : input.directLoader,
    input.fallback
  )
  return refreshing && !result.odooError ? { ...result, cacheRefreshed: true } : result
}

async function loadCachedSnapshotSafe<T>(
  loader: () => Promise<T>,
  fallback: T
): Promise<CachedOdooSnapshotResult<T>> {
  try {
    return { data: await loader() }
  } catch (error) {
    return {
      data: fallback,
      odooError: resolveOdooErrorCode(error),
    }
  }
}

export async function getCachedTramitesSnapshotSafe(
  partnerId: number
): Promise<CachedOdooSnapshotResult<TramitesSnapshot>> {
  return loadCachedSnapshotSafe(
    () => getCachedTramitesSnapshot(partnerId),
    EMPTY_TRAMITES_SNAPSHOT
  )
}

export async function getCachedObligacionNotificationSnapshotSafe(
  partnerId: number
): Promise<CachedOdooSnapshotResult<ObligacionNotificationSnapshot>> {
  return loadCachedSnapshotSafe(
    () => getCachedObligacionNotificationSnapshot(partnerId),
    EMPTY_OBLIGACION_NOTIFICATION_SNAPSHOT
  )
}

export async function getCachedPendingSignaturesSnapshotSafe(
  partnerId: number
): Promise<CachedOdooSnapshotResult<PendingSignaturesSnapshot>> {
  return loadCachedSnapshotSafe(
    () => getCachedPendingSignaturesSnapshot(partnerId),
    EMPTY_PENDING_SIGNATURES_SNAPSHOT
  )
}

/**
 * Poll / server action: refleja las novedades al instante y, de paso, deja la caché de la página al
 * día con lo que acaba de leer (ver `refreshSnapshotCache`).
 */
export async function getFreshTramitesSnapshotSafe(
  partnerId: number
): Promise<CachedOdooSnapshotResult<TramitesSnapshot>> {
  return refreshSnapshotCache({
    tags: [tramitesSnapshotCacheTag(partnerId)],
    cachedLoader: () => getCachedTramitesSnapshot(partnerId),
    directLoader: () => loadTramitesSnapshot(partnerId),
    fallback: EMPTY_TRAMITES_SNAPSHOT,
  })
}

/**
 * Mismo índice que `getCachedObligacionTaskIndex` (misma clave de `singleFlight`): cuando el
 * sondeo pide esto fuera de una Server Action (no puede expirar con `updateTag`, cae aquí) a la
 * vez que trámites pide el índice para excluir esas tareas, las dos llamadas comparten una sola
 * lectura a Odoo en vez de reconstruir el árbol por duplicado.
 */
async function loadFreshObligacionNotificationSnapshot(
  partnerId: number
): Promise<ObligacionNotificationSnapshot> {
  const index = await loadObligacionTaskIndex(partnerId)
  return { leaves: withoutAttachmentCount(index.leaves) }
}

export async function getFreshObligacionNotificationSnapshotSafe(
  partnerId: number
): Promise<CachedOdooSnapshotResult<ObligacionNotificationSnapshot>> {
  return refreshSnapshotCache({
    // El snapshot sale del índice de tareas, y este de los proyectos del cliente: los tres, al día.
    tags: [
      clientProjectIdsCacheTag(partnerId),
      obligacionTaskIndexCacheTag(partnerId),
      obligacionNotificationSnapshotCacheTag(partnerId),
    ],
    cachedLoader: () => getCachedObligacionNotificationSnapshot(partnerId),
    directLoader: () => loadFreshObligacionNotificationSnapshot(partnerId),
    fallback: EMPTY_OBLIGACION_NOTIFICATION_SNAPSHOT,
  })
}

export async function getFreshPendingSignaturesSnapshotSafe(
  partnerId: number
): Promise<CachedOdooSnapshotResult<PendingSignaturesSnapshot>> {
  return refreshSnapshotCache({
    tags: [pendingSignaturesSnapshotCacheTag(partnerId)],
    cachedLoader: () => getCachedPendingSignaturesSnapshot(partnerId),
    directLoader: () => loadPendingSignaturesSnapshot(partnerId),
    fallback: EMPTY_PENDING_SIGNATURES_SNAPSHOT,
  })
}

export type RecentOrFreshSnapshotResult<T> = CachedOdooSnapshotResult<T> & {
  /** Se usó la caché compartida porque se leyó de Odoo hace como mucho `maxAgeMs`. */
  reusedRecent: boolean
}

/**
 * Primera comprobación tras cargar una página: si la caché compartida se leyó de Odoo hace como
 * mucho `maxAgeMs` (lo acaba de pagar el render, en esta instancia o en otra), se usa; si no, o si
 * leerla falla, lectura fresca. Sin entrada, leerla la llena desde Odoo: esa lectura ya es reciente.
 */
async function recentOrFresh<T>(input: {
  stamped: () => Promise<StampedSnapshot<T>>
  maxAgeMs: number
  fresh: () => Promise<CachedOdooSnapshotResult<T>>
}): Promise<RecentOrFreshSnapshotResult<T>> {
  try {
    const entry = await input.stamped()
    if (Date.now() - entry.loadedAt <= input.maxAgeMs) {
      return { data: entry.value, reusedRecent: true }
    }
  } catch {
    // Se decide con la lectura fresca, que informa de su propio error.
  }
  return { ...(await input.fresh()), reusedRecent: false }
}

export function getRecentOrFreshTramitesSnapshotSafe(
  partnerId: number,
  maxAgeMs: number
): Promise<RecentOrFreshSnapshotResult<TramitesSnapshot>> {
  return recentOrFresh({
    stamped: () => getStampedTramitesSnapshot(partnerId),
    maxAgeMs,
    fresh: () => getFreshTramitesSnapshotSafe(partnerId),
  })
}

export function getRecentOrFreshObligacionNotificationSnapshotSafe(
  partnerId: number,
  maxAgeMs: number
): Promise<RecentOrFreshSnapshotResult<ObligacionNotificationSnapshot>> {
  return recentOrFresh({
    // El snapshot de avisos sale del índice de tareas: su edad es la del índice.
    stamped: async () => {
      const entry = await getStampedObligacionTaskIndex(partnerId)
      return { loadedAt: entry.loadedAt, value: { leaves: withoutAttachmentCount(entry.value.leaves) } }
    },
    maxAgeMs,
    fresh: () => getFreshObligacionNotificationSnapshotSafe(partnerId),
  })
}

export function getRecentOrFreshPendingSignaturesSnapshotSafe(
  partnerId: number,
  maxAgeMs: number
): Promise<RecentOrFreshSnapshotResult<PendingSignaturesSnapshot>> {
  return recentOrFresh({
    stamped: () => getStampedPendingSignaturesSnapshot(partnerId),
    maxAgeMs,
    fresh: () => getFreshPendingSignaturesSnapshotSafe(partnerId),
  })
}

export async function getFreshUnreadChatterCandidates(input: {
  partnerId: number
  groups: Array<{
    resModel: string
    recordKind: PortalRecordKind
    records: Array<{ recordId: number }>
  }>
  readState: Map<string, number>
  clientPartnerId: number
}): Promise<{
  unread: ChatterUnreadCandidate[]
  bootstrapUpdates: ChatterReadStateBootstrap[]
}> {
  if (!input.groups.length) {
    return { unread: [], bootstrapUpdates: [] }
  }

  return findUnreadChatterCandidatesForRecords({
    groups: input.groups,
    readState: input.readState,
    clientPartnerId: input.clientPartnerId,
  })
}

export async function getCachedUnreadChatterCandidates(input: {
  partnerId: number
  groups: Array<{
    resModel: string
    recordKind: PortalRecordKind
    records: Array<{ recordId: number }>
  }>
  readState: Map<string, number>
  clientPartnerId: number
}): Promise<{
  unread: ChatterUnreadCandidate[]
  bootstrapUpdates: ChatterReadStateBootstrap[]
}> {
  if (!input.groups.length) {
    return { unread: [], bootstrapUpdates: [] }
  }

  const cacheKey = buildChatterUnreadCacheKey(
    input.partnerId,
    input.groups,
    input.readState
  )

  const cached = unstable_cache(
    () =>
      findUnreadChatterCandidatesForRecords({
        groups: input.groups,
        readState: input.readState,
        clientPartnerId: input.clientPartnerId,
      }),
    ['chatter-unread-batch', cacheKey],
    {
      revalidate: CHATTER_UNREAD_BATCH_REVALIDATE_SECONDS,
      tags: [chatterUnreadBatchCacheTag(input.partnerId)],
    }
  )

  return cached()
}
