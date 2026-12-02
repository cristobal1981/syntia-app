import { Suspense, isValidElement, type ReactElement, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/src/modules/portal/application/get-client-home-data', () => ({ getClientHomeData: vi.fn() }))
vi.mock('@/src/modules/colaboradores/application/get-allowed-sections-for-worker', () => ({
  getAllowedSectionsForWorker: vi.fn(),
}))
vi.mock('@/src/modules/tramites/application/get-tramites-for-client', () => ({ getTramitesForClient: vi.fn() }))
vi.mock('@/src/modules/tramites/application/get-tramites-list-seen-state', () => ({
  getTramitesListSeenStateForUser: vi.fn(),
}))
vi.mock('@/src/modules/directory/application/resolve-actor-id', () => ({ resolveDirectoryActorId: vi.fn() }))
vi.mock('@/src/modules/obligaciones/application/get-obligaciones-for-client', () => ({
  getObligacionesForClient: vi.fn(),
}))
vi.mock('@/src/modules/colaboradores/application/get-worker-write-sections', () => ({
  getWorkerWriteSections: vi.fn(),
}))

import type { PortalUser } from '@/src/modules/auth/domain/types'
import { ClientHome } from '@/src/modules/portal/ui/client-home'
import {
  ClientHomeGreeting,
  ClientHomeQuickLinksSection,
  QUICK_LINKS,
} from '@/src/modules/portal/ui/client-home-static'
import { ClientHomeDashboard } from '@/src/modules/portal/ui/client-home-dashboard'
import { getClientHomeData } from '@/src/modules/portal/application/get-client-home-data'
import { getAllowedSectionsForWorker } from '@/src/modules/colaboradores/application/get-allowed-sections-for-worker'
import { TramitesPage } from '@/src/modules/tramites/ui/tramites-page'
import { ObligacionesPage } from '@/src/modules/obligaciones/ui/obligaciones-page'
import { ObligacionesPageHeader } from '@/src/modules/obligaciones/ui/obligaciones-page-header'
import { TramitesPageHeader } from '@/src/modules/tramites/ui/tramites-page-header'
import {
  ClientHomeContentSkeleton,
  ClientHomeLoading,
  ObligacionesBodySkeleton,
  ObligacionesSkeleton,
  TramitesBodySkeleton,
  TramitesSkeleton,
} from '@/src/modules/portal/ui/skeletons'

const user: PortalUser = { id: 'u1', email: 'a@b.c', name: 'Guillermo', role: 'client' }

function childrenOf(element: ReactElement): ReactElement[] {
  const { children } = element.props as { children?: ReactNode }
  return (Array.isArray(children) ? children : [children]).filter(isValidElement) as ReactElement[]
}

function suspenseFallbacks(element: ReactElement): ReactElement[] {
  return childrenOf(element)
    .filter((child) => child.type === Suspense)
    .map((child) => (child.props as { fallback: ReactElement }).fallback)
}

describe('el inicio pinta primero y deja los datos en streaming', () => {
  const worker: PortalUser = { ...user, role: 'worker' }

  it('ClientHome no espera nada (devuelve el árbol al instante, no una promesa)', () => {
    expect(ClientHome({ user })).not.toBeInstanceOf(Promise)
  })

  it('el saludo va sin Suspense; el resumen y los accesos rápidos van juntos en el mismo Suspense, en ese orden', () => {
    const tree = ClientHome({ user }) as ReactElement
    expect(childrenOf(tree).map((child) => child.type)).toEqual([ClientHomeGreeting, Suspense])
    expect(suspenseFallbacks(tree).map((fallback) => fallback.type)).toEqual([
      ClientHomeContentSkeleton,
    ])
  })

  it('un colaborador también va en un único Suspense (mismo esqueleto combinado)', () => {
    const tree = ClientHome({ user: worker }) as ReactElement
    expect(childrenOf(tree).map((child) => child.type)).toEqual([ClientHomeGreeting, Suspense])
    expect(suspenseFallbacks(tree).map((fallback) => fallback.type)).toEqual([
      ClientHomeContentSkeleton,
    ])
  })

  it('el saludo lleva el nombre y la empresa del usuario', () => {
    const tree = ClientHome({ user: { ...user, companyName: 'Acme' } }) as ReactElement
    const greeting = childrenOf(tree).find((child) => child.type === ClientHomeGreeting)!
    expect(greeting.props).toEqual({ name: 'Guillermo', companyName: 'Acme' })
  })

  it('un cliente: dentro del Suspense, los accesos rápidos salen después del resumen, con todos los enlaces', async () => {
    vi.mocked(getClientHomeData).mockResolvedValue({
      snapshot: null,
      snapshotError: null,
      notifications: null,
    })
    const tree = ClientHome({ user }) as ReactElement
    const suspense = childrenOf(tree).find((child) => child.type === Suspense)!
    const section = (suspense.props as { children: ReactElement }).children
    const resolved = (await (section.type as (props: unknown) => Promise<ReactElement>)(
      section.props
    )) as ReactElement
    const parts = childrenOf(resolved)

    expect(parts.map((part) => part.type)).toEqual([
      ClientHomeDashboard,
      expect.anything(),
      ClientHomeQuickLinksSection,
    ])
    expect((parts.at(-1)!.props as { links: typeof QUICK_LINKS }).links).toEqual(QUICK_LINKS)
    expect(getAllowedSectionsForWorker).not.toHaveBeenCalled()
  })

  it('un colaborador: los accesos rápidos salen filtrados a sus permisos, sin pedirlos dos veces', async () => {
    vi.mocked(getClientHomeData).mockResolvedValue({
      snapshot: null,
      snapshotError: null,
      notifications: null,
    })
    vi.mocked(getAllowedSectionsForWorker).mockResolvedValue(new Set(['/tramites']))
    const tree = ClientHome({ user: worker }) as ReactElement
    const suspense = childrenOf(tree).find((child) => child.type === Suspense)!
    const section = (suspense.props as { children: ReactElement }).children
    const resolved = (await (section.type as (props: unknown) => Promise<ReactElement>)(
      section.props
    )) as ReactElement
    const links = childrenOf(resolved).find((part) => part.type === ClientHomeQuickLinksSection)!

    expect((links.props as { links: typeof QUICK_LINKS }).links).toEqual(
      QUICK_LINKS.filter((link) => link.href === '/tramites')
    )
    expect(getAllowedSectionsForWorker).toHaveBeenCalledTimes(1)
  })

  it('la pantalla de carga pinta el saludo real y el mismo bloque en esqueleto que el Suspense de la página, para cliente y colaborador', () => {
    for (const current of [user, worker]) {
      const loading = ClientHomeLoading({ user: current }) as ReactElement
      const wrapper = childrenOf(loading).find((child) => child.type === 'div')!
      expect(childrenOf(wrapper).map((child) => child.type)).toEqual([
        ClientHomeGreeting,
        ClientHomeContentSkeleton,
      ])
    }
  })
})

describe('trámites pinta la cabecera y deja la lista en streaming', () => {
  it('TramitesPage no espera nada y lleva la cabecera fuera del Suspense', () => {
    const result = TramitesPage({ user })
    expect(result).not.toBeInstanceOf(Promise)
    const tree = result as ReactElement
    expect(childrenOf(tree).some((child) => child.type === TramitesPageHeader)).toBe(true)
  })

  it('la lista va dentro de un Suspense con el esqueleto del cuerpo', () => {
    const tree = TramitesPage({ user }) as ReactElement
    expect(suspenseFallbacks(tree).map((fallback) => fallback.type)).toEqual([TramitesBodySkeleton])
  })
})

describe('obligaciones pinta la cabecera y deja el contenido en streaming', () => {
  it('ObligacionesPage no espera nada y lleva la cabecera fuera del Suspense', () => {
    const result = ObligacionesPage({ user })
    expect(result).not.toBeInstanceOf(Promise)
    expect(childrenOf(result as ReactElement).some((child) => child.type === ObligacionesPageHeader)).toBe(true)
  })

  it('el contenido va dentro de un Suspense con el esqueleto del cuerpo', () => {
    const tree = ObligacionesPage({ user }) as ReactElement
    expect(suspenseFallbacks(tree).map((fallback) => fallback.type)).toEqual([ObligacionesBodySkeleton])
  })
})

describe('el esqueleto de pantalla completa coincide con la página real', () => {
  function skeletonChildTypes(skeleton: ReactElement): unknown[] {
    // Fragment[marcador, div[cabecera real, cuerpo en esqueleto]]
    const wrapper = childrenOf(skeleton).find((child) => child.type === 'div')!
    return childrenOf(wrapper).map((child) => child.type)
  }

  it('trámites: la misma cabecera real y el mismo cuerpo que el Suspense de la página', () => {
    expect(skeletonChildTypes(TramitesSkeleton() as ReactElement)).toEqual([
      TramitesPageHeader,
      TramitesBodySkeleton,
    ])
  })

  it('obligaciones: la misma cabecera real y el mismo cuerpo que el Suspense de la página', () => {
    expect(skeletonChildTypes(ObligacionesSkeleton() as ReactElement)).toEqual([
      ObligacionesPageHeader,
      ObligacionesBodySkeleton,
    ])
  })
})

describe('perfil: la cabecera real no depende de los datos', () => {
  it('el esqueleto de pantalla completa usa la cabecera real y el cuerpo en esqueleto, como el Suspense de la página', async () => {
    const { PerfilSkeleton, PerfilBodySkeleton } = await import('@/src/modules/portal/ui/skeletons')
    const { ProfilePageHeader } = await import('@/src/modules/profile/ui/profile-page-header')
    const tree = PerfilSkeleton() as ReactElement
    const wrapper = childrenOf(tree).find((child) => child.type === 'div')!
    expect(childrenOf(wrapper).map((child) => child.type)).toEqual([ProfilePageHeader, PerfilBodySkeleton])
  })
})
