'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import { AuthSessionOverlay } from '@/src/modules/auth/ui/auth-session-overlay'
import { usePortalNotificationsOptional } from '@/src/modules/portal/ui/portal-notifications-context'

const PORTAL_ENTRY_SESSION_KEY = 'syntia-portal-entry'

export function markPortalEntryPending() {
  try {
    sessionStorage.setItem(PORTAL_ENTRY_SESSION_KEY, '1')
  } catch {
    // sessionStorage unavailable
  }
}

type PortalEntryLoadingContextValue = {
  entryLoading: boolean
  completePortalEntry: () => void
}

const PortalEntryLoadingContext =
  createContext<PortalEntryLoadingContextValue | null>(null)

/**
 * Si hay que mostrar ya el overlay de entrada desde el primer render, incluso en el servidor: el
 * dashboard lee `cookies()`, así que el límite de Suspense que envuelve este proveedor se
 * renderiza en el servidor con los parámetros reales de la URL (ver la guía de `useSearchParams`
 * con Cache Components). Antes esto solo se sabía en un efecto tras hidratar, y entre medias se
 * veía un instante el esqueleto normal de la página por debajo del overlay.
 */
export function shouldShowEntryOverlayInitially(
  pathname: string,
  searchParams: Pick<URLSearchParams, 'get'>
): boolean {
  return pathname === '/dashboard' && searchParams.get('entering') === '1'
}

export function PortalEntryLoadingProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const router = useRouter()
  const [entryLoading, setEntryLoading] = useState(() =>
    shouldShowEntryOverlayInitially(pathname, searchParams)
  )
  const [entryReady, setEntryReady] = useState(false)
  const [entryInitialized, setEntryInitialized] = useState(false)

  useEffect(() => {
    if (entryInitialized || pathname !== '/dashboard') return

    let pending = searchParams.get('entering') === '1'

    try {
      pending =
        pending || sessionStorage.getItem(PORTAL_ENTRY_SESSION_KEY) === '1'
    } catch {
      // ignore
    }

    if (!pending) return

    // Depende de sessionStorage/searchParams (solo legibles en cliente, tras
    // montar) — no es estado derivable durante el render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEntryLoading(true)
    setEntryInitialized(true)

    if (searchParams.get('entering') === '1') {
      router.replace('/dashboard', { scroll: false })
    }
  }, [entryInitialized, pathname, router, searchParams])

  // El layout del portal sobrevive (oculto) entre sesiones; al desmontar sus efectos
  // se reinicia el estado para que un nuevo login vuelva a mostrar el loader de entrada.
  useEffect(
    () => () => {
      setEntryLoading(false)
      setEntryReady(false)
      setEntryInitialized(false)
    },
    []
  )

  const dismissEntryOverlay = useCallback(() => {
    try {
      sessionStorage.removeItem(PORTAL_ENTRY_SESSION_KEY)
    } catch {
      // ignore
    }
    setEntryLoading(false)
    setEntryReady(false)
  }, [])

  const completePortalEntry = useCallback(() => {
    if (!entryLoading || entryReady) return
    setEntryReady(true)
  }, [entryLoading, entryReady])

  const value = useMemo(
    () => ({ entryLoading, completePortalEntry }),
    [entryLoading, completePortalEntry]
  )

  return (
    <PortalEntryLoadingContext.Provider value={value}>
      {children}
      {entryLoading ? (
        <AuthSessionOverlay
          variant="entry"
          ready={entryReady}
          onDismiss={dismissEntryOverlay}
        />
      ) : null}
    </PortalEntryLoadingContext.Provider>
  )
}

export function usePortalEntryLoading() {
  return useContext(PortalEntryLoadingContext)?.entryLoading ?? false
}

function useCompletePortalEntry() {
  const context = useContext(PortalEntryLoadingContext)
  if (!context) {
    throw new Error(
      'useCompletePortalEntry must be used within PortalEntryLoadingProvider'
    )
  }
  return context.completePortalEntry
}

export function PortalDashboardReadyMarker() {
  const pathname = usePathname()
  const completePortalEntry = useCompletePortalEntry()
  const notifications = usePortalNotificationsOptional()

  useEffect(() => {
    if (pathname !== '/dashboard') return
    if (notifications?.notificationsLoading) return
    completePortalEntry()
  }, [pathname, notifications?.notificationsLoading, completePortalEntry])

  return null
}
