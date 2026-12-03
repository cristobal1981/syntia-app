import {
  emitDraft,
  rectifyInvoice,
  removeInvoice,
  removeParty,
  removeProduct,
  saveInvoice,
  saveIssuer,
  saveParty,
  saveProduct,
  setPaymentDate,
  setReview,
  type InvoicingState,
  type OperationContext,
} from '@/src/modules/facturacion/domain/invoicing-state'
import type { Issuer } from '@/src/modules/facturacion/domain/issuer'
import type { Party } from '@/src/modules/facturacion/domain/party-directory'
import type { Product } from '@/src/modules/facturacion/domain/products'
import type { RectificationInput } from '@/src/modules/facturacion/domain/rectification'
import type { Invoice, InvoiceDraft } from '@/src/modules/facturacion/domain/types'

/** El resultado de una operación del dominio sin el estado completo, que no viaja al cliente. */
type Outcome<R> = R extends unknown ? Omit<R, 'state'> : never

type Operation<R extends { state: InvoicingState }> = (state: InvoicingState, context: OperationContext) => R

/**
 * Persistencia de Facturación por comandos. Es el mismo contrato que tendrán las
 * acciones del servidor: la UI solo pide operaciones y recibe su resultado, y nunca
 * escribe el estado por su cuenta. Hoy lo cumple el almacén local del navegador.
 */
export interface InvoicingRepository {
  load(): Promise<InvoicingState>
  saveDraft(draft: InvoiceDraft, invoiceId?: string): Promise<Outcome<ReturnType<typeof saveInvoice>>>
  emit(invoiceId: string): Promise<Outcome<ReturnType<typeof emitDraft>>>
  rectify(invoiceId: string, input: RectificationInput): Promise<Outcome<ReturnType<typeof rectifyInvoice>>>
  deleteDraft(invoiceId: string): Promise<Outcome<ReturnType<typeof removeInvoice>>>
  setPayment(invoiceId: string, paymentDate: string | null): Promise<Outcome<ReturnType<typeof setPaymentDate>>>
  setReview(invoiceId: string, review: Invoice['review']): Promise<Outcome<ReturnType<typeof setReview>>>
  saveParty(party: Party): Promise<Outcome<ReturnType<typeof saveParty>>>
  removeParty(partyId: string): Promise<Outcome<ReturnType<typeof removeParty>>>
  saveProduct(product: Product): Promise<Outcome<ReturnType<typeof saveProduct>>>
  removeProduct(productId: string): Promise<{ ok: true }>
  saveIssuer(issuer: Issuer): Promise<{ ok: true }>
}

/** Dónde vive el estado: lectura y escritura síncronas (el navegador, o memoria en los tests). */
export type StateStore = {
  read(): InvoicingState
  write(state: InvoicingState): void
}

function withoutState<R extends { state: InvoicingState }>(result: R): Outcome<R> {
  const rest: Partial<R> = { ...result }
  delete rest.state
  return rest as Outcome<R>
}

/**
 * Repositorio sobre un estado completo: aplica la operación del dominio y guarda el
 * resultado solo si cambió. Un rechazo que deja apunte en el historial (p. ej. intentar
 * modificar una emitida) también se guarda.
 */
export function createStateRepository(store: StateStore, context: () => OperationContext): InvoicingRepository {
  function run<R extends { state: InvoicingState }>(operation: Operation<R>): Promise<Outcome<R>> {
    const current = store.read()
    const result = operation(current, context())
    if (result.state !== current) store.write(result.state)
    return Promise.resolve(withoutState(result))
  }

  function runState(operation: (state: InvoicingState, context: OperationContext) => InvoicingState): Promise<{ ok: true }> {
    return run((state, ctx) => ({ state: operation(state, ctx) })).then(() => ({ ok: true as const }))
  }

  return {
    load: () => Promise.resolve(store.read()),
    saveDraft: (draft, invoiceId) => run((state, ctx) => saveInvoice(state, draft, ctx, invoiceId)),
    emit: (invoiceId) => run((state, ctx) => emitDraft(state, invoiceId, ctx)),
    rectify: (invoiceId, input) => run((state, ctx) => rectifyInvoice(state, invoiceId, input, ctx)),
    deleteDraft: (invoiceId) => run((state, ctx) => removeInvoice(state, invoiceId, ctx)),
    setPayment: (invoiceId, paymentDate) => run((state, ctx) => setPaymentDate(state, invoiceId, paymentDate, ctx)),
    setReview: (invoiceId, review) => run((state, ctx) => setReview(state, invoiceId, review, ctx)),
    saveParty: (party) => run((state, ctx) => saveParty(state, party, ctx)),
    removeParty: (partyId) => run((state, ctx) => removeParty(state, partyId, ctx)),
    saveProduct: (product) => run((state, ctx) => saveProduct(state, product, ctx)),
    removeProduct: (productId) => runState((state, ctx) => removeProduct(state, productId, ctx)),
    saveIssuer: (issuer) => runState((state, ctx) => saveIssuer(state, issuer, ctx)),
  }
}
