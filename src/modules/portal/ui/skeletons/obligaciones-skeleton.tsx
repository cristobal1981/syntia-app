import { Skeleton } from '@/components/ui/skeleton'
import { ObligacionesPageHeader } from '@/src/modules/obligaciones/ui/obligaciones-page-header'
import { PortalRouteLoadingMarker } from '@/src/modules/portal/ui/portal-route-loading-context'

function RowSkeleton() {
  return (
    <li className="flex items-center gap-4 px-4 py-3">
      <Skeleton className="size-12 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1">
        <Skeleton className="h-5 w-40 max-w-full" />
        <Skeleton className="mt-1.5 h-4 w-28" />
      </div>
      <Skeleton className="hidden h-4 w-24 sm:block" />
      <Skeleton className="size-4 shrink-0" />
    </li>
  )
}

/** «Por presentar» y «Presentados» con sus filas: la estructura real de Obligaciones. */
export function ObligacionesBodySkeleton() {
  return (
    <div className="flex flex-col gap-10" aria-busy="true" aria-label="Cargando obligaciones">
      <section className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <Skeleton className="hidden h-4 w-40 sm:block" />
        </div>
        <ul className="portal-home-card divide-y divide-border overflow-hidden rounded-xl">
          {Array.from({ length: 3 }).map((_, index) => (
            <RowSkeleton key={index} />
          ))}
        </ul>
      </section>

      <section className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-4 w-44" />
        </div>
        <Skeleton className="size-5" />
      </section>
    </div>
  )
}

/** Pantalla completa mientras se resuelve la sesión: la cabecera real y el cuerpo en esqueleto. */
export function ObligacionesSkeleton() {
  return (
    <>
      <PortalRouteLoadingMarker />
      <div className="flex flex-col gap-8">
        <ObligacionesPageHeader />
        <ObligacionesBodySkeleton />
      </div>
    </>
  )
}
