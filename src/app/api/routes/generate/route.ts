import { NextResponse } from 'next/server'
import {
  optimizeRouteTomTom,
  type Coordinates,
  type RouteStopCoordinates,
  type SpZone,
} from '@/lib/maps'
import { requireAdmin } from '@/lib/supabase/require-admin'

const routeZones: SpZone[] = [
  'Centro',
  'Zona Leste',
  'Zona Sul',
  'Zona Norte',
  'Zona Oeste',
  'Grande SP',
]

type Invoice = {
  id: string
  invoice_number: string | null
  customer_name: string | null
  weight_kg: number | null
  lat: number
  lng: number
  zone: string | null
}

type Vehicle = {
  id: string
  name: string
  plate: string
  max_weight_kg: number
  active: boolean
}

type Driver = {
  id: string
  full_name: string | null
  default_vehicle_id: string | null
  vehicle: Vehicle
}

type TruckLoad = {
  driver: Driver
  remainingKg: number
  invoices: Invoice[]
  zones: Set<SpZone>
  rodizioConflictInvoices: Invoice[]
}

const rotationDaysByDigit: Record<string, string> = {
  '1': 'Monday',
  '2': 'Monday',
  '3': 'Tuesday',
  '4': 'Tuesday',
  '5': 'Wednesday',
  '6': 'Wednesday',
  '7': 'Thursday',
  '8': 'Thursday',
  '9': 'Friday',
  '0': 'Friday',
}

function getToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
  }).format(new Date())
}

function hasRodizio(plate: string, routeDate: string) {
  const lastDigit = plate.replace(/\D/g, '').slice(-1)
  const rotationDay = rotationDaysByDigit[lastDigit]
  if (!rotationDay) return false
  const weekday = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${routeDate}T12:00:00Z`))
  return rotationDay === weekday
}

function isInCentroExpandido(invoice: Invoice) {
  if (invoice.zone === 'Centro') return true
  // Aproxima o perímetro do Centro Expandido com um raio de 9 km do centro.
  const centerLatitude = -23.5505
  const centerLongitude = -46.6333
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180
  const latitudeDifference = toRadians(invoice.lat - centerLatitude)
  const longitudeDifference = toRadians(invoice.lng - centerLongitude)
  const distance =
    2 *
    6371 *
    Math.asin(
      Math.sqrt(
        Math.sin(latitudeDifference / 2) ** 2 +
          Math.cos(toRadians(centerLatitude)) *
            Math.cos(toRadians(invoice.lat)) *
            Math.sin(longitudeDifference / 2) ** 2,
      ),
    )
  return distance <= 9
}

function getOrigin(): Coordinates | null {
  const latitude = process.env.ROUTE_ORIGIN_LAT?.trim()
  const longitude = process.env.ROUTE_ORIGIN_LNG?.trim()
  if (!latitude || !longitude) return null

  const lat = Number(latitude)
  const lng = Number(longitude)
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null
  }
  return { lat, lng }
}

export async function POST() {
  const authorization = await requireAdmin()
  if (!authorization.authorized) {
    return NextResponse.json(
      { error: 'Acesso não autorizado.' },
      { status: authorization.status },
    )
  }

  const origin = getOrigin()
  if (!origin) {
    return NextResponse.json(
      {
        error:
          'Configure uma origem válida para as rotas com ROUTE_ORIGIN_LAT e ROUTE_ORIGIN_LNG no servidor.',
      },
      { status: 503 },
    )
  }

  const today = getToday()
  const [existingRoutesResult, invoicesResult, driversResult, vehiclesResult] =
    await Promise.all([
      authorization.supabase
        .from('routes')
        .select('id')
        .eq('route_date', today)
        .in('status', ['draft', 'active']),
      authorization.supabase
        .from('invoices')
        .select(
          'id, access_key, invoice_number, customer_name, weight_kg, lat, lng, zone',
        )
        .eq('delivery_status', 'pending')
        .eq('geocode_status', 'ok')
        .not('lat', 'is', null)
        .not('lng', 'is', null),
      authorization.supabase
        .from('profiles')
        .select('id, full_name, default_vehicle_id')
        .eq('role', 'driver')
        .eq('active', true)
        .eq('is_available_today', true)
        .order('full_name'),
      authorization.supabase
        .from('vehicles')
        .select('id, name, plate, max_weight_kg, active')
        .eq('active', true),
    ])

  const queryError =
    existingRoutesResult.error ??
    invoicesResult.error ??
    driversResult.error ??
    vehiclesResult.error
  if (queryError) {
    return NextResponse.json(
      { error: `Não foi possível preparar as rotas: ${queryError.message}` },
      { status: 500 },
    )
  }

  if ((existingRoutesResult.data ?? []).length > 0) {
    return NextResponse.json(
      { error: 'Já existem rotas ativas para hoje. Conclua ou revise essas rotas antes de gerar outras.' },
      { status: 409 },
    )
  }

  const vehiclesById = new Map(
    (vehiclesResult.data ?? []).map((vehicle) => [
      vehicle.id,
      {
        id: vehicle.id,
        name: vehicle.name,
        plate: vehicle.plate,
        max_weight_kg: Number(vehicle.max_weight_kg),
        active: vehicle.active,
      },
    ]),
  )
  const drivers: Driver[] = []
  const omittedDrivers: string[] = []
  const usedVehicleIds = new Set<string>()
  for (const profile of driversResult.data ?? []) {
    const vehicle = profile.default_vehicle_id
      ? vehiclesById.get(profile.default_vehicle_id)
      : undefined
    if (!vehicle) {
      omittedDrivers.push(
        `${profile.full_name ?? 'Motorista'}: nenhum caminhão ativo foi definido.`,
      )
    } else if (usedVehicleIds.has(vehicle.id)) {
      omittedDrivers.push(
        `${profile.full_name ?? 'Motorista'}: o caminhão ${vehicle.name} já está reservado para outro motorista.`,
      )
    } else {
      usedVehicleIds.add(vehicle.id)
      drivers.push({ ...profile, vehicle })
    }
  }

  const invoices: Invoice[] = (invoicesResult.data ?? []).map((invoice) => ({
    id: invoice.id,
    invoice_number: invoice.invoice_number,
    customer_name: invoice.customer_name,
    weight_kg: invoice.weight_kg === null ? null : Number(invoice.weight_kg),
    lat: Number(invoice.lat),
    lng: Number(invoice.lng),
    zone: invoice.zone,
  }))
  const omittedInvoices: Array<{
    invoice_number: string | null
    customer_name: string | null
    weight_kg: number | null
    reason: string
  }> = []
  const eligibleInvoices: Array<{ invoice: Invoice; zone: SpZone; weight: number }> = []

  for (const invoice of invoices) {
    const zone = routeZones.find((candidate) => candidate === invoice.zone)
    if (!zone) {
      omittedInvoices.push({
        invoice_number: invoice.invoice_number,
        customer_name: invoice.customer_name,
        weight_kg: invoice.weight_kg,
        reason: 'A zona está indefinida ou não pode ser roteirizada.',
      })
      continue
    }

    if (invoice.weight_kg === null) {
      omittedInvoices.push({
        invoice_number: invoice.invoice_number,
        customer_name: invoice.customer_name,
        weight_kg: invoice.weight_kg,
        reason: 'O peso da nota não foi informado.',
      })
      continue
    }

    const weight = Number(invoice.weight_kg)
    if (!Number.isFinite(weight) || weight < 0) {
      omittedInvoices.push({
        invoice_number: invoice.invoice_number,
        customer_name: invoice.customer_name,
        weight_kg: invoice.weight_kg,
        reason: 'O peso da nota não é válido.',
      })
      continue
    }
    eligibleInvoices.push({ invoice, zone, weight })
  }

  const loads: TruckLoad[] = drivers.map((driver) => ({
    driver,
    remainingKg: driver.vehicle.max_weight_kg,
    invoices: [],
    zones: new Set<SpZone>(),
    rodizioConflictInvoices: [],
  }))

  const invoicesByZone = new Map<SpZone, Array<{ invoice: Invoice; zone: SpZone; weight: number }>>()
  for (const zone of routeZones) invoicesByZone.set(zone, [])
  for (const item of eligibleInvoices) invoicesByZone.get(item.zone)?.push(item)

  for (const zone of routeZones) {
    const zoneInvoices = invoicesByZone.get(zone) ?? []
    zoneInvoices.sort(
      (left, right) =>
        Number(isInCentroExpandido(right.invoice)) -
          Number(isInCentroExpandido(left.invoice)) ||
        right.weight - left.weight,
    )
    for (const item of zoneInvoices) {
      const capableLoads = loads.filter(
        (candidate) => candidate.remainingKg >= item.weight,
      )
      const centralDelivery = isInCentroExpandido(item.invoice)
      const preferredLoads = centralDelivery
        ? capableLoads.filter(
            (candidate) => !hasRodizio(candidate.driver.vehicle.plate, today),
          )
        : capableLoads.filter((candidate) =>
            hasRodizio(candidate.driver.vehicle.plate, today),
          )
      const load = (preferredLoads.length ? preferredLoads : capableLoads).sort(
        (left, right) => left.remainingKg - right.remainingKg,
      )[0]

      if (!load) {
        omittedInvoices.push({
          invoice_number: item.invoice.invoice_number,
          customer_name: item.invoice.customer_name,
          weight_kg: item.weight,
          reason: drivers.length
            ? 'Nenhum caminhão disponível tem capacidade restante para esta nota.'
            : 'Não há motorista disponível com caminhão ativo definido.',
        })
        continue
      }

      load.remainingKg -= item.weight
      load.invoices.push(item.invoice)
      load.zones.add(zone)
      if (centralDelivery && hasRodizio(load.driver.vehicle.plate, today)) {
        load.rodizioConflictInvoices.push(item.invoice)
      }
    }
  }

  const totalKnownWeight = eligibleInvoices.reduce((total, item) => total + item.weight, 0)
  const totalCapacity = drivers.reduce(
    (total, driver) => total + driver.vehicle.max_weight_kg,
    0,
  )
  const plannedLoads = loads.filter((load) => load.invoices.length > 0)
  if (plannedLoads.length === 0) {
    return NextResponse.json({
      createdRoutes: 0,
      assignedInvoices: 0,
      omittedInvoices,
      omittedWeightKg: omittedInvoices.reduce(
        (total, invoice) => total + Number(invoice.weight_kg ?? 0),
        0,
      ),
      capacityShortageKg: Math.max(0, totalKnownWeight - totalCapacity),
      totalCapacityKg: totalCapacity,
      omittedDrivers,
      routes: [],
      rodizioConflicts: [],
    })
  }
  const rodizioConflicts = plannedLoads
    .filter((load) => load.rodizioConflictInvoices.length > 0)
    .map((load) => ({
      driver: load.driver.full_name ?? 'Motorista',
      plate: load.driver.vehicle.plate,
      invoiceNumbers: load.rodizioConflictInvoices.map(
        (invoice) => invoice.invoice_number,
      ),
    }))

  let optimizedPlans: Array<{
    load: TruckLoad
    orderedStops: RouteStopCoordinates[]
    distanceMeters: number
    estimatedTimeSeconds: number
  }>
  try {
    optimizedPlans = await Promise.all(
      plannedLoads.map(async (load) => {
        const result = await optimizeRouteTomTom(
          origin,
          load.invoices.map((invoice) => ({
            id: invoice.id,
            lat: invoice.lat,
            lng: invoice.lng,
          })),
          'truck',
        )
        return {
          load,
          orderedStops: result.stops,
          distanceMeters: result.distanceMeters,
          estimatedTimeSeconds: result.estimatedTimeSeconds,
        }
      }),
    )
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Não foi possível otimizar as rotas com a TomTom: ${error.message}`
            : 'Não foi possível otimizar as rotas com a TomTom.',
      },
      { status: 502 },
    )
  }

  const { data: createdRoutes, error: routeError } = await authorization.supabase
    .from('routes')
    .insert(
      optimizedPlans.map(({ load, distanceMeters, estimatedTimeSeconds }) => ({
        driver_id: load.driver.id,
        vehicle_id: load.driver.vehicle.id,
        route_date: today,
        zone: routeZones.filter((zone) => load.zones.has(zone)).join(', '),
        status: 'active',
        total_distance_meters: Math.round(distanceMeters),
        total_duration_seconds: Math.round(estimatedTimeSeconds),
      })),
    )
    .select('id, driver_id')

  if (routeError || !createdRoutes) {
    return NextResponse.json(
      { error: `Não foi possível salvar as rotas: ${routeError?.message ?? 'resposta inválida.'}` },
      { status: 500 },
    )
  }

  const routesByDriver = new Map(
    createdRoutes.map((route) => [route.driver_id, route.id]),
  )
  const invoiceById = new Map(
    optimizedPlans.flatMap(({ load }) => load.invoices.map((invoice) => [invoice.id, invoice] as const)),
  )
  const stopsToInsert = optimizedPlans.flatMap(({ load, orderedStops }) => {
    const routeId = routesByDriver.get(load.driver.id)
    if (!routeId) return []
    return orderedStops.map((stop, index) => ({
      route_id: routeId,
      invoice_id: stop.id,
      stop_order: index + 1,
    }))
  })
  const { error: stopsError } = await authorization.supabase
    .from('route_stops')
    .insert(stopsToInsert)

  if (stopsError) {
    const { error: cleanupError } = await authorization.supabase
      .from('routes')
      .delete()
      .in('id', createdRoutes.map((route) => route.id))
    return NextResponse.json(
      {
        error: cleanupError
          ? `Não foi possível salvar as paradas: ${stopsError.message}. Também não foi possível remover as rotas incompletas: ${cleanupError.message}`
          : `Não foi possível salvar as paradas: ${stopsError.message}`,
      },
      { status: 500 },
    )
  }

  const assignedIds = [...invoiceById.keys()]
  const { data: assignedInvoices, error: assignmentError } = await authorization.supabase
    .from('invoices')
    .update({ delivery_status: 'assigned' })
    .in('id', assignedIds)
    .eq('delivery_status', 'pending')
    .select('id')

  if (assignmentError || (assignedInvoices?.length ?? 0) !== assignedIds.length) {
    const successfullyAssigned = (assignedInvoices ?? []).map((invoice) => invoice.id)
    let rollbackErrorMessage: string | null = null
    if (successfullyAssigned.length > 0) {
      const { error: invoiceRollbackError } = await authorization.supabase
        .from('invoices')
        .update({ delivery_status: 'pending' })
        .in('id', successfullyAssigned)
        .eq('delivery_status', 'assigned')
      rollbackErrorMessage = invoiceRollbackError?.message ?? null
    }
    const { error: routeRollbackError } = await authorization.supabase
      .from('routes')
      .delete()
      .in('id', createdRoutes.map((route) => route.id))

    return NextResponse.json(
      {
        error: [
          assignmentError
            ? `Não foi possível marcar as notas para a rota: ${assignmentError.message}`
            : 'Algumas notas foram alteradas enquanto as rotas eram geradas. Tente novamente.',
          rollbackErrorMessage
            ? `Não foi possível restaurar o status de algumas notas: ${rollbackErrorMessage}`
            : null,
          routeRollbackError
            ? `Não foi possível remover as rotas incompletas: ${routeRollbackError.message}`
            : null,
        ]
          .filter(Boolean)
          .join(' '),
      },
      { status: 409 },
    )
  }

  const omittedWeightKg = omittedInvoices.reduce(
    (total, invoice) => total + Number(invoice.weight_kg ?? 0),
    0,
  )
  return NextResponse.json({
    createdRoutes: createdRoutes.length,
    assignedInvoices: assignedIds.length,
    omittedInvoices,
    omittedWeightKg,
    capacityShortageKg: Math.max(0, totalKnownWeight - totalCapacity),
    totalCapacityKg: totalCapacity,
    omittedDrivers,
    rodizioConflicts,
    routes: optimizedPlans.map(({ load, distanceMeters, estimatedTimeSeconds }) => ({
      driver: load.driver.full_name ?? 'Motorista',
      vehicle: load.driver.vehicle.name,
      plate: load.driver.vehicle.plate,
      distanceMeters: Math.round(distanceMeters),
      estimatedTimeSeconds: Math.round(estimatedTimeSeconds),
    })),
  })
}
