import { describe, expect, it } from 'vitest'

import { createStateRepository, type StateStore } from '@/src/modules/facturacion/application/invoicing-repository'
import { draftFromInvoice } from '@/src/modules/facturacion/domain/compute-invoice'
import { initialInvoicingState, type InvoicingState } from '@/src/modules/facturacion/domain/invoicing-state'
import { makeInvoice } from '@/src/modules/facturacion/domain/test-fixtures'
import { completeCif } from '@/src/modules/facturacion/domain/tax-id'

const draft = makeInvoice({
  id: 'draft',
  status: 'borrador',
  invoiceNumber: '',
  series: '',
  sequence: null,
  issuedAt: null,
  issuer: null,
  issueDate: '2026-10-16',
  counterpartyTaxId: completeCif('B3512345'),
})

function memoryStore(initial: InvoicingState): StateStore & { writes: number; current: InvoicingState } {
  const store = {
    writes: 0,
    current: initial,
    read: () => store.current,
    write: (state: InvoicingState) => {
      store.writes += 1
      store.current = state
    },
  }
  return store
}

function setup(overrides: Partial<InvoicingState> = {}) {
  let counter = 0
  const store = memoryStore({ ...initialInvoicingState(), invoices: [draft], events: [], records: [], ...overrides })
  const repository = createStateRepository(store, () => ({ now: new Date(2026, 9, 16, 12, 0), newId: () => `id-${++counter}` }))
  return { store, repository }
}

describe('createStateRepository', () => {
  it('load devuelve el estado guardado', async () => {
    const { repository, store } = setup()
    await expect(repository.load()).resolves.toBe(store.current)
  })

  it('emitir guarda la factura emitida y su registro, y devuelve la factura sin el estado entero', async () => {
    const { repository, store } = setup()
    const result = await repository.emit('draft')

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result).not.toHaveProperty('state')
    expect(result.invoice.status).toBe('definitiva')
    expect(store.writes).toBe(1)
    expect(store.current.records).toHaveLength(1)
  })

  it('los comandos se encadenan: cada uno parte de lo que dejó el anterior', async () => {
    const { repository, store } = setup()
    await repository.emit('draft')
    const paid = await repository.setPayment('draft', '2026-10-20')

    expect(paid.ok).toBe(true)
    expect(store.current.invoices.find((invoice) => invoice.id === 'draft')?.paymentDate).toBe('2026-10-20')
  })

  it('un rechazo sin efectos no escribe nada', async () => {
    const { repository, store } = setup()
    const result = await repository.emit('no-existe')

    expect(result).toEqual({ ok: false, error: 'not_found' })
    expect(store.writes).toBe(0)
  })

  it('un rechazo que deja apunte en el historial (modificar una emitida) sí se guarda', async () => {
    const { repository, store } = setup()
    const emitted = await repository.emit('draft')
    if (!emitted.ok) throw new Error('debía emitirse')
    const before = store.writes

    const result = await repository.saveDraft({ ...draftFromInvoice(emitted.invoice), concept: 'Otro' }, 'draft')

    expect(result.ok).toBe(false)
    expect(store.writes).toBe(before + 1)
    expect(store.current.events.at(-1)?.type).toBe('bloqueada')
    expect(store.current.invoices.find((invoice) => invoice.id === 'draft')?.concept).toBe(emitted.invoice.concept)
  })

  it('borrar un borrador lo quita; una emitida no se borra', async () => {
    const { repository, store } = setup()
    await expect(repository.deleteDraft('draft')).resolves.toEqual({ ok: true })
    expect(store.current.invoices).toHaveLength(0)

    const second = setup()
    await second.repository.emit('draft')
    await expect(second.repository.deleteDraft('draft')).resolves.toEqual({ ok: false, error: 'locked' })
  })

  it('rectificar devuelve la rectificativa con su motivo tipificado', async () => {
    const { repository, store } = setup()
    await repository.emit('draft')
    const result = await repository.rectify('draft', { mode: 'total', reason: 'Error', issueDate: '2026-10-16', code: 'R2' })

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.invoice.rectificationCode).toBe('R2')
    expect(store.current.records.map((record) => record.invoiceType)).toEqual(['F1', 'R2'])
  })

  it('las operaciones de catálogo y emisor responden ok y persisten', async () => {
    const { repository, store } = setup()
    const product = store.current.products[0]

    await expect(repository.removeProduct(product.id)).resolves.toEqual({ ok: true })
    expect(store.current.products.some((candidate) => candidate.id === product.id)).toBe(false)

    await expect(repository.saveIssuer({ ...store.current.issuer, name: 'Otra' })).resolves.toEqual({ ok: true })
    expect(store.current.issuer.name).toBe('Otra')
  })
})
