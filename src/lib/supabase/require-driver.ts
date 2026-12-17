import { cache } from 'react'
import { createClient } from './server'

export const requireDriver = cache(async function requireDriver() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { authorized: false as const, status: 401 as const }
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('role, full_name')
    .eq('id', user.id)
    .maybeSingle()

  if (error) {
    throw new Error(`Could not verify driver role: ${error.message}`)
  }

  if (profile?.role !== 'driver') {
    return { authorized: false as const, status: 403 as const }
  }

  return { authorized: true as const, supabase, user, profile }
})
