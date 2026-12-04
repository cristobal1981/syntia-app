'use client'

import { replaceUrlShallow } from '@/src/modules/portal/ui/shallow-url'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { CalendarCheck, ChevronDown, CircleCheck } from 'lucide-react'

import { PortalEmptyState } from '@/components/ui/portal-empty-state'
import { AppLink, appLinkPortalClassName } from '@/components/ui/app-link'
import { obligaciones } from '@/content/obligaciones'
import { cn } from '@/lib/utils'
import { attachObligacionDeadlineInfo } from '@/src/modules/obligaciones/domain/categorize-obligaciones'
import { buildObligacionesOverview } from '@/src/modules/obligaciones/domain/obligaciones-overview'
import { parseObligacionOpenParam } from '@/src/modules/portal/domain/portal-notifications-types'
import { flattenObligacionesYear } from '@/src/modules/obligaciones/domain/sort-obligaciones-list'
import type { ObligacionTask, ObligacionesSnapshot } from '@/src/modules/obligaciones/domain/types'
import { ObligacionDetailDrawer } from '@/src/modules/obligaciones/ui/obligacion-detail-drawer'
import { ObligacionRow } from '@/src/modules/obligaciones/ui/obligacion-row'

type ObligacionesPageViewProps = {
  data: ObligacionesSnapshot
}

export function ObligacionesPageView({ data }: ObligacionesPageViewProps) {
  const searchParams = useSearchParams()
  const [selectedTask, setSelectedTask] = useState<ObligacionTask | null>(null)

  const allRows = useMemo(() => data.years.flatMap((year) => flattenObligacionesYear(year)), [data.years])
  const rowsWithDeadline = useMemo(() => attachObligacionDeadlineInfo(allRows), [allRows])
  const overview = useMemo(() => buildObligacionesOverview(rowsWithDeadline), [rowsWithDeadline])

  const [chosenYear, setChosenYear] = useState<number | null>(null)
  // El histórico se consulta poco: empieza recogido.
  const [closedOpen, setClosedOpen] = useState(false)
  const closedTotal = overview.closedYears.reduce((total, group) => total + group.rows.length, 0)
  const closedYear =
    overview.closedYears.find((group) => group.year === chosenYear) ?? overview.closedYears[0] ?? null

  const handledOpenParamRef = useRef<string | null>(null)

  useEffect(() => {
    const openParam = searchParams.get('open')
    if (!openParam) {
      handledOpenParamRef.current = null
      return
    }

    if (handledOpenParamRef.current === openParam) return

    const parsed = parseObligacionOpenParam(openParam)
    if (!parsed) return

    const task = allRows.find((entry) => entry.id === parsed.recordId)
    if (!task) return

    handledOpenParamRef.current = openParam
    // Abre el drawer desde el query param `open` de la URL y la limpia con
    // router.replace (efecto externo real, no puede hacerse en el render).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedTask(task)
    replaceUrlShallow('/obligaciones')
  }, [allRows, searchParams])

  const selectedRow = useMemo(
    () => (selectedTask ? rowsWithDeadline.find((entry) => entry.id === selectedTask.id) ?? null : null),
    [rowsWithDeadline, selectedTask]
  )

  const handleDrawerOpenChange = useCallback((nextOpen: boolean) => {
    if (!nextOpen) setSelectedTask(null)
  }, [])

  const drawer = (
    <ObligacionDetailDrawer task={selectedRow} open={selectedRow !== null} onOpenChange={handleDrawerOpenChange} />
  )

  if (allRows.length === 0) {
    return (
      <>
        <PortalEmptyState icon={CalendarCheck} title={obligaciones.emptyTitle} description={obligaciones.emptyDescription} />
        {drawer}
      </>
    )
  }

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-3" aria-labelledby="obligaciones-por-presentar">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <div>
            <h2 id="obligaciones-por-presentar" className="font-sans text-lg font-semibold text-foreground">
              {obligaciones.open.title}
              {overview.open.length > 0 ? (
                <span className="ml-2 text-sm font-normal text-muted-foreground tabular-nums">{overview.open.length}</span>
              ) : null}
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{obligaciones.open.description}</p>
          </div>
          <AppLink href="/guias/modelos-aeat" className={cn('text-sm', appLinkPortalClassName)}>
            {obligaciones.guideLink}
          </AppLink>
        </div>
        {overview.open.length > 0 ? (
          <ul className="portal-home-card divide-y divide-border overflow-hidden rounded-xl">
            {overview.open.map((row) => (
              <ObligacionRow key={row.id} row={row} variant="open" showYear onOpenTask={setSelectedTask} />
            ))}
          </ul>
        ) : (
          <p className="portal-home-card flex items-center gap-3 rounded-xl px-4 py-4 text-sm text-foreground">
            <CircleCheck className="size-5 shrink-0 text-primary" aria-hidden />
            {obligaciones.open.allClear}
          </p>
        )}
      </section>

      {closedYear ? (
        <section className="flex flex-col gap-3" aria-labelledby="obligaciones-presentados">
          <button
            type="button"
            onClick={() => setClosedOpen((value) => !value)}
            aria-expanded={closedOpen}
            aria-controls="obligaciones-presentados-lista"
            className="-mx-2 flex cursor-pointer items-center justify-between gap-4 rounded-lg px-2 py-1 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-muted/25"
          >
            <div>
              <h2 id="obligaciones-presentados" className="font-sans text-lg font-semibold text-foreground">
                {obligaciones.closed.title}
              </h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {closedTotal === 1
                  ? obligaciones.closed.totalOne
                  : obligaciones.closed.totalMany.replace('{count}', String(closedTotal))}
              </p>
            </div>
            <ChevronDown
              className={cn(
                'size-5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
                closedOpen && 'rotate-180'
              )}
              aria-hidden
            />
          </button>
          {closedOpen ? (
            <div id="obligaciones-presentados-lista" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <p className="text-sm text-muted-foreground">
                  {closedYear.year > 0 ? `${closedYear.yearLabel} · ` : ''}
                  {closedYear.rows.length === 1
                    ? obligaciones.closed.countOne
                    : obligaciones.closed.countMany.replace('{count}', String(closedYear.rows.length))}
                </p>
                {overview.closedYears.length > 1 ? (
                  <div role="group" aria-label={obligaciones.closed.yearsLabel} className="flex flex-wrap gap-1.5">
                    {overview.closedYears.map((group) => {
                      const active = group.year === closedYear.year
                      return (
                        <button
                          key={group.year}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setChosenYear(group.year)}
                          className={cn(
                            'min-h-9 cursor-pointer rounded-full border px-3.5 text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            active
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                          )}
                        >
                          {group.year > 0 ? group.yearLabel : obligaciones.yearFallbackLabel}
                        </button>
                      )
                    })}
                  </div>
                ) : null}
              </div>
              <ul className="portal-home-card divide-y divide-border overflow-hidden rounded-xl">
                {closedYear.rows.map((row) => (
                  <ObligacionRow key={row.id} row={row} variant="closed" showYear={false} onOpenTask={setSelectedTask} />
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {drawer}
    </div>
  )
}

type ObligacionesStateViewProps = {
  title: string
  description: string
  variant?: 'default' | 'destructive'
}

export function ObligacionesStateView({ title, description, variant = 'default' }: ObligacionesStateViewProps) {
  return (
    <div
      className={cn(
        'portal-home-card rounded-xl px-6 py-10 text-center',
        variant === 'destructive' && 'border-destructive/30'
      )}
    >
      <h2 className="font-sans text-lg font-semibold text-foreground">{title}</h2>
      <p className="mt-2 text-sm text-muted-foreground">{description}</p>
    </div>
  )
}
