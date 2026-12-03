/**
 * Motivo legal de una factura rectificativa (art. 80 de la Ley del IVA y art. 15 del
 * Reglamento de facturación). Es también el tipo de factura del registro de facturación:
 * R1 a R4. R5 (rectificativa de una simplificada) queda reservado porque aún no se emiten
 * facturas simplificadas.
 */
export type RectificationCode = 'R1' | 'R2' | 'R3' | 'R4'

export const RECTIFICATION_CODES: readonly RectificationCode[] = ['R1', 'R2', 'R3', 'R4']

/** Por defecto: «resto de causas», el caso de un error en los datos o en el importe. */
export const DEFAULT_RECTIFICATION_CODE: RectificationCode = 'R4'

export function isRectificationCode(value: unknown): value is RectificationCode {
  return typeof value === 'string' && (RECTIFICATION_CODES as readonly string[]).includes(value)
}
