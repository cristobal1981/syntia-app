import { beforeEach, describe, expect, it, vi } from 'vitest'

import { signInAction } from '@/src/modules/auth/application/sign-in'

const {
  redirect,
  establishPortalSession,
  resolvePortalUserFromAuth,
  createSupabaseServerClient,
  isSupabaseConfigured,
  getWorkerAccessStatus,
  signInWithPassword,
} = vi.hoisted(() => ({
  redirect: vi.fn(),
  establishPortalSession: vi.fn(),
  resolvePortalUserFromAuth: vi.fn(),
  createSupabaseServerClient: vi.fn(),
  isSupabaseConfigured: vi.fn(),
  getWorkerAccessStatus: vi.fn(),
  signInWithPassword: vi.fn(),
}))

vi.mock('next/navigation', () => ({ redirect }))
vi.mock('@/src/modules/auth/application/establish-portal-session', () => ({
  establishPortalSession,
}))
vi.mock('@/src/modules/auth/application/resolve-portal-user', () => ({
  resolvePortalUserFromAuth,
}))
vi.mock('@/src/modules/auth/infrastructure/supabase/server', () => ({
  createSupabaseServerClient,
}))
vi.mock('@/src/modules/auth/infrastructure/supabase/env', () => ({ isSupabaseConfigured })
)
vi.mock('@/src/modules/colaboradores/application/get-worker-access-status', () => ({
  getWorkerAccessStatus,
}))

const authUser = { id: 'auth-1', email: 'user@example.com' }
const clientUser = { id: 'auth-1', email: 'user@example.com', name: 'U', role: 'client' }

function form(email: string, password: string) {
  const data = new FormData()
  data.set('email', email)
  data.set('password', password)
  return data
}

beforeEach(() => {
  vi.resetAllMocks()
  isSupabaseConfigured.mockReturnValue(true)
  createSupabaseServerClient.mockResolvedValue({ auth: { signInWithPassword } })
  signInWithPassword.mockResolvedValue({ data: { user: authUser }, error: null })
  resolvePortalUserFromAuth.mockResolvedValue(clientUser)
})

describe('signInAction', () => {
  it('not_configured si Supabase no está configurado, sin intentar autenticar', async () => {
    isSupabaseConfigured.mockReturnValue(false)

    expect(await signInAction(null, form('a@b.com', 'x'))).toEqual({
      ok: false,
      error: 'not_configured',
    })
    expect(createSupabaseServerClient).not.toHaveBeenCalled()
  })

  it('invalid_credentials si Supabase rechaza el login, sin establecer sesión', async () => {
    signInWithPassword.mockResolvedValue({ data: { user: null }, error: { message: 'bad' } })

    expect(await signInAction(null, form('a@b.com', 'x'))).toEqual({
      ok: false,
      error: 'invalid_credentials',
    })
    expect(establishPortalSession).not.toHaveBeenCalled()
    expect(redirect).not.toHaveBeenCalled()
  })

  it('account_disabled si la cuenta está archivada/sin acceso: no establece sesión ni redirige', async () => {
    resolvePortalUserFromAuth.mockResolvedValue(null)

    expect(await signInAction(null, form('a@b.com', 'x'))).toEqual({
      ok: false,
      error: 'account_disabled',
    })
    expect(establishPortalSession).not.toHaveBeenCalled()
    expect(redirect).not.toHaveBeenCalled()
  })

  it('worker_access_disabled si el colaborador tiene el acceso revocado: no establece sesión', async () => {
    const worker = { ...clientUser, role: 'worker' }
    resolvePortalUserFromAuth.mockResolvedValue(worker)
    getWorkerAccessStatus.mockResolvedValue({ active: false })

    expect(await signInAction(null, form('a@b.com', 'x'))).toEqual({
      ok: false,
      error: 'worker_access_disabled',
    })
    expect(establishPortalSession).not.toHaveBeenCalled()
    expect(redirect).not.toHaveBeenCalled()
  })

  it('un colaborador con acceso activo sigue el camino feliz', async () => {
    const worker = { ...clientUser, role: 'worker' }
    resolvePortalUserFromAuth.mockResolvedValue(worker)
    getWorkerAccessStatus.mockResolvedValue({ active: true })

    await signInAction(null, form('a@b.com', 'x'))

    expect(establishPortalSession).toHaveBeenCalledWith(worker)
    expect(redirect).toHaveBeenCalledWith('/dashboard?entering=1')
  })

  it('camino feliz: establece la sesión con el usuario resuelto y redirige a /dashboard con entering=1 (overlay de entrada desde el primer render)', async () => {
    await signInAction(null, form('a@b.com', 'x'))

    expect(establishPortalSession).toHaveBeenCalledWith(clientUser)
    expect(redirect).toHaveBeenCalledWith('/dashboard?entering=1')
    expect(establishPortalSession.mock.invocationCallOrder[0]).toBeLessThan(
      redirect.mock.invocationCallOrder[0]
    )
  })
})
