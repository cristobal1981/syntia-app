import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import { isSupabaseConfigured } from '@/src/modules/auth/infrastructure/supabase/env'

export function isSupabaseServiceRoleConfigured(): boolean {
  return Boolean(
    isSupabaseConfigured() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  )
}

// Cliente con service_role: sin sesión de usuario que proteger (autoRefreshToken/persistSession
// desactivados), así que reutilizarlo entre llamadas es seguro. Cada repositorio pedía uno nuevo;
// se guarda uno por proceso para no repetir esa instanciación en cada lectura/escritura.
let cachedAdminClient: SupabaseClient | null = null

export function createSupabaseAdminClient() {
  if (!isSupabaseServiceRoleConfigured()) {
    throw new Error('Supabase service role no configurado')
  }

  if (!cachedAdminClient) {
    cachedAdminClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    )
  }

  return cachedAdminClient
}
