import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const createClientMock = vi.fn(() => ({ fake: 'client' }))

vi.mock('@supabase/supabase-js', () => ({
  createClient: createClientMock,
}))

async function importAdmin() {
  vi.resetModules()
  return import('@/src/modules/directory/infrastructure/supabase-admin')
}

describe('createSupabaseAdminClient', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    createClientMock.mockClear()
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://proyecto.supabase.co'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key'
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  it('reutiliza el mismo cliente entre llamadas (singleton por proceso)', async () => {
    const { createSupabaseAdminClient } = await importAdmin()

    const first = createSupabaseAdminClient()
    const second = createSupabaseAdminClient()

    expect(second).toBe(first)
    expect(createClientMock).toHaveBeenCalledTimes(1)
  })

  it('crea el cliente con la service role key, no con la anon', async () => {
    const { createSupabaseAdminClient } = await importAdmin()

    createSupabaseAdminClient()

    expect(createClientMock).toHaveBeenCalledWith(
      'https://proyecto.supabase.co',
      'service-role-key',
      expect.objectContaining({
        auth: expect.objectContaining({ autoRefreshToken: false, persistSession: false }),
      })
    )
  })

  it('sin service role configurada, lanza y no llega a crear ningún cliente', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    const { createSupabaseAdminClient } = await importAdmin()

    expect(() => createSupabaseAdminClient()).toThrow('Supabase service role no configurado')
    expect(createClientMock).not.toHaveBeenCalled()
  })

  it('isSupabaseServiceRoleConfigured es false sin la clave de service role', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    const { isSupabaseServiceRoleConfigured } = await importAdmin()

    expect(isSupabaseServiceRoleConfigured()).toBe(false)
  })
})
