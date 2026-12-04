import { describe, expect, it } from 'vitest'

import {
  canDeleteParty,
  validateParty,
  emptyParty,
  findSimilarParties,
  partiesFromInvoices,
  partiesWithStats,
  searchParties,
  invoicesOfParty,
  filterParties,
  type Party,
} from '@/src/modules/facturacion/domain/party-directory'
import { completeCif } from '@/src/modules/facturacion/domain/tax-id'
import { makeInvoice } from '@/src/modules/facturacion/domain/test-fixtures'

const party = (id: string, name: string, taxId: string): Party => ({ ...emptyParty(), id, name, taxId })

const ACME = party('a', 'Acme Rotulación S.L.', completeCif('B3500000'))
const OTHER = party('b', 'Ferretería Atlántico', completeCif('B3511111'))

describe('findSimilarParties', () => {
  it('sugiere al que tiene el mismo NIF aunque el nombre sea otro y con espacios o minúsculas', () => {
    const candidate = { id: 'new', name: 'Otro nombre', taxId: ` ${ACME.taxId.toLowerCase()} ` }
    expect(findSimilarParties(candidate, [ACME, OTHER])).toEqual([ACME])
  })

  it('sugiere por nombre parecido sin tildes, mayúsculas ni forma societaria', () => {
    const candidate = { id: 'new', name: 'ACME ROTULACIÓN', taxId: '' }
    expect(findSimilarParties(candidate, [ACME, OTHER])).toEqual([ACME])
  })

  it('no sugiere terceros distintos ni nombres demasiado cortos', () => {
    expect(findSimilarParties({ id: 'new', name: 'Papelería Sol', taxId: completeCif('B3522222') }, [ACME, OTHER])).toEqual([])
    expect(findSimilarParties({ id: 'new', name: 'Ac', taxId: '' }, [ACME, OTHER])).toEqual([])
  })

  it('no se sugiere a sí mismo al editar', () => {
    expect(findSimilarParties(ACME, [ACME])).toEqual([])
  })

  it('sin NIF escrito no empareja con terceros sin NIF', () => {
    const blank = party('c', 'Sin NIF Uno', '')
    expect(findSimilarParties({ id: 'new', name: 'Distinto', taxId: '' }, [blank])).toEqual([])
  })
})

describe('directorio de clientes', () => {
  const taxId = completeCif('B3500000')
  const first = makeInvoice({ id: 'a', counterpartyName: 'Acme', counterpartyTaxId: taxId, paymentDate: '2026-02-01' })
  const second = makeInvoice({ id: 'b', counterpartyName: 'Acme', counterpartyTaxId: taxId, totalCents: 5000 })
  const draft = makeInvoice({ id: 'c', counterpartyName: 'Acme', counterpartyTaxId: taxId, status: 'borrador' })

  it('el directorio inicial crea un solo cliente por NIF', () => {
    expect(partiesFromInvoices([first, second])).toHaveLength(1)
  })

  it('las cifras cuentan solo las facturas expedidas y separan lo pendiente', () => {
    const [directory] = partiesFromInvoices([first, second])
    const [stats] = partiesWithStats([directory], [first, second, draft])
    expect(stats.invoiceCount).toBe(2)
    expect(stats.billedCents).toBe(first.totalCents + second.totalCents)
    expect(stats.pendingCents).toBe(second.totalCents)
  })

  it('una corrección del cliente no cuenta como pendiente de cobro', () => {
    const correction = makeInvoice({ id: 'r', kind: 'rectificativa', counterpartyName: 'Acme', counterpartyTaxId: taxId, totalCents: -2000, paymentDate: null })
    const [directory] = partiesFromInvoices([first, second])
    const [stats] = partiesWithStats([directory], [first, second, correction])
    expect(stats.pendingCents).toBe(second.totalCents)
    expect(stats.billedCents).toBe(first.totalCents + second.totalCents - 2000)
  })

  it('no se puede borrar un cliente con facturas, ni siquiera con borradores', () => {
    const [directory] = partiesFromInvoices([first])
    expect(canDeleteParty(directory, [draft])).toBe(false)
    expect(canDeleteParty(directory, [])).toBe(true)
  })
})

describe('validateParty: límites', () => {
  const base = { ...emptyParty(), id: 'p', name: 'Acme', taxId: completeCif('B3500000') }

  it('rechaza nombres y domicilios desmesurados', () => {
    expect(validateParty({ ...base, name: 'N'.repeat(121) }).name).toBe('tooLong')
    expect(validateParty({ ...base, address: 'D'.repeat(201) }).address).toBe('tooLong')
  })

  it('admite los máximos exactos y acepta un NIF repetido', () => {
    expect(validateParty({ ...base, name: 'N'.repeat(120), address: 'D'.repeat(200) })).toEqual({})
  })
})

describe('searchParties: elegir cliente desde la factura', () => {
  const lanza = { ...party('l', 'Clara Méndez', completeCif('B3522222')), city: 'Arrecife' }
  const teide = { ...party('t', 'Reformas Teide S.L.', completeCif('B3833333')), city: 'Santa Cruz de Tenerife' }
  const atlantico = { ...party('r', 'Reformas y Pinturas Atlántico', completeCif('B7644444')), city: 'Madrid' }
  const all = [atlantico, lanza, teide]
  const billed = (taxId: string, issueDate: string) => makeInvoice({ counterpartyTaxId: taxId, issueDate })

  it('sin texto: primero los de facturas más recientes y luego el resto por nombre', () => {
    const invoices = [billed(lanza.taxId, '2026-03-01'), billed(teide.taxId, '2026-11-01')]
    expect(searchParties(all, invoices, '').map((item) => item.id)).toEqual(['t', 'l', 'r'])
    // Sin facturas, por nombre.
    expect(searchParties(all, [], '').map((item) => item.id)).toEqual(['l', 't', 'r'])
  })

  it('con texto: por nombre, NIF o ciudad, sin tildes ni mayúsculas; primero los que empiezan así', () => {
    expect(searchParties(all, [], 'refor').map((item) => item.id)).toEqual(['t', 'r'])
    expect(searchParties(all, [], 'ATLANTICO').map((item) => item.id)).toEqual(['r'])
    expect(searchParties(all, [], 'arrecife').map((item) => item.id)).toEqual(['l'])
    expect(searchParties(all, [], teide.taxId.toLowerCase()).map((item) => item.id)).toEqual(['t'])
    expect(searchParties(all, [], 'pinturas').map((item) => item.id)).toEqual(['r'])
    expect(searchParties(all, [], 'zzz')).toEqual([])
  })

  it('el que empieza por el texto va antes que el que solo lo contiene', () => {
    // «Acabados…» va antes por nombre, pero no empieza por «reformas».
    const contains = party('c', 'Acabados y Reformas', completeCif('B3555555'))
    expect(searchParties([contains, teide], [], 'reformas').map((item) => item.id)).toEqual(['t', 'c'])
  })

  it('respeta el límite', () => {
    expect(searchParties(all, [], '', 2)).toHaveLength(2)
  })
})

describe('ficha de cliente en panel', () => {
  const taxId = completeCif('B3500000')
  const acme = { ...party('a', 'Acme', taxId), city: 'Arrecife' }
  const old = makeInvoice({ id: 'old', counterpartyTaxId: taxId, issueDate: '2026-01-10' })
  const recent = makeInvoice({ id: 'new', counterpartyTaxId: taxId, issueDate: '2026-09-01' })
  const draft = makeInvoice({ id: 'draft', counterpartyTaxId: taxId, status: 'borrador', issueDate: '2026-12-01' })
  const other = makeInvoice({ id: 'other', counterpartyTaxId: completeCif('B3599999'), issueDate: '2026-10-01' })

  it('sus facturas, de la más reciente a la más antigua, borradores incluidos', () => {
    expect(invoicesOfParty(acme, [old, other, draft, recent]).map((invoice) => invoice.id)).toEqual(['draft', 'new', 'old'])
  })

  it('la fecha de su última factura contabilizada (sin borradores)', () => {
    const [stats] = partiesWithStats([acme], [old, recent, draft])
    expect(stats.lastIssueDate).toBe('2026-09-01')
    expect(partiesWithStats([acme], [draft])[0].lastIssueDate).toBeNull()
  })

  it('filtrar la lista: sin texto, todos en su orden; con texto, los que coinciden, sin límite', () => {
    const many = Array.from({ length: 12 }, (_, index) => party(`p${index}`, `Cliente ${index}`, completeCif(`B35${String(index).padStart(5, '0')}`)))
    expect(filterParties(many, [], '')).toEqual(many)
    expect(filterParties(many, [], 'cliente')).toHaveLength(12)
    expect(filterParties([acme, ...many], [], 'arrecife')).toEqual([acme])
  })
})
