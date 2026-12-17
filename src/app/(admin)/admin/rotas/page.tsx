import { CalendarDays } from 'lucide-react'
import { RoutesManager, type AdminRoute } from './RoutesManager'
import { createClient } from '@/lib/supabase/server'

export default async function AdminRoutesPage() {
  const supabase = await createClient()
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
  }).format(new Date())
  const { data: routes, error } = await supabase
    .from('routes')
    .select(
      'id, driver_id, vehicle_id, zone, status, total_distance_meters, total_duration_seconds',
    )
    .eq('route_date', today)
    .order('created_at', { ascending: true })

  if (error) {
    throw new Error(`Não foi possível carregar as rotas: ${error.message}`)
  }

  const routeIds = (routes ?? []).map((route) => route.id)
  const driverIds = [
    ...new Set(
      (routes ?? [])
        .map((route) => route.driver_id)
        .filter((driverId): driverId is string => driverId !== null),
    ),
  ]
  const [driversResult, stopsResult] = await Promise.all([
    driverIds.length
      ? supabase
          .from('profiles')
          .select('id, full_name, default_vehicle_id')
          .in('id', driverIds)
      : Promise.resolve({ data: [], error: null }),
    routeIds.length
      ? supabase
          .from('route_stops')
          .select('id, route_id, invoice_id, stop_order, delivered_at, proof_photo_url')
          .in('route_id', routeIds)
          .order('stop_order', { ascending: true })
      : Promise.resolve({ data: [], error: null }),
  ])
  const lookupError = driversResult.error ?? stopsResult.error
  if (lookupError) {
    throw new Error(`Não foi possível carregar os dados das rotas: ${lookupError.message}`)
  }

  const driverById = new Map(
    (driversResult.data ?? []).map((driver) => [driver.id, driver]),
  )
  const vehicleIds = [
    ...new Set(
    [
      ...(routes ?? []).map((route) => route.vehicle_id),
      ...(driversResult.data ?? []).map((driver) => driver.default_vehicle_id),
    ]
        .filter((vehicleId): vehicleId is string => vehicleId !== null),
    ),
  ]
  const invoiceIds = [
    ...new Set(
      (stopsResult.data ?? [])
        .map((stop) => stop.invoice_id)
        .filter((invoiceId): invoiceId is string => invoiceId !== null),
    ),
  ]
  const [vehiclesResult, invoicesResult] = await Promise.all([
    vehicleIds.length
      ? supabase
          .from('vehicles')
          .select('id, name, plate, max_weight_kg')
          .in('id', vehicleIds)
      : Promise.resolve({ data: [], error: null }),
    invoiceIds.length
      ? supabase
          .from('invoices')
          .select('id, invoice_number, customer_name, full_address, neighborhood, weight_kg, volumes')
          .in('id', invoiceIds)
      : Promise.resolve({ data: [], error: null }),
  ])
  const detailsError = vehiclesResult.error ?? invoicesResult.error
  if (detailsError) {
    throw new Error(`Não foi possível carregar caminhões e notas: ${detailsError.message}`)
  }

  const vehicleById = new Map(
    (vehiclesResult.data ?? []).map((vehicle) => [vehicle.id, vehicle]),
  )
  const invoiceById = new Map(
    (invoicesResult.data ?? []).map((invoice) => [invoice.id, invoice]),
  )
  const photoPaths = [
    ...new Set(
      (stopsResult.data ?? [])
        .map((stop) => stop.proof_photo_url)
        .filter((path): path is string => path !== null),
    ),
  ]
  const { data: signedPhotosData, error: signedPhotosError } = photoPaths.length
    ? await supabase.storage.from('canhotos').createSignedUrls(photoPaths, 3600)
    : { data: [], error: null }
  if (signedPhotosError) {
    throw new Error(`Não foi possível preparar as fotos dos comprovantes: ${signedPhotosError.message}`)
  }
  const photosByPath = new Map(
    (signedPhotosData ?? [])
      .filter((photo): photo is typeof photo & { path: string } => photo.path !== null)
      .map((photo) => [
        photo.path,
        { url: photo.signedUrl, error: Boolean(photo.error || !photo.signedUrl) },
      ]),
  )
  const stopsByRouteId = new Map<string, AdminRoute['stops']>()
  for (const stop of stopsResult.data ?? []) {
    const invoice = stop.invoice_id ? invoiceById.get(stop.invoice_id) : null
    const photo = stop.proof_photo_url
      ? photosByPath.get(stop.proof_photo_url)
      : undefined
    const routeStops = stopsByRouteId.get(stop.route_id) ?? []
    routeStops.push({
      id: stop.id,
      stopOrder: stop.stop_order,
      deliveredAt: stop.delivered_at,
      invoiceNumber: invoice?.invoice_number ?? null,
      customerName: invoice?.customer_name ?? null,
      fullAddress: invoice?.full_address ?? null,
      neighborhood: invoice?.neighborhood ?? null,
      weightKg: invoice?.weight_kg === null || invoice?.weight_kg === undefined
        ? null
        : Number(invoice.weight_kg),
      volumes: invoice?.volumes ?? null,
      proofPhotoUrl: photo?.url ?? null,
      proofPhotoError: photo?.error ?? false,
    })
    stopsByRouteId.set(stop.route_id, routeStops)
  }

  const routeCards: AdminRoute[] = (routes ?? []).map((route) => {
    const driver = route.driver_id ? driverById.get(route.driver_id) : null
    const vehicleId = route.vehicle_id ?? driver?.default_vehicle_id
    const vehicle = vehicleId ? vehicleById.get(vehicleId) : null
    const stops = stopsByRouteId.get(route.id) ?? []
    return {
      id: route.id,
      driverName: driver?.full_name ?? 'Motorista não definido',
      vehicleName: vehicle?.name ?? 'Caminhão não definido',
      plate: vehicle?.plate ?? null,
      maxWeightKg: vehicle ? Number(vehicle.max_weight_kg) : null,
      usedWeightKg: stops.reduce((total, stop) => total + (stop.weightKg ?? 0), 0),
      zone: route.zone ?? 'Zona não definida',
      status: route.status ?? 'draft',
      distanceMeters: route.total_distance_meters,
      durationSeconds: route.total_duration_seconds,
      stops,
    }
  })

  return (
    <main>
      <header className="mb-8">
        <p className="text-base font-semibold uppercase tracking-wide text-lime">
          Administração
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Rotas do Dia</h1>
        <p className="mt-3 flex items-center gap-2 text-base leading-7 text-muted">
          <CalendarDays className="size-5 text-lime" aria-hidden="true" />
          {new Intl.DateTimeFormat('pt-BR', {
            dateStyle: 'full',
            timeZone: 'America/Sao_Paulo',
          }).format(new Date())}
        </p>
      </header>
      <RoutesManager routes={routeCards} routeDate={today} />
    </main>
  )
}
