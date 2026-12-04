import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { makeInvoice } from '@/src/modules/facturacion/domain/test-fixtures'
import { draftFromInvoice } from '@/src/modules/facturacion/domain/compute-invoice'
import { initialInvoicingState, removeInvoice, saveInvoice, setPaymentDate } from '@/src/modules/facturacion/domain/invoicing-state'
import {
  getInvoicingSnapshot,
  localInvoicingRepository,
  resetInvoicing,
  runInvoicingOperation,
  subscribeToInvoicing,
} from '@/src/modules/facturacion/infrastructure/local-invoice-store'

const KEY = 'syntia:facturacion-mock:v3'

function fakeWindow() {
  const data = new Map<string, string>()
  const listeners = new Map<string, Set<(event: unknown) => void>>()
  return {
    data,
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    },
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      listeners.set(type, (listeners.get(type) ?? new Set()).add(fn))
    },
    removeEventListener: (type: string, fn: (event: unknown) => void) => void listeners.get(type)?.delete(fn),
  }
}

let win: ReturnType<typeof fakeWindow>

beforeEach(() => {
  win = fakeWindow()
  vi.stubGlobal('window', win)
  resetInvoicing()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('instantánea', () => {
  it('sin nada guardado devuelve los datos de ejemplo, con la misma referencia entre lecturas', () => {
    const first = getInvoicingSnapshot()
    expect(first.invoices.length).toBe(initialInvoicingState().invoices.length)
    expect(getInvoicingSnapshot()).toBe(first)
  })

  it('un dato corrupto o con otra forma vuelve a los de ejemplo', () => {
    win.data.set(KEY, '{no es json')
    expect(getInvoicingSnapshot().invoices.length).toBeGreaterThan(0)
    win.data.set(KEY, JSON.stringify({ invoices: 'no' }))
    expect(getInvoicingSnapshot().invoices.length).toBeGreaterThan(0)
  })

  it('descarta las facturas guardadas con formato inválido', () => {
    const state = initialInvoicingState()
    win.data.set(KEY, JSON.stringify({ ...state, invoices: [...state.invoices, { id: 'x' }, null, 5] }))
    expect(getInvoicingSnapshot().invoices).toHaveLength(state.invoices.length)
  })
})

describe('runInvoicingOperation', () => {
  it('persiste el resultado y avisa a los suscriptores', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeToInvoicing(listener)

    const target = getInvoicingSnapshot().invoices.find((invoice) => invoice.status === 'definitiva' && invoice.paymentDate === null)!
    const result = runInvoicingOperation((state, context) => setPaymentDate(state, target.id, '2026-10-20', context))

    expect(result.ok).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(getInvoicingSnapshot().invoices.find((invoice) => invoice.id === target.id)?.paymentDate).toBe('2026-10-20')
    expect(win.data.get(KEY)).toContain('2026-10-20')
    unsubscribe()
  })

  it('un intento de modificar una factura expedida se rechaza, no cambia la factura y queda en el historial guardado', () => {
    const issued = getInvoicingSnapshot().invoices.find((invoice) => invoice.id === 'ejemplo-06')!
    const before = JSON.stringify(issued)

    const result = runInvoicingOperation((state, context) =>
      saveInvoice(state, { ...draftFromInvoice(issued), baseCents: 1, concept: 'Cambiada' }, context, issued.id)
    )

    expect(result.ok).toBe(false)
    const after = getInvoicingSnapshot()
    expect(JSON.stringify(after.invoices.find((invoice) => invoice.id === issued.id))).toBe(before)
    expect(after.events.at(-1)).toMatchObject({ type: 'bloqueada', invoiceId: issued.id })
    expect(win.data.get(KEY)).toContain('bloqueada')
  })

  it('un intento de borrar una expedida se rechaza igual', () => {
    const count = getInvoicingSnapshot().invoices.length
    const result = runInvoicingOperation((state, context) => removeInvoice(state, 'ejemplo-06', context))
    expect(result.ok).toBe(false)
    expect(getInvoicingSnapshot().invoices).toHaveLength(count)
  })

  it('la expedición sobrevive a una recarga (lo guardado se vuelve a leer)', () => {
    runInvoicingOperation((state, context) => setPaymentDate(state, 'ejemplo-06', '2026-10-21', context))
    const saved = win.data.get(KEY)!

    // Simula otra pestaña o una recarga: la caché se invalida al cambiar el texto guardado.
    win.data.set(KEY, saved + ' ')
    const reloaded = getInvoicingSnapshot()
    expect(reloaded.invoices.find((invoice) => invoice.id === 'ejemplo-06')?.invoiceNumber).toBe('F-2026-0003')
  })

  it('el historial se recorta para no agotar el almacenamiento', () => {
    for (let index = 0; index < 520; index += 1) {
      runInvoicingOperation((state, context) => setPaymentDate(state, 'ejemplo-06', index % 2 ? null : '2026-10-21', context))
    }
    const events = JSON.parse(win.data.get(KEY)!).events as unknown[]
    expect(events.length).toBeLessThanOrEqual(500)
  })
})

describe('resetInvoicing', () => {
  it('borra lo guardado y vuelve a los datos de ejemplo', () => {
    runInvoicingOperation((state, context) => setPaymentDate(state, 'ejemplo-06', '2026-10-21', context))
    expect(win.data.has(KEY)).toBe(true)

    resetInvoicing()
    expect(win.data.has(KEY)).toBe(false)
    expect(getInvoicingSnapshot().events).toEqual([])
  })

  describe('facturas guardadas antes de existir fecha con motivo y forma de cobro', () => {
    const stored = (extra: Record<string, unknown>) => {
      const legacy: Record<string, unknown> = { ...makeInvoice({ id: 'viejo' }) }
      delete legacy.dateReason
      delete legacy.paymentMethod
      win.data.set(KEY, JSON.stringify({ ...initialInvoicingState(), invoices: [{ ...legacy, ...extra }] }))
      return getInvoicingSnapshot().invoices[0]
    }

    it('se rellenan con motivo vacío y transferencia', () => {
      expect(stored({})).toMatchObject({ dateReason: '', paymentMethod: 'transferencia' })
    })

    it('se conservan los valores válidos y se descartan los desconocidos', () => {
      expect(stored({ dateReason: 'Entrega', paymentMethod: 'tarjeta' })).toMatchObject({ dateReason: 'Entrega', paymentMethod: 'tarjeta' })
      expect(stored({ dateReason: 7, paymentMethod: 'bizum' })).toMatchObject({ dateReason: '', paymentMethod: 'transferencia' })
    })
  })

  describe('facturas y catálogo guardados antes de existir las líneas y los productos', () => {
    it('una factura sin líneas recibe una con su concepto y su base', () => {
      const legacy: Record<string, unknown> = { ...makeInvoice({ id: 'viejo', concept: 'Diseño', baseCents: 5000 }) }
      delete legacy.lines
      win.data.set(KEY, JSON.stringify({ ...initialInvoicingState(), invoices: [legacy] }))
      expect(getInvoicingSnapshot().invoices[0].lines).toEqual([
        { id: 'viejo-l1', description: 'Diseño', quantity: 1, unitPriceCents: 5000 },
      ])
    })

    it('una factura con la lista de líneas vacía también recibe la suya', () => {
      win.data.set(KEY, JSON.stringify({ ...initialInvoicingState(), invoices: [makeInvoice({ id: 'v', lines: [], concept: 'Web', baseCents: 900 })] }))
      expect(getInvoicingSnapshot().invoices[0].lines).toEqual([{ id: 'v-l1', description: 'Web', quantity: 1, unitPriceCents: 900 }])
    })

    it('las líneas guardadas se conservan tal cual', () => {
      const lines = [{ id: 'a', description: 'Hora', quantity: 2, unitPriceCents: 4500 }]
      win.data.set(KEY, JSON.stringify({ ...initialInvoicingState(), invoices: [makeInvoice({ lines })] }))
      expect(getInvoicingSnapshot().invoices[0].lines).toEqual(lines)
    })

    it('sin catálogo guardado se parte del de ejemplo; con catálogo, el suyo (aunque esté vacío)', () => {
      const legacy: Record<string, unknown> = { ...initialInvoicingState() }
      delete legacy.products
      win.data.set(KEY, JSON.stringify(legacy))
      expect(getInvoicingSnapshot().products.length).toBeGreaterThan(0)

      win.data.set(KEY, JSON.stringify({ ...initialInvoicingState(), products: [] }))
      expect(getInvoicingSnapshot().products).toEqual([])
    })
  })

  describe('guardados antes de existir el territorio y el tipo del cliente', () => {
    it('una factura sin ellos recibe Canarias y el tipo que sugiere su NIF', () => {
      const legacy: Record<string, unknown> = { ...makeInvoice({ id: 'a', counterpartyTaxId: 'B35123454' }) }
      delete legacy.counterpartyTerritory
      delete legacy.counterpartyKind
      delete legacy.taxNote
      win.data.set(KEY, JSON.stringify({ ...initialInvoicingState(), invoices: [legacy] }))
      expect(getInvoicingSnapshot().invoices[0]).toMatchObject({ counterpartyTerritory: 'canarias', counterpartyKind: 'empresa', taxNote: '' })
    })

    it('los valores guardados válidos se conservan y los desconocidos se sustituyen', () => {
      win.data.set(
        KEY,
        JSON.stringify({
          ...initialInvoicingState(),
          invoices: [makeInvoice({ id: 'a', counterpartyTerritory: 'ue', counterpartyKind: 'autonomo', taxNote: 'Exenta' })],
        })
      )
      expect(getInvoicingSnapshot().invoices[0]).toMatchObject({ counterpartyTerritory: 'ue', counterpartyKind: 'autonomo', taxNote: 'Exenta' })

      win.data.set(KEY, JSON.stringify({ ...initialInvoicingState(), invoices: [{ ...makeInvoice({ id: 'b' }), counterpartyTerritory: 'marte', counterpartyKind: 'dios', taxNote: 5 }] }))
      expect(getInvoicingSnapshot().invoices[0]).toMatchObject({ counterpartyTerritory: 'canarias', counterpartyKind: 'empresa', taxNote: '' })
    })

    it('un cliente sin ellos los recibe de su NIF y su domicilio; con ellos, se respetan', () => {
      const base = initialInvoicingState()
      const legacy: Record<string, unknown> = { ...base.parties[0], taxId: '12345678Z', postalCode: '28001', province: 'Madrid' }
      delete legacy.territory
      delete legacy.kind
      win.data.set(KEY, JSON.stringify({ ...base, parties: [legacy, { ...base.parties[1], territory: 'ue', kind: 'autonomo' }] }))
      const [first, second] = getInvoicingSnapshot().parties
      expect(first).toMatchObject({ territory: 'peninsula', kind: 'particular' })
      expect(second).toMatchObject({ territory: 'ue', kind: 'autonomo' })
    })
  })
})

describe('localInvoicingRepository', () => {
  it('opera sobre lo guardado y avisa a los suscriptores', async () => {
    const listener = vi.fn()
    const unsubscribe = subscribeToInvoicing(listener)
    const draft = getInvoicingSnapshot().invoices.find((invoice) => invoice.status === 'borrador')!

    const result = await localInvoicingRepository.deleteDraft(draft.id)

    expect(result).toEqual({ ok: true })
    expect(listener).toHaveBeenCalled()
    expect(JSON.parse(win.data.get(KEY)!).invoices.some((invoice: { id: string }) => invoice.id === draft.id)).toBe(false)
    unsubscribe()
  })

  it('load devuelve la misma instantánea que lee la UI', async () => {
    await expect(localInvoicingRepository.load()).resolves.toBe(getInvoicingSnapshot())
  })

  it('lo guardado con la versión anterior del almacén no se lee: se parte de los ejemplos', () => {
    win.data.set('syntia:facturacion-mock:v2', JSON.stringify({ ...initialInvoicingState(), invoices: [] }))
    expect(getInvoicingSnapshot().invoices.length).toBeGreaterThan(0)
  })
})
