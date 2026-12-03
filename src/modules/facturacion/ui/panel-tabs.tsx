'use client'

import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

type PanelTabsProps<T extends string> = {
  label: string
  tabs: readonly T[]
  labels: Record<T, string>
  value: T
  onChange: (value: T) => void
  /** Prefijo de los id de pestaña y panel; distinto en cada panel lateral. */
  idPrefix: string
  children: ReactNode
}

/** Pestañas de un panel lateral (factura, cliente…) con su panel debajo, con los roles ARIA de pestañas. */
export function PanelTabs<T extends string>({ label, tabs, labels, value, onChange, idPrefix, children }: PanelTabsProps<T>) {
  return (
    <>
      <div role="tablist" aria-label={label} className="flex gap-1 border-b border-border px-4 dark:border-border/60">
        {tabs.map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${tab}`}
            aria-selected={value === tab}
            aria-controls={`${idPrefix}-tabpanel-${tab}`}
            onClick={() => onChange(tab)}
            className={cn(
              'relative cursor-pointer px-3 py-2.5 text-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset',
              'after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full',
              value === tab ? 'font-semibold text-foreground after:bg-secondary dark:after:bg-primary' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {labels[tab]}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${idPrefix}-tabpanel-${value}`}
        aria-labelledby={`${idPrefix}-tab-${value}`}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5"
      >
        {children}
      </div>
    </>
  )
}
