import { FleetManager } from './FleetManager'
import { createClient } from '@/lib/supabase/server'

export default async function FleetPage() {
  const supabase = await createClient()
  const [vehiclesResult, driversResult] = await Promise.all([
    supabase
      .from('vehicles')
      .select('id, name, vehicle_type, plate, max_weight_kg, active')
      .order('name'),
    supabase
      .from('profiles')
      .select('id, full_name, username, is_available_today, default_vehicle_id')
      .eq('role', 'driver')
      .order('full_name'),
  ])

  const error = vehiclesResult.error ?? driversResult.error
  if (error) {
    throw new Error(`Não foi possível carregar a frota: ${error.message}`)
  }

  return (
    <FleetManager
      initialVehicles={vehiclesResult.data ?? []}
      initialDrivers={driversResult.data ?? []}
    />
  )
}
