'use client'

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react'
import {
  Archive,
  ChevronLeft,
  CornerLeftUp,
  ChevronRight,
  Loader2,
  MessageSquare,
  Paperclip,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { portalChatter } from '@/content/portal-chatter'
import { portalDocuments } from '@/content/portal-documents'
import { tramites } from '@/content/tramites'
import { cn } from '@/lib/utils'
import { triggerBase64Download } from '@/src/modules/portal/lib/trigger-base64-download'
import { downloadAllAttachmentsZipAction } from '@/src/modules/portal/application/portal-document-actions'
import { RecordAttachmentsPanel } from '@/src/modules/portal/ui/record-attachments-panel'
import { RecordChatterPanel } from '@/src/modules/portal/ui/record-chatter-panel'
import { RecordDetailTabs } from '@/src/modules/portal/ui/record-detail-tabs'
import { usePortalNotificationsOptional } from '@/src/modules/portal/ui/portal-notifications-context'
import {
  buildPortalShortcutTooltipCopy,
  getPortalShortcutModifierLabelFor,
} from '@/src/modules/portal/domain/portal-shortcut-platform'
import { formatPortalShortcutLabel } from '@/src/modules/portal/domain/portal-shortcuts'
import { PortalActionTooltip } from '@/src/modules/portal/ui/portal-action-tooltip'
import { usePortalShortcutOverlay } from '@/src/modules/portal/ui/portal-shortcut-overlay-context'
import { usePortalShortcut } from '@/src/modules/portal/ui/use-portal-shortcut'
import { PortalSideDrawer } from '@/src/modules/portal/ui/portal-side-drawer'
import { useRetainedValue } from '@/src/modules/portal/ui/use-retained-value'
import {
  TRAMITE_DRAWER_NEXT_SHORTCUT,
  TRAMITE_DRAWER_PREV_SHORTCUT,
} from '@/src/modules/tramites/domain/tramite-drawer-shortcuts'
import { getTramiteListItemStateBadge } from '@/src/modules/tramites/domain/filter-tramites'
import type { TramiteListItem } from '@/src/modules/tramites/domain/merge-tramites-list'
import { getTramiteListRecordKind } from '@/src/modules/tramites/domain/merge-tramites-list'
import { classifyDocumentPreview } from '@/src/modules/portal/domain/classify-document-preview'
import { notificationMatchesTramiteRecord } from '@/src/modules/portal/domain/compute-portal-notifications'
import {
  portalAttachmentFromChatterRef,
  type PortalChatterAttachmentRef,
} from '@/src/modules/portal/domain/portal-chatter-types'
import type { PortalAttachment } from '@/src/modules/portal/domain/portal-record-types'
import { DocumentPreviewDialog } from '@/src/modules/portal/ui/document-preview/document-preview-dialog'
import { getParentTramite } from '@/src/modules/tramites/domain/tramites-tree'
import { buildTramiteDatesLine } from '@/src/modules/tramites/domain/format-tramite-date'
import { ChatterPanelSkeleton } from '@/src/modules/portal/ui/chatter-skeleton'
import { BEHIND_KNOWN_MAX_WAIT_MS } from '@/src/modules/portal/domain/chat-behind-known-message'
import {
  tramiteHeaderBehind,
  tramiteHeaderExpectation,
} from '@/src/modules/tramites/domain/drawer-header-behind-notification'
import { Skeleton } from '@/components/ui/skeleton'
import { useSettledValue } from '@/lib/use-settled-value'
import { TaskStateBadge } from '@/src/modules/tramites/ui/task-state-badge'
import { TramitePriorityIndicator } from '@/src/modules/tramites/ui/tramite-priority-indicator'
import { TramiteAssignees } from '@/src/modules/tramites/ui/tramite-assignees'
import { TramiteDescription } from '@/src/modules/tramites/ui/tramite-description'
import { TramiteTypeBadge } from '@/src/modules/tramites/ui/tramite-type-badge'

type TramiteDetailTab = 'conversation' | 'documents'

type TramiteDetailDrawerProps = {
  item: TramiteListItem | null
  open: boolean
  onOpenChange: (open: boolean) => void
  initialTab?: TramiteDetailTab
  onAttachmentCountChange?: (item: TramiteListItem, attachmentCount: number) => void
  pageItems?: TramiteListItem[]
  pageItemIndex?: number
  onNavigateItem?: (item: TramiteListItem) => void
  /** Todos los trámites (sin filtrar): de ahí salen el padre y las subtareas. */
  allItems?: TramiteListItem[]
  canWriteTramites: boolean
}

/**
 * Drawer de detalle de un trámite/consulta con pestañas conversación y
 * documentos. Marca como visto chatter, cambios de estado y documentos al
 * abrir; ver los comentarios inline para el porqué del orden de los acks.
 */
/** Lo que tiene que quedarse quieto un elemento para cargar su chat al navegar rápido con las flechas. */
const ITEM_SETTLE_MS = 250

export function TramiteDetailDrawer({
  item: itemProp,
  open,
  onOpenChange,
  initialTab = 'conversation',
  onAttachmentCountChange,
  pageItems = [],
  pageItemIndex = -1,
  onNavigateItem,
  allItems = [],
  canWriteTramites,
}: TramiteDetailDrawerProps) {
  // Al cerrar, `item` llega a null: se conserva para que el contenido siga
  // pintado durante la animación de salida. El reinicio de estado de abajo
  // sigue la prop real, así que reabrir reinicia como antes.
  const item = useRetainedValue(itemProp)
  const notifications = usePortalNotificationsOptional()
  const [zipError, setZipError] = useState<string | null>(null)
  const [zipPending, startZipTransition] = useTransition()
  const [activeTab, setActiveTab] = useState<TramiteDetailTab>(initialTab)
  const [scrollPin, setScrollPin] = useState(0)
  // Escribiendo con teclado en pantalla (táctil), la cabecera se queda en lo mínimo para que
  // los mensajes tengan sitio: título en una línea y sin descripción, fechas, estado ni responsables.
  const [compactHeader, setCompactHeader] = useState(false)

  const [highlightAttachmentId, setHighlightAttachmentId] = useState<number | null>(
    null
  )
  const [previewAttachment, setPreviewAttachment] = useState<PortalAttachment | null>(
    null
  )
  const [previewOpen, setPreviewOpen] = useState(false)
  const [liveAttachmentCount, setLiveAttachmentCount] = useState(0)
  const [attachmentsRefreshToken, setAttachmentsRefreshToken] = useState(0)

  // Ajuste durante el render (no en un efecto): refleja el contador de
  // adjuntos del item actual cuando cambia.
  const [prevItemIdForCount, setPrevItemIdForCount] = useState(item?.id)
  const [prevAttachmentCount, setPrevAttachmentCount] = useState(item?.attachmentCount)
  if (item?.id !== prevItemIdForCount || item?.attachmentCount !== prevAttachmentCount) {
    setPrevItemIdForCount(item?.id)
    setPrevAttachmentCount(item?.attachmentCount)
    const attachmentCount = item?.attachmentCount
    if (attachmentCount !== undefined) {
      setLiveAttachmentCount(attachmentCount)
    }
  }

  // Ajuste durante el render (no en un efecto): reinicia el estado local del
  // drawer al cambiar de item.
  const [prevResetKey, setPrevResetKey] = useState([itemProp?.id, itemProp?.kind, initialTab])
  if (
    itemProp?.id !== prevResetKey[0] ||
    itemProp?.kind !== prevResetKey[1] ||
    initialTab !== prevResetKey[2]
  ) {
    setPrevResetKey([itemProp?.id, itemProp?.kind, initialTab])
    if (itemProp?.id !== undefined) {
      setActiveTab(initialTab)
      setScrollPin(0)
      setZipError(null)
      setHighlightAttachmentId(null)
      setPreviewAttachment(null)
      setPreviewOpen(false)
    }
  }

  const recordKind = item ? getTramiteListRecordKind(item) : 'task'
  const recordId = item?.id ?? 0
  // Navegando rápido con las flechas, lo pesado (chat, descripción, adjuntos y marcar como
  // visto) espera a que el elemento se quede quieto: las Server Actions salen en cola y cada
  // paso lanzaba la suya, así que la del elemento final esperaba a todas las anteriores. La
  // cabecera sí cambia al instante, y la primera apertura no espera.
  const { isSettling } = useSettledValue(item?.id, ITEM_SETTLE_MS, open)
  const markConversationSeen = notifications?.markConversationSeen
  const dismissNewTramiteNotification =
    notifications?.dismissNewTramiteNotification
  const ackStatusChangeSeen = notifications?.ackStatusChangeSeen
  const ackAssigneeChangeSeen = notifications?.ackAssigneeChangeSeen

  // Calculado en el render (no solo dentro del efecto) para que el valor
  // llegue a RecordChatterPanel como prop antes de que el ack de abajo lo
  // retire de `unread` — evita una carrera entre "marcar visto" y "cargar
  // el mensaje nuevo en el chat ya abierto".
  const chatterNotification = item
    ? notifications?.unread.find(
        (notification) =>
          notification.reason === 'unread_chatter' &&
          notificationMatchesTramiteRecord(notification, recordKind, item.id)
      )
    : undefined

  // Congelado por trámite (no se recalcula en cada render, a diferencia de
  // chatterNotification de arriba): es el "hasta aquí ya lo habías leído"
  // de ANTES de entrar, para el separador "mensajes nuevos" del chat. Si
  // dependiera de notifications completo se recalcularía en cada poll y
  // perdería el valor previo al ack de abajo.
  const lastSeenMessageIdBeforeOpen = useMemo(() => {
    if (!item) return 0
    return notifications?.getLastSeenMessageId(recordKind, item.id) ?? 0
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id, item?.kind])

  // Lo que el aviso con el que se abre ya sabe de la cabecera (estado nuevo, quién lo lleva).
  // Congelado al abrir, como el de arriba: el ack de abajo retira el aviso de `unread`.
  const headerExpectation = useMemo(() => {
    if (!item || !notifications) return {}
    return tramiteHeaderExpectation(notifications.unread, item)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id, item?.kind])
  const headerBehind = item
    ? tramiteHeaderBehind(item, headerExpectation)
    : { state: false, assignees: false }
  const headerWaitKey = item ? `${item.kind}:${item.id}` : ''
  const headerIsBehind = headerBehind.state || headerBehind.assignees
  // Si la lista no se pone al día en el plazo (refresco lento o caído), se enseña lo que hay.
  const [headerWaitExpiredKey, setHeaderWaitExpiredKey] = useState<string | null>(null)
  useEffect(() => {
    if (!open || !headerIsBehind) return
    const timer = setTimeout(() => setHeaderWaitExpiredKey(headerWaitKey), BEHIND_KNOWN_MAX_WAIT_MS)
    return () => clearTimeout(timer)
  }, [headerIsBehind, headerWaitKey, open])
  const headerWaitOver = headerWaitExpiredKey === headerWaitKey
  const statePending = headerBehind.state && !headerWaitOver
  const assigneesPending = headerBehind.assignees && !headerWaitOver

  useEffect(() => {
    if (!open || !item || isSettling) return

    // El chat NO se marca como visto aquí: lo marca RecordChatterPanel (`onConversationViewed`) cuando
    // el mensaje se ha cargado de verdad y la pestaña de conversación está activa. Marcarlo al abrir
    // daba por leído un mensaje que no se llegó a cargar (fallo de red) o que estaba en otra pestaña.

    if (notifications?.hasTramiteNotification(item, 'status_change')) {
      void ackStatusChangeSeen?.(item.kind, item.id)
    }

    // El drawer enseña quién lo lleva: abrirlo da por visto el cambio de responsable.
    if (notifications?.hasTramiteNotification(item, 'assignee_change')) {
      void ackAssigneeChangeSeen?.(item.kind, item.id)
    }
  }, [
    ackAssigneeChangeSeen,
    ackStatusChangeSeen,
    isSettling,
    item,
    notifications,
    open,
    recordKind,
  ])

  const handleConversationViewed = useCallback(
    (latestMessageId: number) => {
      if (!recordId) return
      void markConversationSeen?.(recordKind, recordId, latestMessageId)
    },
    [markConversationSeen, recordKind, recordId]
  )

  useEffect(() => {
    const itemId = item?.id
    if (!open || isSettling || item?.kind !== 'tramite' || itemId === undefined) return
    dismissNewTramiteNotification?.(recordKind, itemId)
  }, [dismissNewTramiteNotification, isSettling, item?.id, item?.kind, open, recordKind])

  const pageTotal = pageItems.length
  const showPageNav =
    Boolean(onNavigateItem) && pageTotal > 0 && pageItemIndex >= 0
  const canGoPrevious = showPageNav && pageItemIndex > 0
  const canGoNext = showPageNav && pageItemIndex < pageTotal - 1

  function handleGoPrevious() {
    if (!canGoPrevious || !onNavigateItem) return
    onNavigateItem(pageItems[pageItemIndex - 1]!)
  }

  function handleGoNext() {
    if (!canGoNext || !onNavigateItem) return
    onNavigateItem(pageItems[pageItemIndex + 1]!)
  }

  usePortalShortcut(TRAMITE_DRAWER_PREV_SHORTCUT, handleGoPrevious, {
    enabled: open && canGoPrevious,
    allowInEditableTarget: true,
  })
  usePortalShortcut(TRAMITE_DRAWER_NEXT_SHORTCUT, handleGoNext, {
    enabled: open && canGoNext,
    allowInEditableTarget: true,
  })
  const overlayActive = usePortalShortcutOverlay()

  if (!item) {
    return null
  }

  const tramite = item
  const stateBadge = getTramiteListItemStateBadge(tramite)
  const datesLine = buildTramiteDatesLine(tramite)
  const subtasksCopy = tramites.subtasks
  const parentTramite = getParentTramite(allItems, tramite)
  const showZipButton = liveAttachmentCount > 1
  const canReply = canWriteTramites && !(tramite.kind === 'consulta' && tramite.isClosed)
  const conversationUnread =
    notifications?.hasUnreadChatter(recordKind, tramite.id) ?? false
  const navCopy = tramites.list.detailNav

  const prevShortcutLabel = formatPortalShortcutLabel(TRAMITE_DRAWER_PREV_SHORTCUT)
  const nextShortcutLabel = formatPortalShortcutLabel(TRAMITE_DRAWER_NEXT_SHORTCUT)
  const prevTooltipCopy = buildPortalShortcutTooltipCopy(
    navCopy,
    navCopy.previousHint,
    prevShortcutLabel,
    getPortalShortcutModifierLabelFor(TRAMITE_DRAWER_PREV_SHORTCUT)
  )
  const nextTooltipCopy = buildPortalShortcutTooltipCopy(
    navCopy,
    navCopy.nextHint,
    nextShortcutLabel,
    getPortalShortcutModifierLabelFor(TRAMITE_DRAWER_NEXT_SHORTCUT)
  )
  const prevTooltip = overlayActive ? prevTooltipCopy.active : prevTooltipCopy.idle
  const nextTooltip = overlayActive ? nextTooltipCopy.active : nextTooltipCopy.idle

  function handleAttachmentsChanged(attachmentCount: number) {
    setLiveAttachmentCount(attachmentCount)
    setAttachmentsRefreshToken((value) => value + 1)
    onAttachmentCountChange?.(tramite, attachmentCount)
  }

  function handleOpenAttachment(attachment: PortalChatterAttachmentRef) {
    const portalAttachment = portalAttachmentFromChatterRef(attachment)
    if (classifyDocumentPreview(portalAttachment).canPreview) {
      setPreviewAttachment(portalAttachment)
      setPreviewOpen(true)
      return
    }

    setHighlightAttachmentId(attachment.id)
    setActiveTab('documents')
  }

  function handleComposerFocus(event: React.FocusEvent<HTMLElement>) {
    const target = event.target
    const editable =
      target instanceof HTMLElement &&
      (target.isContentEditable || target.matches('textarea, input')) &&
      target.closest('form') !== null
    if (editable && window.matchMedia('(pointer: coarse)').matches) {
      setCompactHeader(true)
    }
  }

  function handleComposerBlur(event: React.FocusEvent<HTMLElement>) {
    // Pulsar un botón del propio formulario (negrita, adjuntar) no recoge la cabecera.
    const next = event.relatedTarget
    if (next instanceof HTMLElement && next.closest('form')) return
    setCompactHeader(false)
  }

  function handleTabChange(tab: TramiteDetailTab) {
    setActiveTab(tab)
    if (tab === 'conversation') {
      setScrollPin((value) => value + 1)
    }
  }

  function handleDownloadZip() {
    const recordId = tramite.id
    const recordName = tramite.name

    setZipError(null)
    startZipTransition(async () => {
      const result = await downloadAllAttachmentsZipAction({
        kind: recordKind,
        recordId,
        recordName,
      })

      if (!result.ok) {
        const errorKey =
          result.error === 'no_attachments' ? 'emptyAttachments' : result.error
        setZipError(
          portalDocuments.errors[errorKey as keyof typeof portalDocuments.errors] ??
            portalDocuments.errors.odoo_unavailable
        )
        return
      }

      triggerBase64Download(
        result.filename,
        result.mimetype,
        result.dataBase64
      )
    })
  }

  return (
    <PortalSideDrawer open={open} onOpenChange={onOpenChange} size="wide">
        <DialogHeader data-compact={compactHeader} className="group/header shrink-0 gap-0 border-b border-border px-6 pt-3 pb-5 text-left dark:border-border/50">
          {/* Fila de arriba: la navegación entre trámites y, a la derecha, el botón de cerrar del
              marco (absoluto, a la altura de esta fila). El hueco es fijo aunque no haya
              navegación, para que nada se mueva entre un trámite y el siguiente. */}
          <div className="flex h-8 items-center pr-9">
            {showPageNav ? (
              <div
                className="flex items-center gap-1"
                role="navigation"
                aria-label={navCopy.positionLabel
                  .replace('{current}', String(pageItemIndex + 1))
                  .replace('{total}', String(pageTotal))}
              >
                <PortalActionTooltip content={prevTooltip} disabled={!canGoPrevious}>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    disabled={!canGoPrevious}
                    onClick={handleGoPrevious}
                    aria-label={navCopy.previous}
                    aria-keyshortcuts={prevShortcutLabel}
                    className={cn(
                      'relative',
                      overlayActive &&
                        canGoPrevious &&
                        'ring-2 ring-primary/40 ring-offset-1 ring-offset-background'
                    )}
                  >
                    <ChevronLeft className="size-4" aria-hidden />
                  </Button>
                </PortalActionTooltip>
                <span
                  className="min-w-[4.75rem] text-center text-sm tabular-nums text-muted-foreground"
                  aria-hidden
                >
                  {pageItemIndex + 1}/{pageTotal}
                </span>
                <PortalActionTooltip content={nextTooltip} disabled={!canGoNext}>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    disabled={!canGoNext}
                    onClick={handleGoNext}
                    aria-label={navCopy.next}
                    aria-keyshortcuts={nextShortcutLabel}
                    className={cn(
                      'relative',
                      overlayActive &&
                        canGoNext &&
                        'ring-2 ring-primary/40 ring-offset-1 ring-offset-background'
                    )}
                  >
                    <ChevronRight className="size-4" aria-hidden />
                  </Button>
                </PortalActionTooltip>
              </div>
            ) : null}
          </div>
          {/* Tres líneas como máximo; ocupa lo que necesite. La navegación va en la fila de
              arriba, así que no se mueve aunque cambie la altura del título. */}
          <DialogTitle
            className="mt-3 line-clamp-3 text-xl leading-snug text-pretty group-data-[compact=true]/header:mt-1 group-data-[compact=true]/header:line-clamp-1 group-data-[compact=true]/header:text-base"
            title={tramite.name}
          >
            {tramite.name}
          </DialogTitle>
          {parentTramite ? (
            <button
              type="button"
              onClick={() => onNavigateItem?.(parentTramite)}
              className="mt-1.5 flex max-w-full min-w-0 cursor-pointer group-data-[compact=true]/header:hidden items-center gap-1.5 rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <CornerLeftUp className="size-4 shrink-0" aria-hidden />
              <span className="shrink-0">{subtasksCopy.partOf}</span>
              <span className="min-w-0 truncate font-medium text-foreground underline-offset-4">
                {parentTramite.name}
              </span>
            </button>
          ) : null}
          {tramite.kind === 'tramite' && !isSettling ? (
            <div className="group-data-[compact=true]/header:hidden">
              <TramiteDescription key={tramite.id} taskId={tramite.id} />
            </div>
          ) : null}
          {datesLine ? (
            <p className="mt-2 text-xs text-muted-foreground group-data-[compact=true]/header:hidden">
              {datesLine}
            </p>
          ) : null}
          <DialogDescription asChild>
            <div
              className="mt-3 flex flex-col items-start gap-2 group-data-[compact=true]/header:hidden"
              aria-busy={statePending || assigneesPending || undefined}
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <TramiteTypeBadge kind={tramite.kind} />
                  {statePending ? (
                    // La lista aún trae el estado de antes del aviso: esqueleto hasta que llegue.
                    <Skeleton className="h-5 w-24 rounded-full" aria-hidden />
                  ) : (
                    <TaskStateBadge
                      label={stateBadge.label}
                      variant={stateBadge.variant}
                    />
                  )}
                </div>
                <TramitePriorityIndicator priority={tramite.priority} showLabel />
              </div>
              {assigneesPending ? (
                <Skeleton className="h-5 w-36" aria-hidden />
              ) : (
                <TramiteAssignees assignees={tramite.assignees} />
              )}
            </div>
          </DialogDescription>
        </DialogHeader>

        <div
          className="flex min-h-0 flex-1 flex-col"
          onFocus={handleComposerFocus}
          onBlur={handleComposerBlur}
        >
        <RecordDetailTabs
          tabs={[
            {
              id: 'conversation',
              label: portalChatter.tabConversation,
              icon: MessageSquare,
              badge: conversationUnread ? 1 : undefined,
            },
            {
              id: 'documents',
              label: portalDocuments.tabLabel,
              icon: Paperclip,
              badge: liveAttachmentCount,
            },
          ]}
          value={activeTab}
          onChange={handleTabChange}
        >
          {activeTab === 'conversation' && isSettling ? (
            <ChatterPanelSkeleton />
          ) : activeTab === 'conversation' ? (
            <RecordChatterPanel
              kind={recordKind}
              recordId={tramite.id}
              active={open}
              canReply={canReply}
              readOnlyReason={canWriteTramites ? 'closed' : 'permission'}
              notifyPartnerIds={tramite.assignedNotifyPartnerIds}
              scrollPin={scrollPin}
              markReadOnView={open && activeTab === 'conversation'}
              onConversationViewed={handleConversationViewed}
              onOpenAttachment={handleOpenAttachment}
              onAttachmentsChanged={handleAttachmentsChanged}
              onIncomingAttachments={(count) => handleAttachmentsChanged(liveAttachmentCount + count)}
              latestKnownMessageId={chatterNotification?.latestMessageId}
              lastSeenMessageIdBeforeOpen={lastSeenMessageIdBeforeOpen}
            />
          ) : (
            <section
              aria-label={portalDocuments.tabLabel}
              className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"
            >
              {showZipButton ? (
                <div className="flex items-center justify-end gap-3 px-6 py-4">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={zipPending}
                    onClick={handleDownloadZip}
                  >
                    {zipPending ? (
                      <Loader2
                        className="size-4 animate-spin motion-reduce:animate-none"
                        aria-hidden
                      />
                    ) : (
                      <Archive className="size-4" aria-hidden />
                    )}
                    <span className="ml-2">{tramites.list.downloadZip}</span>
                  </Button>
                </div>
              ) : null}

              {zipError ? (
                <p className="px-6 py-2 text-sm text-destructive" role="alert">
                  {zipError}
                </p>
              ) : null}

              {isSettling ? null : (
                <RecordAttachmentsPanel
                  kind={recordKind}
                  recordId={tramite.id}
                  active={open && activeTab === 'documents'}
                  knownAttachmentCount={liveAttachmentCount}
                  onCountResolved={(attachmentCount) => {
                    setLiveAttachmentCount(attachmentCount)
                    onAttachmentCountChange?.(tramite, attachmentCount)
                  }}
                  refreshToken={attachmentsRefreshToken}
                  highlightAttachmentId={highlightAttachmentId}
                />
              )}
            </section>
          )}
        </RecordDetailTabs>
        </div>

        <DocumentPreviewDialog
          attachment={previewAttachment}
          kind={recordKind}
          recordId={tramite.id}
          open={previewOpen}
          onOpenChange={(open) => {
            setPreviewOpen(open)
            if (!open) setPreviewAttachment(null)
          }}
        />
    </PortalSideDrawer>
  )
}
