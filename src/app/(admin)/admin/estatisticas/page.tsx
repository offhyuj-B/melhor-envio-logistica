import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { StatisticsCharts, type StatisticsData } from './StatisticsCharts'
import { StatisticsExports } from './StatisticsExports'

type Period = '7d' | '30d' | 'month'

const periods: Array<{ id: Period; label: string }> = [
  { id: '7d', label: 'Últimos 7 dias' },
  { id: '30d', label: 'Últimos 30 dias' },
  { id: 'month', label: 'Este mês' },
]

const zoneNames = [
  'Centro',
  'Zona Leste',
  'Zona Sul',
  'Zona Norte',
  'Zona Oeste',
  'Grande SP',
] as const

function saoPauloDate(date: Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
  }).format(date)
}

function shiftDate(date: string, days: number) {
  const [year, month, day] = date.split('-').map(Number)
  const shifted = new Date(Date.UTC(year, month - 1, day))
  shifted.setUTCDate(shifted.getUTCDate() + days)
  return shifted.toISOString().slice(0, 10)
}

function startOfMonth(date: string) {
  return `${date.slice(0, 7)}-01`
}

function dateLabel(date: string) {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date(`${date}T12:00:00-03:00`))
}

export default async function AdminStatisticsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>
}) {
  const query = await searchParams
  const period: Period = periods.some((option) => option.id === query.period)
    ? (query.period as Period)
    : '7d'
  const today = saoPauloDate(new Date())
  const startDate =
    period === 'month'
      ? startOfMonth(today)
      : shiftDate(today, period === '7d' ? -6 : -29)
  const endDate = shiftDate(today, 1)
  const numberOfDays =
    (Date.parse(`${endDate}T00:00:00Z`) -
      Date.parse(`${startDate}T00:00:00Z`)) /
    (24 * 60 * 60 * 1000)

  const supabase = await createClient()
  const { data: routes, error: routesError } = await supabase
    .from('routes')
    .select('id, driver_id, vehicle_id, zone, route_date')
    .gte('route_date', startDate)
    .lt('route_date', endDate)
    .order('route_date')

  if (routesError) {
    throw new Error(`Não foi possível carregar as rotas: ${routesError.message}`)
  }

  const routeRows = routes ?? []
  const routeIds = routeRows.map((route) => route.id)
  const { data: stops, error: stopsError } = routeIds.length
    ? await supabase
        .from('route_stops')
        .select('route_id, invoice_id, delivered_at, failure_reason')
        .in('route_id', routeIds)
    : { data: [], error: null }

  if (stopsError) {
    throw new Error(`Não foi possível carregar as entregas: ${stopsError.message}`)
  }

  const stopRows = stops ?? []
  const driverIds = [
    ...new Set(
      routeRows
        .map((route) => route.driver_id)
        .filter((id): id is string => id !== null),
    ),
  ]
  const vehicleIds = [
    ...new Set(
      routeRows
        .map((route) => route.vehicle_id)
        .filter((id): id is string => id !== null),
    ),
  ]
  const invoiceIds = [
    ...new Set(
      stopRows
        .map((stop) => stop.invoice_id)
        .filter((id): id is string => id !== null),
    ),
  ]

  const [driversResult, vehiclesResult, invoicesResult] = await Promise.all([
    driverIds.length
      ? supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', driverIds)
      : Promise.resolve({ data: [], error: null }),
    vehicleIds.length
      ? supabase
          .from('vehicles')
          .select('id, name, plate, max_weight_kg')
          .in('id', vehicleIds)
      : Promise.resolve({ data: [], error: null }),
    invoiceIds.length
      ? supabase
          .from('invoices')
          .select(
            'id, invoice_number, customer_name, neighborhood, weight_kg, zone, delivery_status',
          )
          .in('id', invoiceIds)
      : Promise.resolve({ data: [], error: null }),
  ])
  const detailsError =
    driversResult.error ?? vehiclesResult.error ?? invoicesResult.error
  if (detailsError) {
    throw new Error(`Não foi possível carregar os dados das estatísticas: ${detailsError.message}`)
  }

  const driverNames = new Map(
    (driversResult.data ?? []).map((driver) => [
      driver.id,
      driver.full_name || 'Motorista',
    ]),
  )
  const vehicleById = new Map(
    (vehiclesResult.data ?? []).map((vehicle) => [vehicle.id, vehicle]),
  )
  const invoiceById = new Map(
    (invoicesResult.data ?? []).map((invoice) => [invoice.id, invoice]),
  )
  const routeById = new Map(routeRows.map((route) => [route.id, route]))
  const dailyByDate = new Map<
    string,
    { date: string; label: string; delivered: number; pending: number }
  >()

  for (let offset = 0; offset < numberOfDays; offset += 1) {
    const date = shiftDate(startDate, offset)
    dailyByDate.set(date, {
      date,
      label: dateLabel(date),
      delivered: 0,
      pending: 0,
    })
  }

  const progressByDriver = new Map<
    string,
    { total: number; delivered: number; failed: number }
  >()
  const zoneTotals = new Map(
    zoneNames.map((zone) => [zone, { deliveries: 0, weightKg: 0 }]),
  )
  const notes: StatisticsData['notes'] = []
  const loadByVehicle = new Map<
    string,
    { totalWeight: number; routeCount: number }
  >()
  const deliveredStops = stopRows.filter((stop) => stop.delivered_at !== null)
  let deliveredWeight = 0

  for (const stop of stopRows) {
    const route = stop.route_id ? routeById.get(stop.route_id) : undefined
    const invoice = stop.invoice_id ? invoiceById.get(stop.invoice_id) : undefined
    const delivered = stop.delivered_at !== null
    const failed =
      stop.failure_reason !== null || invoice?.delivery_status === 'failed'

    if (route?.route_date) {
      const daily = dailyByDate.get(route.route_date)
      if (daily) {
        daily[delivered ? 'delivered' : 'pending'] += 1
      }
    }

    if (delivered) {
      deliveredWeight += Number(invoice?.weight_kg ?? 0)
    }

    if (route?.driver_id) {
      const progress = progressByDriver.get(route.driver_id) ?? {
        total: 0,
        delivered: 0,
        failed: 0,
      }
      progress.total += 1
      if (delivered) progress.delivered += 1
      if (failed) progress.failed += 1
      progressByDriver.set(route.driver_id, progress)
    }

    const zone = invoice?.zone ?? route?.zone
    const zoneTotal = zone ? zoneTotals.get(zone) : undefined
    if (zoneTotal) {
      zoneTotal.deliveries += 1
      zoneTotal.weightKg += Number(invoice?.weight_kg ?? 0)
    }

    if (invoice) {
      const status = delivered
        ? 'Entregue'
        : failed
          ? 'Com ocorrência'
          : invoice.delivery_status === 'assigned'
            ? 'Na rota'
            : invoice.delivery_status === 'in_transit'
              ? 'Em trânsito'
              : 'Pendente'
      notes.push({
        invoiceNumber: invoice.invoice_number,
        customerName: invoice.customer_name,
        neighborhood: invoice.neighborhood,
        zone: invoice.zone,
        weightKg:
          invoice.weight_kg === null ? null : Number(invoice.weight_kg),
        status,
        driverName: route?.driver_id
          ? driverNames.get(route.driver_id) ?? 'Motorista'
          : 'Motorista não definido',
        deliveredAt: stop.delivered_at,
        failureReason: stop.failure_reason,
      })
    }
  }

  for (const route of routeRows) {
    if (!route.vehicle_id) continue
    const routeStops = stopRows.filter((stop) => stop.route_id === route.id)
    if (routeStops.length === 0) continue

    const routeWeight = routeStops.reduce((total, stop) => {
      const invoice = stop.invoice_id ? invoiceById.get(stop.invoice_id) : undefined
      return total + Number(invoice?.weight_kg ?? 0)
    }, 0)
    const load = loadByVehicle.get(route.vehicle_id) ?? {
      totalWeight: 0,
      routeCount: 0,
    }
    load.totalWeight += routeWeight
    load.routeCount += 1
    loadByVehicle.set(route.vehicle_id, load)
  }

  const totalStops = stopRows.length
  const totalDelivered = deliveredStops.length
  const stats: StatisticsData = {
    summary: {
      completionRate:
        totalStops === 0 ? 0 : Math.round((totalDelivered / totalStops) * 100),
      delivered: totalDelivered,
      weightKg: deliveredWeight,
      deliveriesPerDay: numberOfDays === 0 ? 0 : totalDelivered / numberOfDays,
    },
    daily: [...dailyByDate.values()],
    drivers: [...progressByDriver.entries()]
      .map(([id, progress]) => ({
        name: driverNames.get(id) ?? 'Motorista',
        ...progress,
        completionRate:
          progress.total === 0
            ? 0
            : Math.round((progress.delivered / progress.total) * 100),
      }))
      .sort((a, b) => b.delivered - a.delivered || b.total - a.total),
    zones: zoneNames.map((name) => ({
      name,
      ...(zoneTotals.get(name) ?? { deliveries: 0, weightKg: 0 }),
    })),
    vehicles: [...loadByVehicle.entries()]
      .map(([id, load]) => {
        const vehicle = vehicleById.get(id)
        return {
          name: vehicle?.name ?? 'Caminhão',
          plate: vehicle?.plate ?? '',
          averageWeightKg: load.totalWeight / load.routeCount,
          capacityKg: Number(vehicle?.max_weight_kg ?? 0),
        }
      })
      .sort((a, b) => b.averageWeightKg - a.averageWeightKg),
    notes,
    hasData: totalStops > 0,
  }

  return (
    <main>
      <header className="mb-7">
        <p className="text-base font-semibold uppercase tracking-wide text-lime">
          Administração
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
          Estatísticas
        </h1>
        <p className="mt-3 text-base leading-7 text-muted">
          Veja como estão as entregas e os caminhões da sua equipe.
        </p>
      </header>

      <div className="mb-7 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <nav aria-label="Escolha o período" className="flex flex-wrap gap-3">
          {periods.map((option) => {
            const active = option.id === period
            return (
              <Link
                key={option.id}
                href={`/admin/estatisticas?period=${option.id}`}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex min-h-14 items-center justify-center rounded-full border px-6 text-base font-semibold transition-colors sm:min-h-12 ${
                  active
                    ? 'border-lime bg-lime text-background'
                    : 'border-border bg-surface text-foreground hover:border-lime/60'
                }`}
              >
                {option.label}
              </Link>
            )
          })}
        </nav>
        <StatisticsExports
          data={stats}
          periodLabel={periods.find((item) => item.id === period)?.label ?? ''}
          reportDate={today}
        />
      </div>

      <StatisticsCharts
        data={stats}
        periodLabel={periods.find((item) => item.id === period)?.label ?? ''}
      />
    </main>
  )
}
