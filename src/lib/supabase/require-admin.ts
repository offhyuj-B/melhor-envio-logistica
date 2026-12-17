import { createClient } from './server'

export async function requireAdmin() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { authorized: false as const, status: 401 as const }
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle()

  if (error) {
    throw new Error(`Could not verify admin role: ${error.message}`)
  }

  if (profile?.role !== 'admin') {
    return { authorized: false as const, status: 403 as const }
  }

  return { authorized: true as const, supabase, user }
}
