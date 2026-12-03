'use client'

import { useId, useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { FilePlus2 } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { SideDrawer } from '@/components/ui/side-drawer'
import { facturacion } from '@/content/facturacion'
import { formatIsoDateEs } from '@/lib/format/date'
import { formatCents } from '@/src/modules/facturacion/domain/money'
import {
  canDeleteParty,
  emptyParty,
  findSimilarParties,
  invoicesOfParty,
  partiesWithStats,
  suggestedTaxProfile,
  type Party,
} from '@/src/modules/facturacion/domain/party-directory'
import { invoiceEditHref, NEW_INVOICE_HREF } from '@/src/modules/facturacion/domain/sections'
import { normalizeTaxId } from '@/src/modules/facturacion/domain/tax-id'
import { CLIENT_KINDS, TERRITORIES } from '@/src/modules/facturacion/domain/tax-profile'
import { issuerTaxProfile } from '@/src/modules/facturacion/domain/tax-rules'
import type { Invoice } from '@/src/modules/facturacion/domain/types'
import { localInvoicingRepository } from '@/src/modules/facturacion/infrastructure/local-invoice-store'
import { partyTaxSummary } from '@/src/modules/facturacion/ui/client-picker'
import { useFacturacion } from '@/src/modules/facturacion/ui/facturacion-provider'
import { LedgerStatusPill } from '@/src/modules/facturacion/ui/invoice-badges'
import { PanelTabs } from '@/src/modules/facturacion/ui/panel-tabs'
import { PortalConfirmDialog } from '@/src/modules/portal/ui/portal-confirm-dialog'
import { TramiteDrawerField, TramiteDrawerSelect } from '@/src/modules/tramites/ui/tramite-drawer-field'

const copy = facturacion.partyPages
const panel = facturacion.partyPanel
/** Valor de `?cliente=` para dar de alta uno nuevo. */
export const NEW_PARTY_ID = 'nuevo'

const TABS = ['datos', 'facturas'] as const
type Tab = (typeof TABS)[number]

type PartyPanelProps = {
  /** El cliente abierto (`?cliente=`), `'nuevo'` para el alta o `null` con el panel cerrado. */
  partyId: string | null
  onClose: () => void
  /** Abrir otro cliente en el panel sin añadir historial (el recién creado, o uno parecido). */
  onSwap: (partyId: string) => void
}

/** Ficha de un cliente en un panel lateral: sus datos (editables), cifras y facturas. */
export function PartyPanel({ partyId, onClose, onSwap }: PartyPanelProps) {
  const { parties } = useFacturacion()
  const existing = partyId && partyId !== NEW_PARTY_ID ? (parties.find((party) => party.id === partyId) ?? null) : null
  const open = partyId === NEW_PARTY_ID || existing !== null

  return (
    <SideDrawer open={open} onOpenChange={(next) => (next ? undefined : onClose())} size="wide">
      {open ? <PartyPanelContent key={existing?.id ?? NEW_PARTY_ID} party={existing} onClose={onClose} onSwap={onSwap} /> : null}
    </SideDrawer>
  )
}

type PartyPanelContentProps = {
  /** `null`: alta de un cliente nuevo. */
  party: Party | null
  onClose: () => void
  onSwap: (partyId: string) => void
  initialTab?: Tab
}

export function PartyPanelContent({ party, onClose, onSwap, initialTab = 'datos' }: PartyPanelContentProps) {
  const { allInvoices, issuer } = useFacturacion()
  const [tab, setTab] = useState<Tab>(initialTab)
  const invoices = useMemo(() => (party ? invoicesOfParty(party, allInvoices) : []), [party, allInvoices])

  if (!party) {
    return (
      <>
        <header className="border-b border-border px-6 pt-5 pb-4 pr-12 dark:border-border/60">
          <DialogTitle className="font-sans text-xl font-semibold text-foreground">{copy.new}</DialogTitle>
          <DialogDescription className="mt-0.5 text-sm text-muted-foreground">{facturacion.parties.description}</DialogDescription>
        </header>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-5">
          <PartyForm party={null} invoices={allInvoices} onSaved={onSwap} onDeleted={onClose} onOpenSimilar={onSwap} />
        </div>
      </>
    )
  }

  const stats = partiesWithStats([party], allInvoices)[0]
  const place = [party.taxId, party.city].filter(Boolean).join(' · ')

  return (
    <>
      <header className="flex flex-col gap-3 border-b border-border px-6 pt-5 pb-4 pr-12 dark:border-border/60">
        <div className="min-w-0">
          <DialogTitle className="font-sans text-xl font-semibold text-foreground [overflow-wrap:anywhere]">{party.name}</DialogTitle>
          <DialogDescription className="mt-0.5 text-sm text-muted-foreground">{place}</DialogDescription>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
          <Stat label={copy.stats.billed} value={stats.invoiceCount === 0 ? '—' : formatCents(stats.billedCents)} />
          <Stat label={copy.stats.pending} value={stats.invoiceCount === 0 ? '—' : formatCents(stats.pendingCents)} />
          <Stat label={panel.lastInvoice} value={stats.lastIssueDate ? formatIsoDateEs(stats.lastIssueDate) : '—'} />
          <Stat label={panel.taxTitle} value={partyTaxSummary(issuerTaxProfile(issuer), party)} />
        </dl>
        <div>
          <Button asChild size="sm">
            <Link href={`${NEW_INVOICE_HREF}?cliente=${encodeURIComponent(party.id)}`}>
              <FilePlus2 aria-hidden />
              {panel.newInvoice}
            </Link>
          </Button>
        </div>
      </header>

      <PanelTabs
        label={panel.tabsLabel}
        tabs={TABS}
        labels={{ datos: panel.tabs.datos, facturas: `${panel.tabs.facturas} (${invoices.length})` }}
        value={tab}
        onChange={setTab}
        idPrefix="cliente"
      >
        {tab === 'datos' ? (
          <PartyForm party={party} invoices={allInvoices} onSaved={onSwap} onDeleted={onClose} onOpenSimilar={onSwap} />
        ) : (
          <PartyInvoices invoices={invoices} />
        )}
      </PanelTabs>
    </>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate font-medium text-foreground tabular-nums">{value}</dd>
    </div>
  )
}

function PartyInvoices({ invoices }: { invoices: Invoice[] }) {
  const { today } = useFacturacion()
  if (invoices.length === 0) return <p className="text-sm text-muted-foreground">{copy.noInvoices}</p>

  return (
    <ul className="flex flex-col divide-y divide-border dark:divide-border/50">
      {invoices.map((invoice) => {
        const isDraft = invoice.status === 'borrador'
        // Las emitidas se abren en su panel del inicio; los borradores, en el editor.
        const href = isDraft ? invoiceEditHref(invoice.id) : `/facturacion?factura=${encodeURIComponent(invoice.id)}`
        return (
          <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
            <span className="min-w-0">
              <Link href={href} className="font-medium text-foreground underline underline-offset-4">
                {invoice.invoiceNumber || facturacion.ledger.draftNumber}
              </Link>
              <span className="ml-2 text-muted-foreground">{isDraft ? '' : formatIsoDateEs(invoice.issueDate)}</span>
            </span>
            <span className="flex items-center gap-2">
              <LedgerStatusPill invoice={invoice} today={today} />
              <span className="tabular-nums text-foreground">{formatCents(invoice.totalCents)}</span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

type PartyFormProps = {
  party: Party | null
  invoices: Invoice[]
  onSaved: (partyId: string) => void
  onDeleted: () => void
  onOpenSimilar: (partyId: string) => void
}

function PartyForm({ party, invoices, onSaved, onDeleted, onOpenSimilar }: PartyFormProps) {
  const baseId = useId()
  const { parties } = useFacturacion()
  const [values, setValues] = useState<Party>(() => party ?? { ...emptyParty(), id: `tercero-${Date.now().toString(36)}` })
  const [errors, setErrors] = useState<Partial<Record<keyof Party, string>>>({})
  const [confirmDelete, setConfirmDelete] = useState(false)
  // En un cliente nuevo, el NIF y el domicilio sugieren territorio y tipo hasta que se eligen a mano.
  const [taxProfileTouched, setTaxProfileTouched] = useState(false)

  const patch = (partial: Partial<Party>) =>
    setValues((current) => {
      const merged = { ...current, ...partial }
      const affectsProfile = 'taxId' in partial || 'postalCode' in partial || 'province' in partial
      if (party || taxProfileTouched || !affectsProfile) return merged
      const suggestion = suggestedTaxProfile(merged)
      const hasAddress = Boolean(merged.postalCode.trim() || merged.province.trim())
      return { ...merged, kind: suggestion.kind, territory: hasAddress ? suggestion.territory : merged.territory }
    })

  const pickTaxProfile = (partial: Partial<Pick<Party, 'territory' | 'kind'>>) => {
    setTaxProfileTouched(true)
    patch(partial)
  }

  const similar = party ? [] : findSimilarParties(values, parties)
  const deletable = party ? canDeleteParty(party, invoices) : false

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const candidate: Party = { ...values, taxId: normalizeTaxId(values.taxId), paymentTermDays: Number(values.paymentTermDays) }
    const result = await localInvoicingRepository.saveParty(candidate)
    if (!result.ok) {
      setErrors(Object.fromEntries(Object.entries(result.errors).map(([field, key]) => [field, copy.errors[key]])))
      return
    }
    setErrors({})
    toast.success(party ? copy.saved : panel.created)
    if (!party) onSaved(candidate.id)
  }

  async function handleDelete() {
    if (!party) return
    const result = await localInvoicingRepository.removeParty(party.id)
    if (!result.ok) {
      toast.error(copy.inUse)
      return
    }
    toast.success(copy.deleted)
    onDeleted()
  }

  return (
    <form className="flex flex-col gap-5" onSubmit={handleSubmit} noValidate aria-label={party ? copy.editTitle : copy.new}>
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 text-sm font-semibold text-foreground">{copy.sections.identity}</legend>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <TramiteDrawerField id={`${baseId}-name`} name="name" label={copy.fields.name} value={values.name} error={errors.name} required onChange={(name) => patch({ name })} />
          <TramiteDrawerField id={`${baseId}-taxid`} name="taxId" label={copy.fields.taxId} value={values.taxId} error={errors.taxId} required onChange={(taxId) => patch({ taxId })} />
        </div>
        {similar.length > 0 ? (
          <div role="status" className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm dark:border-border/60">
            <p className="font-medium text-foreground">{copy.similar.title}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{copy.similar.hint}</p>
            <ul className="mt-2 flex flex-col gap-1.5">
              {similar.map((candidate) => (
                <li key={candidate.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 text-foreground">
                    {candidate.name} <span className="text-muted-foreground">· {candidate.taxId}</span>
                  </span>
                  <Button type="button" size="sm" variant="outline" onClick={() => onOpenSimilar(candidate.id)}>
                    {copy.similar.use}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 text-sm font-semibold text-foreground">{copy.sections.address}</legend>
        <TramiteDrawerField id={`${baseId}-address`} name="address" label={copy.fields.address} value={values.address} onChange={(address) => patch({ address })} />
        <div className="grid gap-4 sm:grid-cols-3">
          <TramiteDrawerField id={`${baseId}-postal`} name="postalCode" label={copy.fields.postalCode} value={values.postalCode} error={errors.postalCode} onChange={(postalCode) => patch({ postalCode })} />
          <TramiteDrawerField id={`${baseId}-city`} name="city" label={copy.fields.city} value={values.city} onChange={(city) => patch({ city })} />
          <TramiteDrawerField id={`${baseId}-province`} name="province" label={copy.fields.province} value={values.province} onChange={(province) => patch({ province })} />
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 text-sm font-semibold text-foreground">{copy.sections.contact}</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <TramiteDrawerField id={`${baseId}-email`} name="email" type="email" label={copy.fields.email} value={values.email} error={errors.email} onChange={(email) => patch({ email })} />
          <TramiteDrawerField id={`${baseId}-phone`} name="phone" label={copy.fields.phone} value={values.phone} onChange={(phone) => patch({ phone })} />
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 text-sm font-semibold text-foreground">{copy.sections.billing}</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <TramiteDrawerField
            id={`${baseId}-term`}
            name="paymentTermDays"
            type="number"
            label={copy.fields.paymentTermDays}
            value={String(values.paymentTermDays)}
            error={errors.paymentTermDays}
            onChange={(paymentTermDays) => patch({ paymentTermDays: Number(paymentTermDays) })}
          />
          <TramiteDrawerSelect
            id={`${baseId}-territory`}
            name="territory"
            label={copy.fields.territory}
            placeholder=""
            value={values.territory}
            options={Object.fromEntries(TERRITORIES.map((territory) => [territory, facturacion.editor.territories[territory]]))}
            onChange={(territory) => pickTaxProfile({ territory: territory as Party['territory'] })}
          />
          <TramiteDrawerSelect
            id={`${baseId}-kind`}
            name="kind"
            label={copy.fields.kind}
            placeholder=""
            value={values.kind}
            options={Object.fromEntries(CLIENT_KINDS.map((kind) => [kind, facturacion.editor.clientKinds[kind]]))}
            onChange={(kind) => pickTaxProfile({ kind: kind as Party['kind'] })}
          />
        </div>
        <p className="text-xs text-muted-foreground">{facturacion.editor.taxRules.clientHint}</p>
        <TramiteDrawerField id={`${baseId}-notes`} name="notes" label={copy.fields.notes} value={values.notes} onChange={(notes) => patch({ notes })} />
      </fieldset>

      {party ? <p className="text-xs text-muted-foreground">{copy.snapshotNote}</p> : null}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 dark:border-border/60">
        {party ? (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive"
            disabled={!deletable}
            title={deletable ? undefined : copy.inUse}
            onClick={() => setConfirmDelete(true)}
          >
            {copy.delete}
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit">{copy.save}</Button>
      </div>

      <PortalConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={copy.deleteTitle}
        description={copy.deleteBody}
        confirmLabel={copy.delete}
        confirmVariant="destructive"
        onConfirm={() => void handleDelete()}
      />
    </form>
  )
}
