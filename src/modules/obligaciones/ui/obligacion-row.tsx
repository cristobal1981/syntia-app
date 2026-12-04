'use client'

import { ChevronRight, FileText } from 'lucide-react'

import { obligaciones } from '@/content/obligaciones'
import { cn } from '@/lib/utils'
import type { ObligacionListRowWithDeadline } from '@/src/modules/obligaciones/domain/categorize-obligaciones'
import { formatObligacionModelLabel } from '@/src/modules/obligaciones/domain/format-obligacion-model-label'
import { getObligacionStateBadge } from '@/src/modules/obligaciones/domain/map-obligacion-state'
import { getDaysUntilObligacionDeadline } from '@/src/modules/obligaciones/domain/resolve-obligacion-deadline'
import type { ObligacionTask } from '@/src/modules/obligaciones/domain/types'
import { formatDeadlineDistance } from '@/src/modules/obligaciones/ui/obligacion-drawer-summary'
import { TaskStateBadge } from '@/src/modules/tramites/ui/task-state-badge'

const copy = obligaciones.list

const DATE_TONE = {
  overdue: 'badge-status-canceled',
  dueSoon: 'badge-status-changes-requested',
  onTrack: 'bg-primary/10 text-primary',
  none: 'bg-muted text-muted-foreground',
} as const

type ObligacionRowProps = {
  row: ObligacionListRowWithDeadline
  /** Por presentar: fecha límite con color y distancia; presentada: fecha apagada. */
  variant: 'open' | 'closed'
  /** Muestra el ejercicio junto al periodo (en «Presentados» ya lo dice el año elegido). */
  showYear: boolean
  onOpenTask: (task: ObligacionTask) => void
}

/** Una obligación en una línea: fecha límite, modelo y periodo, y lo que pide atención. */
export function ObligacionRow({ row, variant, showYear, onOpenTask }: ObligacionRowProps) {
  const modelLabel = formatObligacionModelLabel(row.name)
  const badge = getObligacionStateBadge(row.state)
  // En curso es lo normal de lo que está por presentar, y Presentado lo de lo presentado: no se repite.
  const showBadge = badge.variant === 'changesRequested' || badge.variant === 'canceled' || badge.variant === 'unknown'
  const period = showYear && row.year > 0 ? `${row.periodLabel} · ${row.yearLabel}` : row.periodLabel
  const tone = variant === 'open' ? row.deadlineStatus : 'none'
  const distance = variant === 'open' && row.deadline ? formatDeadlineDistance(getDaysUntilObligacionDeadline(row.deadline)) : null
  const documents =
    row.attachmentCount === 1 ? copy.documentsOne : copy.documentsMany.replace('{count}', String(row.attachmentCount))

  return (
    <li>
      <button
        type="button"
        onClick={() => onOpenTask(row)}
        aria-label={[`${copy.viewDocuments}: ${modelLabel}`, period, distance, showBadge ? badge.label : null].filter(Boolean).join(' · ')}
        className="flex w-full cursor-pointer items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset dark:hover:bg-muted/25"
      >
        <DateBlock deadline={row.deadline} toneClassName={DATE_TONE[tone]} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-foreground">{modelLabel}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            <span>{period}</span>
            {distance ? (
              <span
                className={cn(
                  'sm:hidden',
                  tone === 'overdue' && 'font-medium text-destructive',
                  tone === 'dueSoon' && 'font-medium text-foreground'
                )}
              >
                · {distance}
              </span>
            ) : null}
          </p>
          {showBadge ? (
            <div className="mt-1.5 sm:hidden">
              <TaskStateBadge label={badge.label} variant={badge.variant} />
            </div>
          ) : null}
        </div>
        <div className="hidden shrink-0 items-center gap-4 text-sm sm:flex">
          {showBadge ? <TaskStateBadge label={badge.label} variant={badge.variant} /> : null}
          {row.attachmentCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-muted-foreground" title={documents}>
              <FileText className="size-3.5" aria-hidden />
              <span className="tabular-nums">{row.attachmentCount}</span>
              <span className="sr-only">{documents}</span>
            </span>
          ) : null}
          {distance ? (
            <span
              className={cn(
                'w-28 text-right tabular-nums',
                tone === 'overdue' ? 'font-medium text-destructive' : tone === 'dueSoon' ? 'font-medium text-foreground' : 'text-muted-foreground'
              )}
            >
              {distance}
            </span>
          ) : null}
        </div>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
    </li>
  )
}

function DateBlock({ deadline, toneClassName }: { deadline: Date | null; toneClassName: string }) {
  if (!deadline) {
    return (
      <span
        className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-muted text-center text-[10px] leading-tight text-muted-foreground"
      >
        {copy.noDeadline}
      </span>
    )
  }
  return (
    <span
      className={cn('flex size-12 shrink-0 flex-col items-center justify-center rounded-lg leading-none', toneClassName)}
    >
      <span className="text-lg font-semibold tabular-nums">{deadline.getDate()}</span>
      <span className="mt-0.5 text-[10px] font-medium uppercase tracking-wide">
        {deadline.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '')}
      </span>
    </span>
  )
}
