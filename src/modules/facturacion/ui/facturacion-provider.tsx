'use client'

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'

import { localIsoDate } from '@/src/modules/facturacion/domain/dates'
import type { InvoiceEvent } from '@/src/modules/facturacion/domain/invoice-events'
import type { InvoiceRecord } from '@/src/modules/facturacion/domain/invoice-record'
import type { Issuer } from '@/src/modules/facturacion/domain/issuer'
import { isSameIssuer } from '@/src/modules/facturacion/domain/issuer-from-profile'
import { saveIssuer } from '@/src/modules/facturacion/domain/invoicing-state'
import type { Product } from '@/src/modules/facturacion/domain/products'
import type { Party } from '@/src/modules/facturacion/domain/party-directory'
import { isNestedPath, sectionForPath, type SectionDefinition } from '@/src/modules/facturacion/domain/sections'
import type { Invoice } from '@/src/modules/facturacion/domain/types'
import {
  getInvoicingServerSnapshot,
  getInvoicingSnapshot,
  runInvoicingOperation,
  subscribeToInvoicing,
} from '@/src/modules/facturacion/infrastructure/local-invoice-store'

type FacturacionContextValue = {
  /** Todas las facturas, borradores incluidos. */
  allInvoices: Invoice[]
  parties: Party[]
  products: Product[]
  issuer: Issuer
  events: InvoiceEvent[]
  /** Registro de facturación: uno por factura emitida, encadenados por emisor. */
  records: InvoiceRecord[]
  today: string
  section: SectionDefinition
  /** Pantalla de detalle o edición (editor de factura): sin pestañas ni acciones del inicio. */
  nested: boolean
}

const FacturacionContext = createContext<FacturacionContextValue | null>(null)

export function useFacturacion(): FacturacionContextValue {
  const value = useContext(FacturacionContext)
  if (!value) throw new Error('useFacturacion debe usarse dentro de FacturacionProvider')
  return value
}

/**
 * Estado compartido de todas las secciones de facturación. Vive en el layout, así
 * que no se vuelve a leer el almacén al cambiar de pantalla.
 */
export function FacturacionProvider({ children, odooIssuer = null }: { children: ReactNode; odooIssuer?: Issuer | null }) {
  const pathname = usePathname()
  const section = sectionForPath(pathname)
  const nested = isNestedPath(pathname)

  const state = useSyncExternalStore(subscribeToInvoicing, getInvoicingSnapshot, getInvoicingServerSnapshot)
  const [today] = useState(() => localIsoDate())

  // El emisor de Odoo manda: se guarda en el estado para que emitir congele esos datos en la factura.
  useEffect(() => {
    if (!odooIssuer || isSameIssuer(state.issuer, odooIssuer)) return
    runInvoicingOperation((current, context) => ({ state: saveIssuer(current, odooIssuer, context) }))
  }, [odooIssuer, state.issuer])


  const value: FacturacionContextValue = {
    allInvoices: state.invoices,
    parties: state.parties,
    products: state.products,
    issuer: odooIssuer ?? state.issuer,
    events: state.events,
    records: state.records,
    today,
    section,
    nested,
  }

  return <FacturacionContext.Provider value={value}>{children}</FacturacionContext.Provider>
}
