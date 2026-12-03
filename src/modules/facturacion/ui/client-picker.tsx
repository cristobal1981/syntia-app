'use client'

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Plus, Search, X } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { facturacion } from '@/content/facturacion'
import { cn } from '@/lib/utils'
import type { Issuer } from '@/src/modules/facturacion/domain/issuer'
import { emptyParty, searchParties, type Party } from '@/src/modules/facturacion/domain/party-directory'
import { normalizeTaxId } from '@/src/modules/facturacion/domain/tax-id'
import { clientKindFromTaxId } from '@/src/modules/facturacion/domain/tax-profile'
import { issuerTaxProfile, resolveTax, type IssuerTaxProfile } from '@/src/modules/facturacion/domain/tax-rules'
import type { Invoice } from '@/src/modules/facturacion/domain/types'
import { localInvoicingRepository } from '@/src/modules/facturacion/infrastructure/local-invoice-store'
import { TramiteDrawerField } from '@/src/modules/tramites/ui/tramite-drawer-field'

const copy = facturacion.sheet.client
const quick = facturacion.page.form.quickParty

const rate = (value: number) => `${String(value).replace('.', ',')} %`

/** «IGIC 7 % · ret. 15 %» o «Sin impuesto»: lo que llevará la factura con ese cliente. */
export function partyTaxSummary(profile: IssuerTaxProfile, party: Pick<Party, 'territory' | 'kind'>): string {
  const tax = resolveTax(profile, party)
  const regime = tax.treatment === 'sujeta' ? `${facturacion.editor.regimes[tax.regime]} ${rate(tax.taxRate)}` : copy.exempt
  return copy.tax(regime, tax.withholdingRate > 0 ? rate(tax.withholdingRate) : null)
}

type ClientPickerProps = {
  parties: readonly Party[]
  invoices: readonly Invoice[]
  issuer: Issuer
  onPick: (party: Party) => void
  onClose: () => void
  /** El cliente resaltado en la lista (ratón o teclado), para enseñar cómo quedarían los totales. */
  onPreview: (party: Party | null) => void
}

/**
 * Elegir el cliente sin salir de la factura: buscador con lista (combobox), recientes sin texto
 * y alta rápida de uno nuevo con el texto escrito como nombre.
 */
export function ClientPicker({ parties, invoices, issuer, onPick, onClose, onPreview }: ClientPickerProps) {
  const baseId = useId()
  const listId = `${baseId}-list`
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [creating, setCreating] = useState<{ name: string; taxId: string; address: string } | null>(null)
  const [errors, setErrors] = useState<Partial<Record<keyof Party, string>>>({})
  const profile = useMemo(() => issuerTaxProfile(issuer), [issuer])

  const results = useMemo(() => searchParties(parties, invoices, query), [parties, invoices, query])
  const highlighted = results[Math.min(active, results.length - 1)] ?? null

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    onPreview(creating ? null : highlighted)
  }, [highlighted, creating, onPreview])

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((current) => Math.min(current + 1, results.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((current) => Math.max(current - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (highlighted) onPick(highlighted)
      else setCreating({ name: query.trim(), taxId: '', address: '' })
    } else if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    }
  }

  async function create() {
    if (!creating) return
    const party: Party = {
      ...emptyParty(),
      id: `tercero-${Date.now().toString(36)}`,
      name: creating.name.trim(),
      taxId: normalizeTaxId(creating.taxId),
      address: creating.address.trim(),
      territory: profile.territory,
      kind: clientKindFromTaxId(creating.taxId),
    }
    const result = await localInvoicingRepository.saveParty(party)
    if (!result.ok) {
      setErrors(Object.fromEntries(Object.entries(result.errors).map(([field, key]) => [field, facturacion.partyPages.errors[key]])))
      return
    }
    toast.success(quick.created)
    onPick(party)
  }

  if (creating) {
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-4 dark:border-border/60">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-foreground">{quick.title}</p>
            <p className="text-xs text-muted-foreground">{quick.hint}</p>
          </div>
          <Button type="button" variant="ghost" size="icon" className="-mt-1 -mr-2" aria-label={copy.close} onClick={onClose}>
            <X aria-hidden />
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <TramiteDrawerField
            id={`${baseId}-name`}
            name="quickName"
            label={quick.name}
            value={creating.name}
            error={errors.name}
            required
            onChange={(name) => setCreating({ ...creating, name })}
          />
          <TramiteDrawerField
            id={`${baseId}-taxid`}
            name="quickTaxId"
            label={quick.taxId}
            value={creating.taxId}
            error={errors.taxId}
            required
            onChange={(taxId) => setCreating({ ...creating, taxId })}
          />
        </div>
        <TramiteDrawerField
          id={`${baseId}-address`}
          name="quickAddress"
          label={quick.address}
          value={creating.address}
          error={errors.address}
          onChange={(address) => setCreating({ ...creating, address })}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setCreating(null)}>
            {quick.cancel}
          </Button>
          <Button type="button" onClick={() => void create()}>
            {quick.save}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-2 shadow-sm dark:border-border/60">
      <div className="flex items-center gap-2 px-2">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <label htmlFor={`${baseId}-input`} className="sr-only">
          {copy.search}
        </label>
        <input
          ref={inputRef}
          id={`${baseId}-input`}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={highlighted ? `${baseId}-option-${highlighted.id}` : undefined}
          autoComplete="off"
          placeholder={copy.searchPlaceholder}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={handleKeyDown}
          className="h-10 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
        <Button type="button" variant="ghost" size="icon" aria-label={copy.close} onClick={onClose}>
          <X aria-hidden />
        </Button>
      </div>

      {query.trim() === '' && results.length > 0 ? <p className="px-3 pt-1 text-xs font-medium text-muted-foreground">{copy.recent}</p> : null}

      <ul id={listId} role="listbox" aria-label={copy.listLabel} className="flex max-h-72 flex-col overflow-y-auto">
        {results.map((party, index) => {
          const selected = highlighted?.id === party.id
          const place = [party.taxId || copy.noTaxId, party.city].filter(Boolean).join(' · ')
          return (
            <li
              key={party.id}
              id={`${baseId}-option-${party.id}`}
              role="option"
              aria-selected={selected}
              onMouseEnter={() => setActive(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onPick(party)}
              className={cn(
                'flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-sm',
                selected ? 'bg-muted text-foreground' : 'text-foreground'
              )}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">{party.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{place}</span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{partyTaxSummary(profile, party)}</span>
            </li>
          )
        })}
      </ul>

      {results.length === 0 ? <p className="px-3 py-2 text-sm text-muted-foreground">{copy.none}</p> : null}

      <div className="border-t border-border pt-2 dark:border-border/60">
        <Button
          type="button"
          variant="ghost"
          className="w-full justify-start"
          onClick={() => setCreating({ name: query.trim(), taxId: '', address: '' })}
        >
          <Plus aria-hidden />
          {copy.create(query)}
        </Button>
      </div>
    </div>
  )
}
