import { addDaysIso, localIsoDate } from '@/src/modules/facturacion/domain/dates'
import { DEFAULT_PAYMENT_TERM_DAYS } from '@/src/modules/facturacion/domain/payment-status'
import { computeInvoiceAmounts } from '@/src/modules/facturacion/domain/compute-invoice'
import { isValidTaxId, normalizeTaxId } from '@/src/modules/facturacion/domain/tax-id'
import { DEFAULT_CATEGORY_ID, getCategory } from '@/src/modules/facturacion/domain/categories'
import { parseAmountToCents } from '@/src/modules/facturacion/domain/money'
import {
  linesFromLegacy,
  MAX_INVOICE_LINES,
  MAX_LINE_DESCRIPTION_LENGTH,
  parseQuantity,
  formatQuantity,
  summarizeLines,
  sumLinesCents,
} from '@/src/modules/facturacion/domain/invoice-lines'
import { isValidIsoDate } from '@/lib/validation'
import { formatPartyAddress, type Party } from '@/src/modules/facturacion/domain/party-directory'
import { resolveTax, issuerTaxProfile } from '@/src/modules/facturacion/domain/tax-rules'
import type { ClientKind, Territory } from '@/src/modules/facturacion/domain/tax-profile'
import type { Issuer } from '@/src/modules/facturacion/domain/issuer'
import {
  DEFAULT_PAYMENT_METHOD,
  PAYMENT_METHODS,
  type Invoice,
  type InvoiceDraft,
  type InvoiceLine,
  type InvoiceReviewStatus,
  type InvoiceSource,
  type PaymentMethod,
} from '@/src/modules/facturacion/domain/types'

/** Una línea del formulario: todo texto, tal como lo escribe la persona. */
export type InvoiceFormLine = {
  id: string
  /** Producto del catálogo del que partió la línea (solo informativo; la línea guarda sus propios datos). */
  productId: string
  description: string
  /** Cantidad, p. ej. «2» o «1,5». */
  quantity: string
  /** Precio unitario en euros, p. ej. «1.234,56». */
  unitPrice: string
}

export type InvoiceLineErrorKey = 'descriptionRequired' | 'descriptionTooLong' | 'quantityInvalid' | 'priceInvalid' | 'priceTooLarge'

/** Valores del formulario de factura: todo texto, tal como lo escribe la persona. */
export type InvoiceFormValues = {
  issueDate: string
  /** Obligatorio si la fecha es anterior a hoy. */
  dateReason: string
  /** Fecha de la operación si es distinta de la de la factura; vacía si coinciden. */
  operationDate: string
  /** Vacío: se usa el plazo por defecto (30 días). */
  dueDate: string
  counterpartyName: string
  counterpartyTaxId: string
  counterpartyAddress: string
  counterpartyTerritory: Territory
  counterpartyKind: ClientKind
  lines: InvoiceFormLine[]
  categoryId: string
  paymentMethod: PaymentMethod
  paymentDate: string
  review: InvoiceReviewStatus
}

/** Límites razonables: evitan importes que desbordan la pantalla y textos que rompen la factura. */
const MAX_BASE_CENTS = 999_999_999
const MAX_NAME_LENGTH = 120
const MAX_ADDRESS_LENGTH = 200
const MAX_REASON_LENGTH = 300
const MAX_UNIT_PRICE_CENTS = 999_999_999

export type InvoiceFormErrorKey =
  | 'issueDateInvalid'
  | 'dateReasonRequired'
  | 'operationDateInvalid'
  | 'dueDateInvalid'
  | 'dueBeforeIssue'
  | 'counterpartyRequired'
  | 'taxIdInvalid'
  | 'linesRequired'
  | 'tooManyLines'
  | 'linesInvalid'
  | 'baseTooLarge'
  | 'tooLong'
  | 'paymentDateInvalid'
  | 'paymentBeforeIssue'

let lineCounter = 0

/** Identificador de línea nuevo; basta con que no se repita dentro de la factura. */
export function newFormLineId(): string {
  lineCounter += 1
  return `linea-${Date.now().toString(36)}-${lineCounter}`
}

export function emptyFormLine(): InvoiceFormLine {
  return { id: newFormLineId(), productId: '', description: '', quantity: '1', unitPrice: '' }
}

export function emptyInvoiceForm(): InvoiceFormValues {
  return {
    issueDate: localIsoDate(),
    dateReason: '',
    operationDate: '',
    dueDate: '',
    counterpartyName: '',
    counterpartyTaxId: '',
    counterpartyAddress: '',
    counterpartyTerritory: 'canarias',
    counterpartyKind: 'empresa',
    lines: [emptyFormLine()],
    categoryId: DEFAULT_CATEGORY_ID,
    paymentMethod: DEFAULT_PAYMENT_METHOD,
    paymentDate: '',
    review: 'pendiente',
  }
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',')
}

export function formFromInvoice(invoice: Invoice): InvoiceFormValues {
  return {
    issueDate: invoice.issueDate,
    dateReason: invoice.dateReason,
    operationDate: invoice.operationDate,
    dueDate: invoice.dueDate,
    counterpartyName: invoice.counterpartyName,
    counterpartyTaxId: invoice.counterpartyTaxId,
    counterpartyAddress: invoice.counterpartyAddress,
    counterpartyTerritory: invoice.counterpartyTerritory,
    counterpartyKind: invoice.counterpartyKind,
    lines: (invoice.lines.length > 0 ? invoice.lines : linesFromLegacy(invoice)).map((line) => ({
      id: line.id,
      productId: '',
      description: line.description,
      quantity: formatQuantity(line.quantity),
      unitPrice: centsToInput(line.unitPriceCents),
    })),
    categoryId: invoice.categoryId,
    paymentMethod: invoice.paymentMethod,
    paymentDate: invoice.paymentDate ?? '',
    review: invoice.review,
  }
}

/** Una línea sin concepto ni precio no cuenta: es la fila vacía que el editor deja para seguir escribiendo. */
export function isBlankLine(line: Pick<InvoiceFormLine, 'description' | 'unitPrice'>): boolean {
  return !line.description.trim() && !line.unitPrice.trim()
}

function writtenLines<T extends Pick<InvoiceFormLine, 'description' | 'unitPrice'>>(lines: readonly T[]): T[] {
  return lines.filter((line) => !isBlankLine(line))
}

/** Sin cliente y sin nada escrito en las líneas: no hay nada que guardar. */
export function isBlankForm(values: Pick<InvoiceFormValues, 'counterpartyName' | 'lines'>): boolean {
  return !values.counterpartyName.trim() && writtenLines(values.lines).length === 0
}

/**
 * Errores de las líneas de un borrador: solo lo escrito mal. Un concepto o un precio que
 * faltan son huecos que se completan antes de emitir, no errores.
 */
export function validateDraftLines(
  lines: readonly InvoiceFormLine[]
): Record<string, Partial<Record<'description' | 'quantity' | 'unitPrice', InvoiceLineErrorKey>>> {
  const errors: Record<string, Partial<Record<'description' | 'quantity' | 'unitPrice', InvoiceLineErrorKey>>> = {}
  for (const line of writtenLines(lines)) {
    const found: Partial<Record<'description' | 'quantity' | 'unitPrice', InvoiceLineErrorKey>> = {}
    if (line.description.trim().length > MAX_LINE_DESCRIPTION_LENGTH) found.description = 'descriptionTooLong'
    if (parseQuantity(line.quantity) === null) found.quantity = 'quantityInvalid'
    if (line.unitPrice.trim()) {
      const price = parseAmountToCents(line.unitPrice)
      if (price === null || price < 0) found.unitPrice = 'priceInvalid'
      else if (price > MAX_UNIT_PRICE_CENTS) found.unitPrice = 'priceTooLarge'
    }
    if (Object.keys(found).length > 0) errors[line.id] = found
  }
  return errors
}

/** Errores por campo de cada línea, por id de línea; vacío si todas son correctas. */
export function validateFormLines(
  lines: readonly InvoiceFormLine[]
): Record<string, Partial<Record<'description' | 'quantity' | 'unitPrice', InvoiceLineErrorKey>>> {
  const errors: Record<string, Partial<Record<'description' | 'quantity' | 'unitPrice', InvoiceLineErrorKey>>> = {}
  for (const line of lines) {
    const found: Partial<Record<'description' | 'quantity' | 'unitPrice', InvoiceLineErrorKey>> = {}
    if (!line.description.trim()) found.description = 'descriptionRequired'
    else if (line.description.trim().length > MAX_LINE_DESCRIPTION_LENGTH) found.description = 'descriptionTooLong'
    if (parseQuantity(line.quantity) === null) found.quantity = 'quantityInvalid'
    const price = parseAmountToCents(line.unitPrice)
    if (price === null || price <= 0) found.unitPrice = 'priceInvalid'
    else if (price > MAX_UNIT_PRICE_CENTS) found.unitPrice = 'priceTooLarge'
    if (Object.keys(found).length > 0) errors[line.id] = found
  }
  return errors
}

/** Las líneas del formulario ya validadas, con números; las que no se pueden leer cuentan como cero. */
function parsedLines(lines: readonly InvoiceFormLine[]): InvoiceLine[] {
  return lines.map((line) => ({
    id: line.id,
    description: line.description.trim(),
    quantity: parseQuantity(line.quantity) ?? 0,
    unitPriceCents: parseAmountToCents(line.unitPrice) ?? 0,
  }))
}

/** Base imponible de lo escrito en el formulario (para ver los totales al momento). */
export function formLinesBaseCents(lines: readonly InvoiceFormLine[]): number {
  return Math.max(sumLinesCents(parsedLines(lines)), 0)
}

export function validateInvoiceForm(
  values: InvoiceFormValues,
  today: string = localIsoDate()
): Partial<Record<keyof InvoiceFormValues, InvoiceFormErrorKey>> {
  const errors: Partial<Record<keyof InvoiceFormValues, InvoiceFormErrorKey>> = {}

  // El número lo asigna la aplicación al expedir la factura.
  if (!isValidIsoDate(values.issueDate)) errors.issueDate = 'issueDateInvalid'
  else if (values.issueDate < today && !values.dateReason.trim()) errors.dateReason = 'dateReasonRequired'
  if (values.dateReason.trim().length > MAX_REASON_LENGTH) errors.dateReason = 'tooLong'
  if (values.operationDate && !isValidIsoDate(values.operationDate)) errors.operationDate = 'operationDateInvalid'
  if (values.dueDate) {
    if (!isValidIsoDate(values.dueDate)) errors.dueDate = 'dueDateInvalid'
    else if (!errors.issueDate && values.dueDate < values.issueDate) errors.dueDate = 'dueBeforeIssue'
  }
  if (!values.counterpartyName.trim()) errors.counterpartyName = 'counterpartyRequired'
  else if (values.counterpartyName.trim().length > MAX_NAME_LENGTH) errors.counterpartyName = 'tooLong'
  if (values.counterpartyAddress.trim().length > MAX_ADDRESS_LENGTH) errors.counterpartyAddress = 'tooLong'
  // En un borrador el NIF puede esperar a la expedición, pero si se escribe debe ser válido.
  if (values.counterpartyTaxId.trim() && !isValidTaxId(values.counterpartyTaxId)) errors.counterpartyTaxId = 'taxIdInvalid'

  const lines = writtenLines(values.lines)
  if (lines.length === 0) errors.lines = 'linesRequired'
  else if (lines.length > MAX_INVOICE_LINES) errors.lines = 'tooManyLines'
  else if (Object.keys(validateFormLines(lines)).length > 0) errors.lines = 'linesInvalid'
  else if (sumLinesCents(parsedLines(lines)) > MAX_BASE_CENTS) errors.lines = 'baseTooLarge'

  if (values.paymentDate) {
    if (!isValidIsoDate(values.paymentDate)) {
      errors.paymentDate = 'paymentDateInvalid'
    } else if (!errors.issueDate && values.paymentDate < values.issueDate) {
      errors.paymentDate = 'paymentBeforeIssue'
    }
  }

  return errors
}

/**
 * Lo que impide guardar un borrador: solo lo escrito mal. A diferencia de `validateInvoiceForm`,
 * admite que falten el cliente, el motivo de una fecha pasada o el precio de una línea: el
 * borrador se guarda mientras se escribe y lo que falte se pide al emitir.
 */
export function validateDraftForm(
  values: InvoiceFormValues,
  today: string = localIsoDate()
): Partial<Record<keyof InvoiceFormValues, InvoiceFormErrorKey>> {
  const errors = validateInvoiceForm(values, today)
  if (errors.counterpartyName === 'counterpartyRequired') delete errors.counterpartyName
  if (errors.dateReason === 'dateReasonRequired') delete errors.dateReason
  delete errors.lines

  const lines = writtenLines(values.lines)
  if (lines.length > MAX_INVOICE_LINES) errors.lines = 'tooManyLines'
  else if (Object.keys(validateDraftLines(lines)).length > 0) errors.lines = 'linesInvalid'
  else if (sumLinesCents(parsedLines(lines)) > MAX_BASE_CENTS) errors.lines = 'baseTooLarge'
  return errors
}

/** Construye el borrador a guardar (sin las líneas en blanco); el formulario debe haber pasado la validación. */
export function draftFromForm(values: InvoiceFormValues, issuer: Issuer, source: InvoiceSource = 'manual'): InvoiceDraft {
  const lines = parsedLines(writtenLines(values.lines))
  const baseCents = sumLinesCents(lines)
  const category = getCategory(values.categoryId)
  const tax = resolveTax(issuerTaxProfile(issuer), { territory: values.counterpartyTerritory, kind: values.counterpartyKind })

  return {
    invoiceNumber: '',
    status: 'borrador',
    kind: 'ordinaria',
    series: '',
    sequence: null,
    issueDate: values.issueDate,
    dateReason: values.issueDate < localIsoDate() ? values.dateReason.trim() : '',
    operationDate: values.operationDate && values.operationDate !== values.issueDate ? values.operationDate : '',
    dueDate: values.dueDate || addDaysIso(values.issueDate, DEFAULT_PAYMENT_TERM_DAYS),
    counterpartyName: values.counterpartyName.trim(),
    counterpartyTaxId: normalizeTaxId(values.counterpartyTaxId),
    counterpartyAddress: values.counterpartyAddress.trim(),
    counterpartyTerritory: values.counterpartyTerritory,
    counterpartyKind: values.counterpartyKind,
    concept: summarizeLines(lines),
    lines,
    categoryId: category.id,
    regime: tax.regime,
    ...computeInvoiceAmounts(baseCents, tax.taxRate, tax.withholdingRate),
    taxNote: tax.note,
    paymentMethod: PAYMENT_METHODS.includes(values.paymentMethod) ? values.paymentMethod : DEFAULT_PAYMENT_METHOD,
    paymentDate: values.paymentDate || null,
    review: values.review,
    rectifies: null,
    rectificationReason: '',
    rectificationCode: null,
    issuedAt: null,
    issuer: null,
    source,
  }
}

/** Plazos de pago que ofrece el editor, en días desde la fecha de la factura. */
export const DUE_TERMS = [0, 15, 30, 45, 60, 90] as const

/** El plazo que corresponde al vencimiento escrito, o `'otra'` si no es ninguno; sin vencimiento, el de por defecto. */
export function dueTermOf(values: Pick<InvoiceFormValues, 'issueDate' | 'dueDate'>): number | 'otra' {
  if (!values.dueDate) return DEFAULT_PAYMENT_TERM_DAYS
  if (!isValidIsoDate(values.issueDate) || !isValidIsoDate(values.dueDate)) return 'otra'
  return DUE_TERMS.find((days) => addDaysIso(values.issueDate, days) === values.dueDate) ?? 'otra'
}

/** Cambia la fecha de la factura y, si el vencimiento seguía un plazo, lo mueve con ella. */
export function withIssueDate<T extends Pick<InvoiceFormValues, 'issueDate' | 'dueDate'>>(values: T, issueDate: string): T {
  const term = dueTermOf(values)
  const keepsTerm = values.dueDate !== '' && term !== 'otra' && isValidIsoDate(issueDate)
  return { ...values, issueDate, dueDate: keepsTerm ? addDaysIso(issueDate, term) : values.dueDate }
}

/** Las líneas con una fila en blanco al final, para seguir escribiendo sin pulsar «Añadir línea». */
export function withTrailingBlank(lines: readonly InvoiceFormLine[]): InvoiceFormLine[] {
  const last = lines.at(-1)
  if (last && isBlankLine(last)) return [...lines]
  if (lines.length >= MAX_INVOICE_LINES) return [...lines]
  return [...lines, emptyFormLine()]
}

/**
 * Pone un cliente del directorio en la factura: sus datos, su perfil fiscal y su plazo de pago
 * (salvo que el vencimiento ya se haya puesto a mano).
 */
export function withParty(values: InvoiceFormValues, party: Party): InvoiceFormValues {
  return {
    ...values,
    counterpartyName: party.name,
    counterpartyTaxId: party.taxId,
    counterpartyAddress: formatPartyAddress(party),
    counterpartyTerritory: party.territory,
    counterpartyKind: party.kind,
    dueDate: dueTermOf(values) === 'otra' ? values.dueDate : addDaysIso(values.issueDate, party.paymentTermDays),
  }
}
