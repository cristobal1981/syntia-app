import { Suspense } from 'react'

import type { PortalUser } from '@/src/modules/auth/domain/types'
import { getAllowedSectionsForWorker } from '@/src/modules/colaboradores/application/get-allowed-sections-for-worker'
import { getClientHomeData } from '@/src/modules/portal/application/get-client-home-data'
import { ClientHomeDashboard } from '@/src/modules/portal/ui/client-home-dashboard'
import {
  ClientHomeGreeting,
  ClientHomeQuickLinksSection,
  QUICK_LINKS,
} from '@/src/modules/portal/ui/client-home-static'
import { PushPromptBanner } from '@/src/modules/push/ui/push-prompt-banner'
import { PortalDashboardReady } from '@/src/modules/portal/ui/portal-dashboard-ready'
import { ClientHomeContentSkeleton } from '@/src/modules/portal/ui/skeletons'

type ClientHomeProps = {
  user: PortalUser
  /** Bajo la «vista como cliente» no se ofrece activar notificaciones: son del cliente, no de quien mira. */
  showPushPrompt?: boolean
}

/**
 * Pinta ya el saludo (no depende de nada) y deja en streaming, en un solo bloque, el resumen de
 * novedades y los accesos rápidos: aunque estos últimos no dependan de ningún dato, entrar junto
 * al resumen mantiene el orden visual de arriba abajo en vez de aparecer sueltos antes que él.
 */
export function ClientHome({ user, showPushPrompt = false }: ClientHomeProps) {
  return (
    <div className="flex flex-col gap-8">
      <ClientHomeGreeting name={user.name} companyName={user.companyName} />

      {showPushPrompt ? <PushPromptBanner userId={user.id} /> : null}

      <Suspense fallback={<ClientHomeContentSkeleton />}>
        <ClientHomeDashboardSection user={user} />
      </Suspense>
    </div>
  )
}

async function ClientHomeDashboardSection({ user }: ClientHomeProps) {
  const [homeData, allowedSections] = await Promise.all([
    getClientHomeData(user),
    user.role === 'worker' ? getAllowedSectionsForWorker(user) : null,
  ])

  return (
    <>
      <ClientHomeDashboard
        role={user.role}
        allowedSections={allowedSections ?? undefined}
        snapshot={homeData.snapshot}
        snapshotError={homeData.snapshotError}
        initialNotifications={homeData.notifications}
      />
      <PortalDashboardReady />
      <ClientHomeQuickLinksSection
        links={
          allowedSections
            ? QUICK_LINKS.filter((link) => allowedSections.has(link.href))
            : QUICK_LINKS
        }
      />
    </>
  )
}
