'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'

/**
 * Un panel lateral abierto según un parámetro de la URL (`?factura=id`, `?cliente=id`…): se
 * puede enlazar, Atrás lo cierra y al cerrarlo el resto de la URL (filtros) sigue igual.
 */
export function usePanelParam(param: string) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  function hrefWith(changes: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString())
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) params.delete(key)
      else params.set(key, value)
    }
    const query = params.toString()
    return query ? `${pathname}?${query}` : pathname
  }

  return {
    openId: searchParams.get(param),
    searchParams,
    hrefWith,
    panelHref: (id: string) => hrefWith({ [param]: id }),
    open: (id: string) => router.push(hrefWith({ [param]: id }), { scroll: false }),
    /** Cambia lo abierto sin añadir una entrada al historial (p. ej., de «nuevo» al cliente ya creado). */
    swap: (id: string) => router.replace(hrefWith({ [param]: id }), { scroll: false }),
    close: () => router.replace(hrefWith({ [param]: null }), { scroll: false }),
    replaceWith: (changes: Record<string, string | null>) => router.replace(hrefWith(changes), { scroll: false }),
  }
}
