'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { Plus } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { facturacion } from '@/content/facturacion'
import { formatIsoDateEs } from '@/lib/format/date'
import { formatCents } from '@/src/modules/facturacion/domain/money'
import { filterParties, formatPartyAddress, partiesWithStats } from '@/src/modules/facturacion/domain/party-directory'
import { BookTable } from '@/src/modules/facturacion/ui/book-table'
import { useFacturacion } from '@/src/modules/facturacion/ui/facturacion-provider'
import { InvoiceLink } from '@/src/modules/facturacion/ui/invoice-link'
import { ListSearch, NoMatches } from '@/src/modules/facturacion/ui/list-search'
import { NEW_PARTY_ID, PartyPanel } from '@/src/modules/facturacion/ui/party-panel'
import { usePanelParam } from '@/src/modules/facturacion/ui/use-panel-param'

const copy = facturacion.partyPages
const panelCopy = facturacion.partyPanel

/** Sin facturas no hay cifra que dar: un guion gris. */
function Dash() {
  return <span className="text-muted-foreground">—</span>
}

/** Con facturas pero sin nada pendiente, el cero se escribe, atenuado. */
function Zero() {
  return <span className="text-muted-foreground">{formatCents(0)}</span>
}

/** La lista de clientes con buscador; cada uno se abre en su panel lateral (`?cliente=id`). */
export function PartiesTab() {
  const { parties, allInvoices } = useFacturacion()
  const panel = usePanelParam('cliente')
  const [query, setQuery] = useState('')

  const rows = useMemo(() => {
    const sorted = partiesWithStats(parties, allInvoices).sort((a, b) => b.billedCents - a.billedCents || a.name.localeCompare(b.name, 'es'))
    return filterParties(sorted, allInvoices, query)
  }, [parties, allInvoices, query])

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-3xl text-sm text-muted-foreground">{facturacion.parties.description}</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ListSearch label={panelCopy.search} placeholder={panelCopy.searchPlaceholder} value={query} onChange={setQuery} />
        <Button asChild size="sm">
          <Link href={panel.panelHref(NEW_PARTY_ID)} scroll={false}>
            <Plus aria-hidden />
            {copy.newButton}
          </Link>
        </Button>
      </div>

      {query.trim() && rows.length === 0 ? (
        <NoMatches message={panelCopy.noResults} clearLabel={panelCopy.clear} onClear={() => setQuery('')} />
      ) : (
        <BookTable
          caption={facturacion.parties.title}
          emptyMessage={facturacion.parties.empty}
          columns={[
            { key: 'name', label: copy.columns.name },
            { key: 'taxId', label: copy.columns.taxId },
            { key: 'city', label: copy.columns.city },
            { key: 'last', label: facturacion.parties.columns.last },
            { key: 'count', label: copy.columns.invoices, align: 'right' },
            { key: 'billed', label: copy.columns.billed, align: 'right' },
            { key: 'pending', label: copy.columns.pending, align: 'right' },
          ]}
          rows={rows.map((party) => {
            const href = panel.panelHref(party.id)
            return {
              key: party.id,
              href,
              cells: [
                <InvoiceLink key="n" href={href}>
                  {party.name}
                </InvoiceLink>,
                party.taxId,
                party.city || formatPartyAddress(party) || '—',
                party.lastIssueDate ? formatIsoDateEs(party.lastIssueDate) : <Dash key="l" />,
                party.invoiceCount,
                party.invoiceCount === 0 ? <Dash key="b" /> : formatCents(party.billedCents),
                party.invoiceCount === 0 ? <Dash key="p" /> : party.pendingCents ? formatCents(party.pendingCents) : <Zero key="p" />,
              ],
              mobile: (
                <>
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0 font-medium text-foreground [overflow-wrap:anywhere]">{party.name}</span>
                    <span className="shrink-0 font-medium tabular-nums text-foreground">
                      {party.billedCents ? formatCents(party.billedCents) : '—'}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">{[party.taxId, party.city].filter(Boolean).join(' · ')}</span>
                  <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    <span>
                      {copy.columns.invoices}: {party.invoiceCount}
                    </span>
                    {party.pendingCents ? (
                      <span>
                        {copy.columns.pending}: <span className="font-medium tabular-nums text-foreground">{formatCents(party.pendingCents)}</span>
                      </span>
                    ) : null}
                  </span>
                </>
              ),
            }
          })}
        />
      )}

      <PartyPanel partyId={panel.openId} onClose={panel.close} onSwap={panel.swap} />
    </div>
  )
}
