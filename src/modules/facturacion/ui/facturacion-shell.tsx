'use client'

import type { ReactNode } from 'react'
import { FlaskConical } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { facturacion } from '@/content/facturacion'
import type { Issuer } from '@/src/modules/facturacion/domain/issuer'
import { resetInvoicing } from '@/src/modules/facturacion/infrastructure/local-invoice-store'
import { FacturacionTabs, LedgerActions } from '@/src/modules/facturacion/ui/facturacion-header'
import { FacturacionProvider, useFacturacion } from '@/src/modules/facturacion/ui/facturacion-provider'
import { useHydrated } from '@/src/modules/facturacion/ui/use-hydrated'
import { PortalPageSkeletonBody } from '@/src/modules/portal/ui/skeletons'

const copy = facturacion

function Header({ hydrated }: { hydrated: boolean }) {
  const { section, nested } = useFacturacion()

  return (
    <header className="flex flex-col gap-4">
      <div
        role="note"
        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-service-fiscal/30 bg-service-fiscal/10 py-1.5 pr-1.5 pl-3 text-sm text-muted-foreground"
      >
        <p className="flex min-w-0 items-center gap-2">
          <FlaskConical className="size-4 shrink-0 text-foreground" aria-hidden />
          <span>
            <span className="font-medium text-foreground">{copy.mockNotice.title}.</span> {copy.mockNotice.description}
          </span>
        </p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            resetInvoicing()
            toast.success(copy.mockNotice.resetDone)
          }}
        >
          {copy.mockNotice.reset}
        </Button>
      </div>
      {nested ? null : (
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-3">
            <h1 className="font-sans text-2xl font-semibold text-foreground md:text-3xl">{copy.title}</h1>
            <FacturacionTabs />
          </div>
          {section.id === 'inicio' && hydrated ? <LedgerActions /> : null}
        </div>
      )}
    </header>
  )
}

/** Marco común de todas las secciones: aviso del mock, título con las pestañas y, en el inicio, sus acciones. */
export function FacturacionShell({ children, odooIssuer = null }: { children: ReactNode; odooIssuer?: Issuer | null }) {
  const hydrated = useHydrated()

  return (
    <FacturacionProvider odooIssuer={odooIssuer}>
      <div className="flex flex-col gap-6">
        <Header hydrated={hydrated} />
        {hydrated ? (
          <>
            {children}
          </>
        ) : (
          <PortalPageSkeletonBody />
        )}
      </div>
    </FacturacionProvider>
  )
}
