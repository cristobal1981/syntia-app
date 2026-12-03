'use client'

import { Search } from 'lucide-react'

import { Button } from '@/components/ui/button'

/** Buscador de las listas de Facturación (clientes, productos). */
export function ListSearch({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="relative w-full md:w-80">
      <span className="sr-only">{label}</span>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full rounded-md border border-border bg-field pr-3 pl-9 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:border-border/80"
      />
    </label>
  )
}

/** Lo que se ve cuando la búsqueda no encuentra nada, con un botón para borrarla. */
export function NoMatches({ message, clearLabel, onClear }: { message: string; clearLabel: string; onClear: () => void }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-border px-4 py-6 text-sm dark:border-border/60">
      <p className="text-muted-foreground">{message}</p>
      <Button type="button" variant="outline" size="sm" onClick={onClear}>
        {clearLabel}
      </Button>
    </div>
  )
}
