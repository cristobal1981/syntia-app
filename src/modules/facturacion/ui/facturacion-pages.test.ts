import { createElement, type ComponentType, type ReactElement, type ReactNode } from 'react'
import { renderToString } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const nav = vi.hoisted(() => ({ pathname: '/facturacion/panel', search: '' }))

vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}))

import type { Issuer } from '@/src/modules/facturacion/domain/issuer'
import { TooltipProvider } from '@/components/ui/tooltip'
import { FacturacionProvider } from '@/src/modules/facturacion/ui/facturacion-provider'
import { FacturacionTabs, LedgerActions } from '@/src/modules/facturacion/ui/facturacion-header'
import { FacturacionShell } from '@/src/modules/facturacion/ui/facturacion-shell'
import { LedgerHome } from '@/src/modules/facturacion/ui/ledger-home'
import { InvoicePanelContent } from '@/src/modules/facturacion/ui/invoice-panel'
import { Dialog } from '@/components/ui/dialog'
import { PartyPanelContent } from '@/src/modules/facturacion/ui/party-panel'
import { ProductPanelContent } from '@/src/modules/facturacion/ui/product-panel'
import { SAMPLE_PARTIES } from '@/src/modules/facturacion/domain/sample-parties'
import { SAMPLE_PRODUCTS } from '@/src/modules/facturacion/domain/products'
import type { Party } from '@/src/modules/facturacion/domain/party-directory'
import { InvoicesTab } from '@/src/modules/facturacion/ui/invoices-tab'
import { SAMPLE_INVOICES } from '@/src/modules/facturacion/domain/sample-invoices'
import {
  EditInvoiceSection,
  InvoiceDetailSection,
  InvoicesSection,
  NewInvoiceSection,
  PanelSection,
  PartiesSection,
  ProductsSection,
  RectifyInvoiceSection,
} from '@/src/modules/facturacion/ui/section-views'

// El proveedor exige `children` entre sus props; `createElement` los recibe como argumentos.
const Provider = FacturacionProvider as ComponentType<{ odooIssuer?: Issuer | null; children?: ReactNode }>

function render(path: string, element: ReactElement, search = '', odooIssuer: Issuer | null = null): string {
  nav.pathname = path
  nav.search = search
  return renderToString(createElement(TooltipProvider, null, createElement(Provider, { odooIssuer }, element)))
}

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ')

// Los datos de muestra están fechados en octubre de 2026: con el reloj real, los vencimientos y
// los recuentos de «Vencidas» cambian con el paso del tiempo. Solo se congela `Date`, y a nivel de
// módulo porque algunos `describe` renderizan al definirse, antes de cualquier `beforeEach`.
vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(new Date('2026-10-16T12:00:00'))

beforeEach(() => {
  nav.pathname = '/facturacion/panel'
  nav.search = ''
})

describe('lista de facturas', () => {
  const html = render('/facturacion/facturas', createElement(InvoicesSection))

  it('cada fila es un enlace a la ficha de la factura', () => {
    expect(html).toContain('href="/facturacion/facturas/ejemplo-01"')
    expect(html).toContain('F-2026-0001')
  })

  it('muestra el borrador sin número, la corrección y la factura corregida', () => {
    const plain = text(html)
    expect(plain).toContain('Sin número (borrador)')
    expect(plain).toContain('Corrección')
    expect(plain).toContain('Corregida')
    expect(plain).toContain('Borrador')
  })

  it('cada fila lleva un único estado: cobro, no ciclo de vida ni revisión', () => {
    const plain = text(html)
    expect(plain).toContain('Cobrada')
    expect(plain).not.toContain('Expedida')
    expect(plain).not.toContain('Sin revisar')
    expect(plain).not.toContain('Revisada')
  })

  it('habla de emitir y corregir, no de expedir ni rectificar, en la lista y el panel', () => {
    const panel = text(render('/facturacion/panel', createElement(PanelSection)))
    for (const plain of [text(html), panel]) {
      expect(plain).not.toMatch(/expedi|rectificativ|rectificad|inalterab/i)
    }
  })

  it('resume lo filtrado en tres cifras: facturado, pendiente de cobro y vencido, cada una con su recuento', () => {
    const plain = text(html)
    expect(plain).toMatch(/Facturado [\d.,]+ € 8 facturas/)
    expect(plain).toMatch(/Pendiente de cobro [\d.,]+ € \d+ sin cobrar/)
    expect(plain).toMatch(/Vencido [\d.,]+ € \d+ vencidas?/)
  })

  it('el vencido no cuenta las correcciones y sale en rojo si hay algo', () => {
    expect(html).toContain('text-destructive">')
    expect(text(html)).not.toMatch(/Vencido [\d.,]*-/)
  })

  it('las correcciones no cuentan como vencidas en los filtros: solo se ven en «Todas»', () => {
    const plain = text(html)
    // Vencidas: F-2026-0005 y F-2026-0004; no R-2026-0001.
    expect(plain).toMatch(/Vencidas 2/)
    expect(plain).toMatch(/Pendientes 1/)
    expect(plain).toMatch(/Cobradas 3/)
    expect(plain).toMatch(/Todas 8/)
  })

  it('los filtros de estado dicen cuántas facturas enseñan', () => {
    const plain = text(html)
    expect(plain).toMatch(/Todas 8/)
    expect(plain).toMatch(/Pendientes \d+/)
    expect(plain).toMatch(/Vencidas \d+/)
    expect(plain).toMatch(/Cobradas \d+/)
  })

  it('el vencimiento va bajo la fecha y no hay columna de acciones', () => {
    const plain = text(html)
    expect(plain).toMatch(/Vencida hace \d+ días?/)
    expect(plain).not.toContain('Ver detalle')
    expect(plain).not.toContain('Acciones')
  })

  it('la acción de crear está en la barra fija, no repetida en la lista, y no hay recibidas ni subir documentos', () => {
    expect(html).not.toContain('href="/facturacion/facturas/nueva"')
    expect(html).not.toContain('tipo=recibida')
    expect(text(html)).not.toContain('Subir factura')
    expect(text(html)).not.toContain('Recibidas')
  })

  it('móvil primero: tarjetas apiladas con cliente, total, número, fecha y estado; la tabla solo desde md', () => {
    expect(html).toContain('flex flex-col gap-2 md:hidden')
    expect(html).toContain('hidden md:block')
    // Cada tarjeta es un enlace a la ficha, sin enlaces anidados.
    const cards = html.slice(html.indexOf('flex flex-col gap-2 md:hidden'), html.indexOf('hidden md:block'))
    expect(cards.match(/href="\/facturacion\/facturas\/ejemplo-/g)?.length).toBeGreaterThan(5)
    for (const card of cards.split('<li ').slice(1)) expect(card.match(/<a /g)?.length).toBe(1)
    expect(text(cards)).toContain('Hotel Costa Teguise S.L.')
    expect(text(cards)).toContain('Vence el')
  })

  it('móvil primero: los filtros de estado hacen scroll en una línea y desde sm pasan a la fila con el buscador', () => {
    expect(html).toContain('overflow-x-auto')
    expect(html).toContain('flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between')
  })

  it('el buscador es táctil en móvil: alto de 44 px y 16 px de letra para que iOS no haga zoom', () => {
    expect(html).toContain('h-11 w-full text-base')
  })

  it('solo hay facturas emitidas: ninguna recibida de ejemplo', () => {
    expect(html).not.toContain('Endesa')
    expect(html).not.toContain('Vodafone')
  })
})

describe('ficha de una factura', () => {
  it('factura emitida: documento con sus datos, aviso de que no se puede modificar y corregir; sin editar ni borrar', () => {
    const html = render('/facturacion/facturas/ejemplo-06', createElement(InvoiceDetailSection, { invoiceId: 'ejemplo-06' }))
    const plain = text(html)

    expect(plain).toContain('F-2026-0003')
    expect(plain).toContain('Factura emitida: no se puede modificar')
    expect(plain).toContain('Estudio Gráfico Tías (demo)')
    expect(plain).toContain('Cabildo de Lanzarote')
    expect(html).toContain('/rectificar')
    expect(html).not.toContain('/editar')
    expect(plain).not.toContain('Eliminar')
    expect(plain).not.toContain('Asiento contable')
    expect(plain).toContain('Historial')
  })

  it('la acción principal depende del estado: pendiente de cobro → «Marcar como cobrada»; cobrada → ninguna', () => {
    const pending = text(render('/facturacion/facturas/ejemplo-09', createElement(InvoiceDetailSection, { invoiceId: 'ejemplo-09' })))
    expect(pending).toContain('Marcar como cobrada')
    expect(pending).toContain('Corregir')
    const paid = text(render('/facturacion/facturas/ejemplo-06', createElement(InvoiceDetailSection, { invoiceId: 'ejemplo-06' })))
    expect(paid).not.toContain('Marcar como cobrada')
    expect(paid).toContain('Más')
  })

  it('las acciones secundarias (revisión, quitar cobro) no están a la vista; la revisión es un dato de la ficha', () => {
    const plain = text(render('/facturacion/facturas/ejemplo-06', createElement(InvoiceDetailSection, { invoiceId: 'ejemplo-06' })))
    expect(plain).not.toContain('Marcar como revisada')
    expect(plain).not.toContain('Quitar el cobro')
    expect(plain).toContain('Revisión de la asesoría')
  })

  it('una corrección no ofrece cobrarse ni corregirse', () => {
    const plain = text(render('/facturacion/facturas/ejemplo-r1', createElement(InvoiceDetailSection, { invoiceId: 'ejemplo-r1' })))
    expect(plain).not.toContain('Marcar como cobrada')
    expect(plain).not.toContain('Corregir')
  })

  it('el historial va plegado con su recuento y los importes no se repiten fuera del documento', () => {
    const html = render('/facturacion/facturas/ejemplo-06', createElement(InvoiceDetailSection, { invoiceId: 'ejemplo-06' }))
    expect(html).toMatch(/<details[^>]*>\s*<summary[^>]*>[^]*Historial/)
    expect(text(html)).toMatch(/\d+ apuntes?|0 apuntes/)
    expect(text(html)).not.toContain('Importes')
  })

  it('factura corregida: enlaza con su corrección y muestra el importe vigente', () => {
    const plain = text(render('/facturacion/facturas/ejemplo-02', createElement(InvoiceDetailSection, { invoiceId: 'ejemplo-02' })))
    expect(plain).toContain('Corregida por')
    expect(plain).toContain('R-2026-0001')
    expect(plain).toContain('Importe vigente tras corregir')
  })

  it('corrección: cita la factura corregida y el motivo (el documento conserva el término legal)', () => {
    const plain = text(render('/facturacion/facturas/ejemplo-r1', createElement(InvoiceDetailSection, { invoiceId: 'ejemplo-r1' })))
    expect(plain).toContain('FACTURA RECTIFICATIVA')
    expect(plain).toContain('Rectifica la factura F-2026-0002')
    expect(plain).toContain('Descuento por volumen pactado')
  })

  it('borrador: se puede emitir y editar, con Eliminar recogido en «Más», y avisa de que aún no tiene número', () => {
    const html = render('/facturacion/facturas/ejemplo-15', createElement(InvoiceDetailSection, { invoiceId: 'ejemplo-15' }))
    const plain = text(html)

    expect(plain).toContain('Emitir factura')
    expect(plain).toContain('Más')
    expect(plain).not.toContain('Eliminar')
    expect(html).toContain('/editar')
    expect(plain).toContain('Todavía no tiene número')
    expect(plain).toContain('BORRADOR')
  })

  it('una factura inexistente lo dice, explica por qué y ofrece volver a la lista', () => {
    const html = render('/facturacion/facturas/nope', createElement(InvoiceDetailSection, { invoiceId: 'nope' }))
    expect(text(html)).toContain('No encontramos esta factura')
    expect(text(html)).toContain('Puede que se haya eliminado')
    expect(html).toContain('href="/facturacion/facturas"')
    expect(text(html)).toContain('Volver a facturas')
  })

  it('lo mismo al editar o corregir una factura que no existe', () => {
    const edit = render('/facturacion/facturas/nope/editar', createElement(EditInvoiceSection, { invoiceId: 'nope' }))
    const fix = render('/facturacion/facturas/nope/rectificar', createElement(RectifyInvoiceSection, { invoiceId: 'nope' }))
    expect(text(edit)).toContain('No encontramos esta factura')
    expect(edit).toContain('href="/facturacion"')
    expect(text(fix)).toContain('No encontramos esta factura')
    expect(fix).toContain('href="/facturacion/facturas"')
  })
})

describe('formularios de factura', () => {
  it('nueva factura: se escribe sobre el documento, el número se asigna al emitir y el cliente puede esperar', () => {
    const html = render('/facturacion/facturas/nueva', createElement(NewInvoiceSection))
    const plain = text(html)
    expect(plain).toContain('Nueva factura')
    expect(plain).toContain('sin guardar')
    expect(plain).toMatch(/F-\d{4}-\d{4} · se asigna al emitir/)
    expect(plain).toContain('Asignar cliente')
    expect(plain).toContain('Puedes hacerlo al final')
    expect(plain).toContain('Guardar borrador')
    expect(plain).not.toContain('Número de factura')
    expect(html).toContain('aria-label="Factura en edición"')
  })

  it('sin cliente no se puede emitir, y lo dice; el impuesto queda «según el cliente» y el total sin cifra', () => {
    const html = render('/facturacion/facturas/nueva', createElement(NewInvoiceSection))
    const plain = text(html)
    expect(plain).toContain('Falta el cliente para emitir')
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-describedby="[^"]*-emit-hint"[^>]*>Emitir</)
    expect(plain).toContain('según el cliente')
    expect(plain).toMatch(/Total\s*—/)
  })

  it('las líneas son celdas del documento, con una fila en blanco para seguir escribiendo', () => {
    const html = render('/facturacion/facturas/nueva', createElement(NewInvoiceSection))
    expect(html).toContain('aria-label="Concepto de la línea 1"')
    expect(html).toContain('aria-label="Cantidad de la línea 1"')
    expect(html).toContain('aria-label="Precio de la línea 1"')
    expect(html).toContain('placeholder="Describe el producto o servicio"')
    // La fila en blanco no se puede quitar.
    expect(html).not.toContain('aria-label="Quitar la línea 1"')
  })

  it('el formulario no pide tipo, proveedor, parte deducible ni documento adjunto', () => {
    const plain = text(render('/facturacion/facturas/nueva', createElement(NewInvoiceSection)))
    expect(plain).not.toContain('Proveedor')
    expect(plain).not.toContain('Parte deducible')
    expect(plain).not.toContain('Documento adjunto')
  })

  it('editar una factura emitida no muestra el formulario: avisa de que no se puede modificar', () => {
    const plain = text(render('/facturacion/facturas/ejemplo-06/editar', createElement(EditInvoiceSection, { invoiceId: 'ejemplo-06' })))
    expect(plain).toContain('ya está emitida y no se puede editar')
    expect(plain).not.toContain('Guardar')
  })

  it('editar un borrador lo retoma sobre el documento, con su cliente y sus líneas', () => {
    const html = render('/facturacion/facturas/ejemplo-15/editar', createElement(EditInvoiceSection, { invoiceId: 'ejemplo-15' }))
    const plain = text(html)
    expect(plain).toContain('Borrador')
    expect(plain).toContain('borrador guardado')
    expect(html).toContain('Diseño de la web corporativa')
    expect(plain).toContain('Cambiar cliente')
    expect(plain).not.toContain('Asignar cliente')
    expect(html).toContain('aria-label="Quitar la línea 1"')
  })
})

describe('líneas, impuestos y aviso de corregir', () => {
  it('el impuesto lo fijan las reglas según el cliente: no se elige territorio, tipo ni porcentaje', () => {
    const plain = text(render('/facturacion/facturas/ejemplo-15/editar', createElement(EditInvoiceSection, { invoiceId: 'ejemplo-15' })))
    expect(plain).toContain('Añadir del catálogo')
    expect(plain).toMatch(/IGIC 7 %|IVA 21 %|Sin impuesto/)
    expect(plain).not.toContain('Territorio del cliente')
    expect(plain).not.toContain('Tipo de cliente')
    expect(plain).not.toContain('Tipo de impuesto')
    expect(plain).not.toContain('según el cliente')
  })

  it('una factura emitida sin corregir avisa de cómo corregirla; con corrección, no', () => {
    const open = text(render('/facturacion/facturas/ejemplo-06', createElement(InvoiceDetailSection, { invoiceId: 'ejemplo-06' })))
    expect(open).toContain('Factura emitida: no se puede modificar')
    expect(open).toContain('Si hay algo mal, se corrige emitiendo una factura rectificativa')
    expect(open).toContain('Corregir la factura')
    const rectified = text(render('/facturacion/facturas/ejemplo-02', createElement(InvoiceDetailSection, { invoiceId: 'ejemplo-02' })))
    expect(rectified).not.toContain('Si hay algo mal, se corrige')
    const draft = text(render('/facturacion/facturas/ejemplo-15', createElement(InvoiceDetailSection, { invoiceId: 'ejemplo-15' })))
    expect(draft).not.toContain('Si hay algo mal, se corrige')
  })

  it('el documento lleva la tabla de líneas, la forma de cobro y la base', () => {
    const plain = text(render('/facturacion/facturas/ejemplo-06', createElement(InvoiceDetailSection, { invoiceId: 'ejemplo-06' })))
    expect(plain).toContain('Cant.')
    expect(plain).toContain('Cartelería del festival')
    expect(plain).toContain('Forma de cobro')
    expect(plain).toContain('Transferencia')
  })

  it('el catálogo de productos lista los de ejemplo con su precio y permite crear', () => {
    const plain = text(render('/facturacion/productos', createElement(ProductsSection)))
    expect(plain).toContain('Diseño de identidad visual')
    expect(plain).toContain('Nuevo producto')
    expect(plain).toContain('Precio (sin impuestos)')
  })

  it('el catálogo abre cada producto en su panel y enseña su uso', () => {
    const html = render('/facturacion/productos', createElement(ProductsSection))
    expect(html).toContain('href="/facturacion/productos?producto=nuevo"')
    expect(html).toContain('href="/facturacion/productos?producto=producto-hora"')
    expect(text(html)).toContain('Último precio')
  })

  it('el panel de un producto: nombre, precio, eliminar y dónde se ha facturado', () => {
    const product = SAMPLE_PRODUCTS[0]
    const plain = text(render('/facturacion/productos', createElement(Dialog, { open: true }, createElement(ProductPanelContent, { product, onClose: () => {}, onSwap: () => {} }))))
    expect(plain).toContain(product.name)
    expect(plain).toContain('Dónde se ha facturado')
    expect(plain).toContain('Eliminar')
  })

  it('el alta de un producto no ofrece eliminar ni uso', () => {
    const plain = text(render('/facturacion/productos', createElement(Dialog, { open: true }, createElement(ProductPanelContent, { product: null, onClose: () => {}, onSwap: () => {} }))))
    expect(plain).toContain('Nuevo producto o servicio')
    expect(plain).not.toContain('Eliminar')
    expect(plain).not.toContain('Dónde se ha facturado')
  })

  it('el cliente nuevo pide territorio y tipo, con sugerencia por NIF y domicilio', () => {
    const plain = text(partyPanel(null))
    expect(plain).toContain('Territorio fiscal')
    expect(plain).toContain('Tipo de cliente')
  })
})

describe('jerarquía y estados de las pantallas', () => {
  it('el aviso de vista de prueba es una franja de una línea con un fondo tenue, no un recuadro alto', () => {
    const html = render('/facturacion/panel', createElement(PanelSection))
    const shell = renderToString(createElement(TooltipProvider, null, createElement(FacturacionShell, null, createElement(PanelSection))))
    expect(text(shell)).toContain('Vista de prueba en tu ordenador')
    expect(text(shell)).toContain('Restablecer datos de ejemplo')
    expect(shell).toContain('bg-service-fiscal/10')
    expect(shell).not.toContain('py-3')
    expect(html).toBeTruthy()
  })

  it('una factura emitida sin corregir explica una sola vez que no se puede modificar', () => {
    const plain = text(render('/facturacion/facturas/ejemplo-06', createElement(InvoiceDetailSection, { invoiceId: 'ejemplo-06' })))
    expect(plain.match(/no se puede modificar/g)?.length).toBe(1)
  })

  it('una factura ya corregida mantiene el aviso de bloqueo, sin el de corregir', () => {
    const plain = text(render('/facturacion/facturas/ejemplo-02', createElement(InvoiceDetailSection, { invoiceId: 'ejemplo-02' })))
    expect(plain).toContain('Factura emitida: no se puede modificar')
    expect(plain).not.toContain('Corregir la factura')
  })

  it('al lado del documento: fecha, vencimiento por plazos, forma de cobro y el aviso de guardado automático', () => {
    const html = render('/facturacion/facturas/nueva', createElement(NewInvoiceSection))
    const plain = text(html)
    expect(html).toContain('aria-label="Datos de la factura"')
    expect(plain).toContain('Vence')
    expect(html).toMatch(/id="[^"]*-due-term"/)
    expect(plain).toContain('Forma de cobro')
    expect(plain).toContain('Se guarda solo mientras escribes')
  })

  it('un cliente sin facturas muestra guiones en facturado y pendiente; con facturas, el cero escrito', () => {
    const html = render('/facturacion/clientes', createElement(PartiesSection))
    expect(html).toContain('text-muted-foreground">—</span>')
    expect(text(html)).toContain('0,00 €')
  })
})

describe('rectificar', () => {
  it('una factura emitida muestra el formulario y la vista previa de la corrección', () => {
    const plain = text(render('/facturacion/facturas/ejemplo-06/rectificar', createElement(RectifyInvoiceSection, { invoiceId: 'ejemplo-06' })))
    expect(plain).toContain('Corregir la factura F-2026-0003')
    expect(plain).toContain('Motivo de la corrección')
    expect(plain).toContain('Emitir corrección')
    expect(plain).toContain('Así quedará la corrección')
  })

  it('un borrador o una corrección no se pueden corregir', () => {
    const draft = text(render('/facturacion/facturas/ejemplo-15/rectificar', createElement(RectifyInvoiceSection, { invoiceId: 'ejemplo-15' })))
    expect(draft).toContain('no se puede corregir')
    const rect = text(render('/facturacion/facturas/ejemplo-r1/rectificar', createElement(RectifyInvoiceSection, { invoiceId: 'ejemplo-r1' })))
    expect(rect).toContain('no se puede corregir')
  })
})

const partyPanel = (party: Party | null, initialTab?: 'datos' | 'facturas') =>
  render('/facturacion/clientes', createElement(Dialog, { open: true }, createElement(PartyPanelContent, { party, onClose: () => {}, onSwap: () => {}, initialTab })))

describe('clientes', () => {
  it('el directorio lista los clientes con enlace a su panel, buscador y botón para crear', () => {
    const html = render('/facturacion/clientes', createElement(PartiesSection))
    expect(text(html)).toContain('Hotel Costa Teguise S.L.')
    expect(text(html)).toContain('Clínica Dental Sonrisa S.L.')
    expect(text(html)).toContain('Última factura')
    expect(html).toContain('href="/facturacion/clientes?cliente=nuevo"')
    expect(html).toMatch(/href="\/facturacion\/clientes\?cliente=tercero-\d+"/)
    expect(html).toContain('placeholder="Nombre, NIF o ciudad"')
  })

  it('un único directorio de clientes, sin proveedores ni columnas de recibido', () => {
    const plain = text(render('/facturacion/clientes', createElement(PartiesSection)))
    expect(plain).toContain('Facturado')
    expect(plain).not.toContain('Recibido')
    expect(plain).not.toContain('Proveedores')
    // Una vez en la tabla (desde md) y otra en la tarjeta (móvil): nunca duplicado dentro de un mismo diseño.
    expect((plain.match(/Hotel Costa Teguise S\.L\./g) ?? []).length).toBe(2)
  })

  it('el alta de cliente no sugiere nada con el formulario vacío ni ofrece eliminar', () => {
    const plain = text(partyPanel(null))
    expect(plain).toContain('Nuevo cliente')
    expect(plain).not.toContain('Puede que ya exista')
    expect(plain).not.toContain('Eliminar')
  })

  it('el panel de un cliente con facturas: cifras, lo que llevan sus facturas, nueva factura y eliminar bloqueado', () => {
    const party = SAMPLE_PARTIES.find((candidate) => SAMPLE_INVOICES.some((invoice) => invoice.counterpartyTaxId === candidate.taxId))!
    const html = partyPanel(party)
    const plain = text(html)
    expect(plain).toContain(party.name)
    expect(plain).toContain('Sus facturas llevan')
    expect(plain).toContain('Última factura')
    expect(plain).toContain('no afectan a las facturas ya emitidas')
    expect(html).toContain(`href="/facturacion/facturas/nueva?cliente=${party.id}"`)
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*title="No se puede eliminar: tiene facturas."/)
    expect(html).toMatch(/role="tab"[^>]*>Facturas \(\d+\)</)
  })

  it('la pestaña de facturas del cliente abre las emitidas en su panel del inicio', () => {
    const party = SAMPLE_PARTIES.find((candidate) => SAMPLE_INVOICES.some((invoice) => invoice.counterpartyTaxId === candidate.taxId && invoice.status === 'definitiva'))!
    const html = partyPanel(party, 'facturas')
    expect(html).toMatch(/href="\/facturacion\?factura=ejemplo-[\w-]+"/)
  })
})

describe('datos fiscales y panel', () => {
  const ODOO_ISSUER: Issuer = {
    name: 'Mar Betancor Díaz',
    taxId: '12345678Z',
    address: 'Calle Real, 5',
    postalCode: '35500',
    city: 'Arrecife',
    province: 'Las Palmas',
    email: 'mar@example.com',
    phone: '',
  }

  it('Facturación ya no tiene pantalla de datos fiscales: son los del perfil', () => {
    const shell = render('/facturacion/panel', createElement(PanelSection))
    expect(shell).not.toContain('/facturacion/configuracion')
    expect(text(render('/facturacion/panel', createElement(PanelSection), '', ODOO_ISSUER))).not.toContain('Guardar datos fiscales')
  })

  it('si faltan datos fiscales del emisor, el panel manda al perfil a completarlos', () => {
    const html = render('/facturacion/panel', createElement(PanelSection), '', { ...ODOO_ISSUER, address: '' })
    expect(text(html)).toContain('Faltan datos fiscales del emisor')
    expect(html).toContain('href="/perfil"')
  })

  it('el panel incluye la revisión de las facturas y avisa de lo que no incluye', () => {
    const plain = text(render('/facturacion/panel', createElement(PanelSection)))
    expect(plain).toContain('Revisión de tus facturas')
    expect(plain).toContain('Numeración correlativa, sin saltos ni repetidos')
    expect(plain).toContain('Datos fiscales del emisor completos')
    expect(plain).toContain('1 corrección')
    expect(plain).toContain('1 borrador pendiente de emitir')
    expect(plain).toContain('No incluye Veri*factu')
  })

  it('el panel abre con lo pendiente de cobro y las vencidas, junto a la revisión, antes que el gráfico', () => {
    const plain = text(render('/facturacion/panel', createElement(PanelSection)))
    expect(plain.indexOf('Pendiente de cobro')).toBeGreaterThanOrEqual(0)
    expect(plain.indexOf('Facturas vencidas')).toBeGreaterThan(plain.indexOf('Pendiente de cobro'))
    expect(plain.indexOf('Revisión de tus facturas')).toBeGreaterThan(plain.indexOf('Pendiente de cobro'))
    expect(plain.indexOf('Facturado por mes')).toBeGreaterThan(plain.indexOf('Revisión de tus facturas'))
  })

  it('la revisión de las facturas se despliega sola si hay algo que atender y se pliega si todo está bien', () => {
    const html = render('/facturacion/panel', createElement(PanelSection))
    expect(html).toMatch(/<details[^>]*open[^>]*>/)
    expect(text(html)).toContain('Hay algo que revisar')
  })

  it('el panel no tiene panel de proveedores', () => {
    const plain = text(render('/facturacion/panel', createElement(PanelSection)))
    expect(plain).not.toContain('Pendiente de pago')
    expect(plain).not.toContain('Principales proveedores')
  })
})

describe('estados vacíos y carga', () => {
  const tab = (invoices: typeof SAMPLE_INVOICES, all: typeof SAMPLE_INVOICES) =>
    text(render('/facturacion/facturas', createElement(InvoicesTab, { invoices: [...invoices], allInvoices: [...all], today: '2026-10-16' })))

  it('sin facturas en el periodo pero con facturas en otros, lo dice y apunta a cambiar el periodo', () => {
    const plain = tab([], SAMPLE_INVOICES)
    expect(plain).toContain('Todavía no hay facturas en este periodo')
    expect(plain).toContain('Tienes facturas en otros periodos')
    expect(plain).toContain('Nueva factura')
  })

  it('sin ninguna factura no habla de otros periodos', () => {
    const plain = tab([], [])
    expect(plain).toContain('Todavía no hay facturas en este periodo')
    expect(plain).not.toContain('otros periodos')
  })

  it('hasta que el navegador carga sus datos se ve un esqueleto, no los de ejemplo ni el contenido', () => {
    nav.pathname = '/facturacion/panel'
    const html = renderToString(
      createElement(TooltipProvider, null, createElement(FacturacionShell, null, createElement('p', null, 'CONTENIDO DE LA PANTALLA')))
    )
    expect(html).not.toContain('CONTENIDO DE LA PANTALLA')
    expect(text(html)).toContain('Vista de prueba en tu ordenador')
  })
})

describe('inicio: el libro de facturas', () => {
  const home = (search = '') => render('/facturacion', createElement(LedgerHome), search)
  const pressed = (html: string) =>
    [...html.matchAll(/<button[^>]*aria-pressed="true"[^>]*>(.*?)<\/button>/g)].map((match) => text(match[1]).trim())

  const summaryHtml = (html: string) => html.slice(html.indexOf('id="facturas-resumen"'), html.indexOf('id="facturas-lista"'))
  const summaryOf = (html: string) => text(summaryHtml(html))

  it('sin filtro, «Resumen» general y el chip «Todas»; solo los chips filtran', () => {
    const html = home()
    const summary = summaryOf(html)
    expect(summary).toContain('Resumen')
    for (const label of ['Pendiente', 'Vencido', 'Borradores', 'Octubre']) expect(summary).toContain(label)
    expect(summary).toContain('4.188,50 €')
    expect(summary).toContain('3.546,50 €')
    expect(summary).toContain('−78 % vs sep')
    expect(pressed(html)).toEqual(['Todas ( 8 )'])
    expect(html).toContain('aria-label="Filtrar facturas"')
    // Las tarjetas solo informan: ningún botón en la franja.
    expect(summaryHtml(html)).not.toContain('<button')
  })

  it('cada chip cambia la franja por el detalle de su vista, con el total primero', () => {
    const pendientes = summaryOf(home('ver=pendientes'))
    expect(pendientes).toContain('Resumen · Pendientes')
    for (const label of ['Total pendiente', 'Vence en 7 días', 'Quien más debe', 'Próximo vencimiento']) expect(pendientes).toContain(label)
    expect(pendientes.indexOf('Total pendiente')).toBeLessThan(pendientes.indexOf('Vence en 7 días'))

    const vencidas = summaryOf(home('ver=vencidas'))
    for (const label of ['Total vencido', 'La más antigua', 'Retraso medio']) expect(vencidas).toContain(label)
    expect(vencidas).toContain('3.546,50 €')

    const borradores = summaryOf(home('ver=borradores'))
    for (const label of ['Importe en borradores', 'Incompletos', 'El más antiguo']) expect(borradores).toContain(label)

    const mes = summaryOf(home('ver=mes'))
    for (const label of ['Facturado en octubre', 'Cobrado este mes', 'Facturas emitidas', 'IVA/IGIC repercutido', 'IRPF retenido']) {
      expect(mes).toContain(label)
    }
  })

  it('solo en «Este mes» aparece el gráfico del año, interactivo y con vista de tabla', () => {
    const mes = home('ver=mes')
    expect(text(mes)).toContain('Facturado por mes')
    expect(text(mes)).toContain('Ver como tabla')
    expect(mes).toContain('aria-label="Octubre: Facturado')
    for (const view of ['', 'ver=pendientes', 'ver=vencidas', 'ver=borradores']) {
      expect(text(home(view)), view).not.toContain('Facturado por mes')
    }
  })

  it('siempre cuatro tarjetas del mismo alto, y un único aviso para lectores de pantalla', () => {
    for (const view of ['', 'ver=pendientes', 'ver=vencidas', 'ver=borradores', 'ver=mes']) {
      const html = home(view)
      expect(html.match(/h-\[6\.5rem\]/g), view).toHaveLength(4)
      expect(html.match(/aria-live="polite"/g), view).toHaveLength(1)
    }
  })

  it('dos tarjetas, la franja y la lista: no una tarjeta por cifra', () => {
    const html = home()
    expect(html.match(/rounded-xl border/g)).toHaveLength(2)
    expect(html).toContain('Facturado cada mes de 2026')
  })

  it('primero el borrador (al editor) y luego las emitidas (a su panel), de la más reciente a la más antigua', () => {
    const html = home()
    expect(html).toContain('href="/facturacion/facturas/ejemplo-15/editar"')
    // Una emitida se abre en el panel lateral, sin salir de la lista y conservando el filtro.
    expect(html).toContain('href="/facturacion?factura=ejemplo-14"')
    expect(home('ver=vencidas')).toContain('href="/facturacion?ver=vencidas&amp;factura=ejemplo-11"')
    const plain = text(html)
    expect(plain.indexOf('F-2026-0006')).toBeLessThan(plain.indexOf('F-2026-0001'))
    expect(plain.indexOf('Borrador')).toBeLessThan(plain.indexOf('F-2026-0006'))
  })

  it('cada fila dice su estado de cobro con los días', () => {
    const plain = text(home())
    expect(plain).toMatch(/Vencida · \d+ días/)
    expect(plain).toContain('Cobrada')
    expect(plain).toContain('Corrección')
  })

  it('?ver=vencidas marca su chip y deja solo las vencidas', () => {
    const html = home('ver=vencidas')
    expect(pressed(html)).toEqual(['Vencidas ( 2 )'])
    const plain = text(html)
    expect(plain).toContain('F-2026-0005')
    expect(plain).toContain('F-2026-0004')
    expect(plain).not.toContain('F-2026-0006')
  })

  it('un filtro desconocido en la URL se ignora: se ven todas', () => {
    const html = home('ver=lo-que-sea')
    expect(pressed(html)).toEqual(['Todas ( 8 )'])
    expect(text(html)).toContain('F-2026-0006')
  })
})

describe('cabecera de Facturación', () => {
  const current = (html: string) => [...html.matchAll(/<a[^>]*aria-current="page"[^>]*>/g)].map((match) => match[0].match(/href="([^"]+)"/)?.[1])

  it('pestañas Facturas, Clientes y Productos; Facturas marcada en el inicio y en una ficha', () => {
    for (const path of ['/facturacion', '/facturacion/facturas/ejemplo-01']) {
      const html = render(path, createElement(FacturacionTabs))
      expect(html, path).toContain('aria-label="Secciones de facturación"')
      expect(current(html), path).toEqual(['/facturacion'])
      expect(html, path).toContain('href="/facturacion/clientes"')
      expect(html, path).toContain('href="/facturacion/productos"')
    }
    expect(current(render('/facturacion/clientes/nuevo', createElement(FacturacionTabs)))).toEqual(['/facturacion/clientes'])
  })

  it('acciones del inicio: nueva factura y duplicar una reciente', () => {
    const html = render('/facturacion', createElement(LedgerActions))
    expect(html).toContain('href="/facturacion/facturas/nueva"')
    expect(text(html)).toContain('Nueva factura')
    expect(text(html)).toContain('Duplicar una reciente')
  })
})

describe('panel lateral de una factura', () => {
  const invoice = (id: string) => SAMPLE_INVOICES.find((candidate) => candidate.id === id)!
  const panel = (id: string, initialTab?: 'documento' | 'historial' | 'registro') =>
    render(
      '/facturacion',
      createElement(Dialog, { open: true }, createElement(InvoicePanelContent, { invoice: invoice(id), onOpenInvoice: () => {}, initialTab }))
    )

  it('una emitida sin cobrar: su número, cobrarla y corregirla, y el documento con el candado', () => {
    const html = panel('ejemplo-14')
    const plain = text(html)
    expect(plain).toContain('F-2026-0006')
    expect(plain).toContain('Marcar como cobrada')
    expect(plain).toContain('Corregir')
    expect(plain).toContain('Emitida: no se puede modificar')
    expect(html).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>Documento</)
    expect(html).toContain('href="/facturacion/facturas/ejemplo-14"')
  })

  it('un borrador: editarlo, sin cobrar ni corregir', () => {
    const html = panel('ejemplo-15')
    const plain = text(html)
    expect(html).toContain('href="/facturacion/facturas/ejemplo-15/editar"')
    expect(plain).toContain('Editar borrador')
    expect(plain).not.toContain('Marcar como cobrada')
    expect(html).not.toMatch(/>\s*Corregir\s*</)
  })

  it('una ya cobrada no ofrece cobrarla otra vez; una corrección no se cobra ni se vuelve a corregir', () => {
    expect(text(panel('ejemplo-06'))).not.toContain('Marcar como cobrada')
    const rect = panel('ejemplo-r1')
    expect(text(rect)).not.toContain('Marcar como cobrada')
    expect(rect).not.toMatch(/>\s*Corregir\s*</)
  })

  it('la corrección enlaza a la factura que corrige, y esta a su corrección con el importe vigente', () => {
    expect(text(panel('ejemplo-r1'))).toContain('Corrige la factura F-2026-0002')
    const original = text(panel('ejemplo-02'))
    expect(original).toContain('Corregida por')
    expect(original).toContain('R-2026-0001')
    expect(original).toContain('Importe vigente tras corregir')
  })

  it('registro: tipo de factura, NIF del emisor, encadenado y la huella reservada para Veri*factu', () => {
    const plain = text(panel('ejemplo-r1', 'registro'))
    expect(plain).toContain('R4 · Rectificativa por otras causas')
    expect(plain).toContain('NIF del emisor')
    // La corrección se encadena al registro anterior del mismo emisor: el de F-2026-0002.
    expect(plain).toContain('Encadenado a F-2026-0002')
    expect(plain).toContain('Se calculará al activar Veri*factu')
    expect(text(panel('ejemplo-01', 'registro'))).toContain('Primer registro de este emisor')
    expect(text(panel('ejemplo-15', 'registro'))).toContain('Sin registro: se crea al emitir la factura.')
  })

  it('historial: los apuntes de esa factura', () => {
    expect(text(panel('ejemplo-14', 'historial'))).toContain('Apuntes automáticos que no se pueden editar ni borrar.')
  })
})
