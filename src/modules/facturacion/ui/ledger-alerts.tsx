'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { CircleAlert } from 'lucide-react'

import { facturacion } from '@/content/facturacion'
import { isIssuerComplete } from '@/src/modules/facturacion/domain/issuer'
import { verifyNumbering, type NumberingIssue } from '@/src/modules/facturacion/domain/numbering'
import { useFacturacion } from '@/src/modules/facturacion/ui/facturacion-provider'

/** Los datos fiscales del emisor son los del perfil: ahí se completan. */
const PROFILE_HREF = '/perfil'
const copy = facturacion.compliance

function describeIssue(issue: NumberingIssue): string {
  if (issue.kind === 'gap') return copy.numberingIssue.gap(issue.series, issue.year, issue.missing)
  if (issue.kind === 'duplicate') return copy.numberingIssue.duplicate(issue.series, issue.year, issue.sequence)
  if (issue.kind === 'format') return copy.numberingIssue.format(issue.invoiceNumber)
  return copy.numberingIssue.chronology(issue.invoiceNumber)
}

/**
 * Avisos de la normativa en el inicio, solo cuando hay algo que arreglar: datos del emisor
 * incompletos (no se puede emitir) o saltos y repetidos en la numeración. Con todo en orden, nada.
 */
export function LedgerAlerts() {
  const { allInvoices, issuer } = useFacturacion()
  const issues = useMemo(() => verifyNumbering(allInvoices), [allInvoices])
  const issuerOk = isIssuerComplete(issuer)
  if (issuerOk && issues.length === 0) return null

  return (
    <div role="alert" className="flex flex-col gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
      {!issuerOk ? (
        <p className="flex flex-wrap items-start gap-x-3 gap-y-1">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          <span className="min-w-0 flex-1 text-foreground">{copy.issuerMissing}</span>
          <Link href={PROFILE_HREF} className="font-medium text-foreground underline underline-offset-4">
            {copy.fix}
          </Link>
        </p>
      ) : null}
      {issues.length > 0 ? (
        <div className="flex items-start gap-3">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          <div className="min-w-0">
            <p className="text-foreground">{copy.numbering(issues.length)}</p>
            <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">
              {issues.map((issue) => (
                <li key={describeIssue(issue)}>{describeIssue(issue)}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  )
}
